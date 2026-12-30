package com.mylearninghub.monitor

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class MonitorForegroundService : Service() {

    companion object {
        const val CHANNEL_ID = "mlh_monitor_channel"
        const val NOTIF_ID = 1801
        const val ACTION_STOP = "com.mylearninghub.monitor.STOP"
        private const val ACTIVE_POLL_MS = 2_500L
        private const val DELTA_FLUSH_MS = 20_000L
        private const val KEEPALIVE_SCREEN_ON_MS = 30_000L
        private const val KEEPALIVE_SCREEN_OFF_MS = 90_000L
        private const val CHANGE_COALESCE_MS = 250L

        @Volatile
        var isRunning = false
            private set

        fun start(context: Context) {
            val intent = Intent(context, MonitorForegroundService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, MonitorForegroundService::class.java)
            context.stopService(intent)
        }
    }

    private val executor: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private var tickFuture: ScheduledFuture<*>? = null
    private var coalescedSendFuture: ScheduledFuture<*>? = null
    private val pendingSeconds = ConcurrentHashMap<String, Int>()
    private val labelCache = ConcurrentHashMap<String, String>()

    private val transientSystemPackages = setOf(
        "com.android.systemui",
        "com.google.android.inputmethod.latin",
        "com.android.permissioncontroller"
    )

    private val browserPackages = setOf(
        "com.android.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.brave.browser",
        "com.microsoft.emmx",
        "org.mozilla.firefox",
        "com.sec.android.app.sbrowser",
        "com.opera.browser"
    )

    @Volatile
    private var screenOn = true
    @Volatile
    private var lastPackage: String? = null
    @Volatile
    private var lastAppName: String? = null
    @Volatile
    private var lastSentSig = ""
    @Volatile
    private var lastTickMs = System.currentTimeMillis()
    @Volatile
    private var lastDeltaFlushMs = System.currentTimeMillis()
    @Volatile
    private var lastKeepAliveMs = 0L

    private var telephonyCallback: TelephonyCallback? = null
    @Suppress("DEPRECATION")
    private var legacyPhoneListener: PhoneStateListener? = null

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    screenOn = false
                    executor.execute { sendSnapshot(forceFlushDeltas = true) }
                }
                Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> {
                    screenOn = true
                    lastTickMs = System.currentTimeMillis()
                    executor.execute { sendSnapshot(forceFlushDeltas = false) }
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        createNotificationChannel()
        val notif = buildNotification("Syncing mobile presence...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notif)
        }

        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        screenOn = pm?.isInteractive ?: true

        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        registerReceiver(screenReceiver, filter)
        registerPhoneStateObserver()

        // 250ms coalesce so rapid Accessibility + MediaSession bursts collapse into 1 crisp push
        LiveSignalBus.setChangeListener {
            scheduleCoalescedSend()
        }

        tickFuture = executor.scheduleWithFixedDelay({
            try {
                onTick()
            } catch (_: Exception) {
                // Keep service resilient
            }
        }, 600L, ACTIVE_POLL_MS, TimeUnit.MILLISECONDS)
    }

    private fun scheduleCoalescedSend() {
        if (executor.isShutdown) return
        coalescedSendFuture?.cancel(false)
        coalescedSendFuture = executor.schedule({
            try {
                sendSnapshot(forceFlushDeltas = false)
            } catch (_: Exception) {
            }
        }, CHANGE_COALESCE_MS, TimeUnit.MILLISECONDS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            MonitorPrefs.setMonitoringEnabled(this, false)
            stopSelf()
            return START_NOT_STICKY
        }
        if (!MonitorPrefs.isMonitoringEnabled(this) || !MonitorPrefs.getToken(this).startsWith("mlh_ext_")) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelf()
    }

    override fun onDestroy() {
        isRunning = false
        LiveSignalBus.setChangeListener(null)
        coalescedSendFuture?.cancel(true)
        tickFuture?.cancel(true)
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
        }
        unregisterPhoneStateObserver()
        val url = MonitorPrefs.getServerUrl(this)
        val token = MonitorPrefs.getToken(this)
        if (token.startsWith("mlh_ext_")) {
            executor.execute {
                val payload = JSONObject().apply {
                    put("liveStatus", "offline")
                    put("screenOn", false)
                    put("usageAccessGranted", PermissionHelper.hasUsageAccess(this@MonitorForegroundService))
                    put("notificationAccessGranted", PermissionHelper.hasNotificationAccess(this@MonitorForegroundService))
                }
                MonitorApiClient.sendMobileHeartbeat(url, token, payload)
            }
        }
        executor.shutdown()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun isHomeLauncher(pkg: String?, appName: String? = null): Boolean {
        val p = pkg?.lowercase().orEmpty()
        val n = appName?.lowercase().orEmpty()
        if (n == "home screen" || n == "moto app launcher" || n == "pixel launcher") return true
        if (p.isBlank()) return false
        return p.contains("launcher3") ||
            p.contains("motorola.launcher") ||
            p.contains("nexuslauncher") ||
            p.contains("miui.home") ||
            p.contains("trebuchet") ||
            p == "com.sec.android.app.launcher" ||
            p == "com.oppo.launcher" ||
            p == "com.vivo.launcher" ||
            p == "com.realme.launcher" ||
            p.endsWith(".launcher")
    }

    private fun onTick() {
        val now = System.currentTimeMillis()
        val dtSec = ((now - lastTickMs) / 1000L).toInt().coerceIn(0, 15)
        lastTickMs = now

        if (!screenOn && LiveSignalBus.currentCall() == null) {
            MlhNotificationListener.rescanMediaSessions(null)
            if (now - lastKeepAliveMs >= KEEPALIVE_SCREEN_OFF_MS) {
                sendSnapshot(forceFlushDeltas = true)
            }
            return
        }

        val usageGranted = PermissionHelper.hasUsageAccess(this)
        if (!usageGranted) {
            lastPackage = null
            lastAppName = null
            LiveSignalBus.currentForegroundPkg.set(null)
            MlhNotificationListener.rescanMediaSessions(null)
            if (now - lastKeepAliveMs >= KEEPALIVE_SCREEN_ON_MS) {
                sendSnapshot(forceFlushDeltas = false)
            }
            return
        }

        val fgPkg = queryForegroundPackage(now)
        LiveSignalBus.currentForegroundPkg.set(fgPkg)
        MlhNotificationListener.rescanMediaSessions(fgPkg)

        if (!fgPkg.isNullOrBlank()) {
            val isLauncher = isHomeLauncher(fgPkg)
            // Exclude Home Screen launcher from appUsageDeltas so TOTAL SCREEN TIME counts real apps only!
            if (dtSec > 0 && lastPackage == fgPkg && !isLauncher) {
                pendingSeconds[fgPkg] = (pendingSeconds[fgPkg] ?: 0) + dtSec
            }
            val changed = fgPkg != lastPackage
            if (changed) {
                val prevPkg = lastPackage
                if (prevPkg != null && dtSec > 0 && !isHomeLauncher(prevPkg)) {
                    pendingSeconds[prevPkg] = (pendingSeconds[prevPkg] ?: 0) + dtSec
                }
                lastPackage = fgPkg
                lastAppName = resolveAppName(fgPkg)
                LiveSignalBus.clearBrowserIfNot(fgPkg)
                LiveSignalBus.clearYouTubeIfNot(fgPkg)
                sendSnapshot(forceFlushDeltas = pendingSeconds.isNotEmpty())
                return
            }
        }

        val deltaDue = now - lastDeltaFlushMs >= DELTA_FLUSH_MS && pendingSeconds.isNotEmpty()
        val keepDue = now - lastKeepAliveMs >= KEEPALIVE_SCREEN_ON_MS
        if (deltaDue || keepDue) {
            sendSnapshot(forceFlushDeltas = deltaDue)
        }
    }

    private fun resolveForegroundMedia(effectivePkg: String?): RichMediaSignal? {
        if (effectivePkg.isNullOrBlank()) return null
        val isYtPkg = effectivePkg.contains("youtube", ignoreCase = true)
        val isBrowser = effectivePkg.lowercase() in browserPackages
        val a11y = LiveSignalBus.a11yMedia.get()
        val session = LiveSignalBus.mediaSession.get()
        val browser = LiveSignalBus.browserPage.get()

        // Browser watching YouTube: merge exact videoId/isShort from address bar with MediaSession metadata
        if (isBrowser && browser?.videoId != null && browser.packageName.equals(effectivePkg, ignoreCase = true)) {
            val matchedSession = session?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
            return RichMediaSignal(
                packageName = effectivePkg,
                appName = resolveAppName(effectivePkg),
                videoId = browser.videoId,
                title = matchedSession?.title ?: if (browser.isShort) "YouTube Short" else "YouTube Video",
                channelName = matchedSession?.channelName,
                isShort = browser.isShort,
                isPlaying = matchedSession?.isPlaying ?: true,
                positionSeconds = matchedSession?.positionSeconds,
                durationSeconds = matchedSession?.durationSeconds,
                source = if (matchedSession != null) "media_session" else "accessibility"
            )
        }

        // Native YouTube / YT Music: MediaSession wins for exact title/channel/duration/pos/play-pause,
        // Accessibility supplements Shorts flag and title when MediaSession hasn't emitted yet!
        if (isYtPkg) {
            val matchedSession = session?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
            val matchedA11y = a11y?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
            val isShort = LiveSignalBus.youtubeShortVisible.get() || matchedA11y?.isShort == true
            if (isShort) {
                return RichMediaSignal(
                    packageName = effectivePkg,
                    appName = resolveAppName(effectivePkg),
                    title = matchedSession?.title ?: matchedA11y?.title ?: "YouTube Short",
                    channelName = matchedSession?.channelName ?: matchedA11y?.channelName,
                    isShort = true,
                    isPlaying = matchedSession?.isPlaying ?: true,
                    positionSeconds = matchedSession?.positionSeconds,
                    durationSeconds = matchedSession?.durationSeconds,
                    source = "accessibility"
                )
            }
            if (matchedSession != null) {
                return matchedSession.copy(
                    title = matchedSession.title.ifBlank { matchedA11y?.title.orEmpty() },
                    channelName = matchedSession.channelName ?: matchedA11y?.channelName,
                    positionSeconds = matchedSession.positionSeconds ?: matchedA11y?.positionSeconds,
                    durationSeconds = matchedSession.durationSeconds ?: matchedA11y?.durationSeconds
                )
            }
            if (matchedA11y != null) {
                return matchedA11y
            }
        }

        // Other foreground media app (e.g. Spotify)
        return session?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
    }

    private fun formatClock(sec: Int): String {
        val s = sec.coerceAtLeast(0)
        val h = s / 3600
        val m = (s % 3600) / 60
        val r = s % 60
        return if (h > 0) String.format(Locale.US, "%d:%02d:%02d", h, m, r)
        else String.format(Locale.US, "%d:%02d", m, r)
    }

    private fun sendSnapshot(forceFlushDeltas: Boolean) {
        val serverUrl = MonitorPrefs.getServerUrl(this)
        val token = MonitorPrefs.getToken(this)
        if (!token.startsWith("mlh_ext_")) return

        val now = System.currentTimeMillis()
        val usageGranted = PermissionHelper.hasUsageAccess(this)
        val notifGranted = PermissionHelper.hasNotificationAccess(this)
        val call = LiveSignalBus.currentCall()
        val inc = LiveSignalBus.incognitoOpen.get()

        val effectivePkg = if (usageGranted) lastPackage else null
        val effectiveApp = if (usageGranted) lastAppName else null
        val isLauncher = isHomeLauncher(effectivePkg, effectiveApp)

        val browser = if (!isLauncher && effectivePkg != null && effectivePkg.lowercase() in browserPackages) {
            LiveSignalBus.browserPage.get()?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
        } else null

        val fgMedia = if (!isLauncher) resolveForegroundMedia(effectivePkg) else null
        val bgMedia = LiveSignalBus.backgroundMediaList.get()
            .filter { effectivePkg == null || !it.packageName.equals(effectivePkg, ignoreCase = true) }
            .take(2)
        val isShort = fgMedia?.isShort == true || (effectivePkg?.contains("youtube", true) == true && LiveSignalBus.youtubeShortVisible.get())

        val sig = buildString {
            append(screenOn).append('|')
            append(usageGranted).append('|')
            append(notifGranted).append('|')
            append(effectivePkg.orEmpty()).append('|')
            append(call?.type.orEmpty()).append('|')
            append(call?.app.orEmpty()).append('|')
            append(inc).append('|')
            append(browser?.domain.orEmpty()).append('|')
            append(browser?.url.orEmpty()).append('|')
            append(fgMedia?.videoId.orEmpty()).append('|')
            append(fgMedia?.title.orEmpty()).append('|')
            append(fgMedia?.isPlaying).append('|')
            append(isShort).append('|')
            append(bgMedia.joinToString(",") { "${it.packageName}:${it.title}" })
        }

        val shouldFlushDeltas = forceFlushDeltas || (now - lastDeltaFlushMs >= DELTA_FLUSH_MS)
        if (!shouldFlushDeltas && sig == lastSentSig && now - lastKeepAliveMs < 15_000L) {
            return
        }

        val (batteryPct, isCharging) = readBattery()
        val studyDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))
        val tzOffsetMin = -(TimeZone.getDefault().getOffset(now) / 60_000)

        val liveStatus = when {
            call != null -> "call"
            !screenOn -> "screen_off"
            isLauncher -> "idle"
            !effectivePkg.isNullOrBlank() || !effectiveApp.isNullOrBlank() -> "active"
            else -> "idle"
        }

        val body = JSONObject().apply {
            put("liveStatus", liveStatus)
            put("screenOn", screenOn)
            put("usageAccessGranted", usageGranted)
            put("notificationAccessGranted", notifGranted)
            put("packageName", effectivePkg ?: JSONObject.NULL)
            put("appName", if (isLauncher) "Home Screen" else (effectiveApp ?: JSONObject.NULL))
            put("incognitoOpen", inc)
            if (browser?.domain != null) put("browserDomain", browser.domain)
            if (browser?.url != null) put("browserUrl", browser.url)
            if (batteryPct != null) put("batteryPercent", batteryPct)
            if (isCharging != null) put("isCharging", isCharging)
            put("studyDate", studyDate)
            put("tzOffset", tzOffsetMin)
            put("sentAt", now)

            if (call != null) {
                put("callState", JSONObject().apply {
                    put("active", true)
                    put("type", call.type)
                    put("app", call.app)
                    if (call.packageName != null) put("packageName", call.packageName)
                    if (call.textHint != null) put("textHint", call.textHint)
                })
            }

            if (fgMedia != null) {
                put("media", JSONObject().apply {
                    put("title", fgMedia.title)
                    put("app", fgMedia.appName)
                    if (fgMedia.videoId != null) put("videoId", fgMedia.videoId)
                    if (fgMedia.channelName != null) put("channelName", fgMedia.channelName)
                    put("isShort", fgMedia.isShort)
                    put("isPlaying", fgMedia.isPlaying)
                    if (fgMedia.positionSeconds != null) put("positionSeconds", fgMedia.positionSeconds)
                    if (fgMedia.durationSeconds != null) put("durationSeconds", fgMedia.durationSeconds)
                    put("source", fgMedia.source)
                })
            }

            if (bgMedia.isNotEmpty()) {
                val bgArr = JSONArray()
                for (bg in bgMedia) {
                    bgArr.put(JSONObject().apply {
                        put("packageName", bg.packageName)
                        put("appName", bg.appName)
                        put("title", bg.title)
                        if (bg.channelName != null) put("channelName", bg.channelName)
                        put("isPlaying", bg.isPlaying)
                        if (bg.positionSeconds != null) put("positionSeconds", bg.positionSeconds)
                        if (bg.durationSeconds != null) put("durationSeconds", bg.durationSeconds)
                        if (bg.videoId != null) put("videoId", bg.videoId)
                    })
                }
                put("mobileBackgroundMedia", bgArr)
            }

            if (shouldFlushDeltas && pendingSeconds.isNotEmpty()) {
                val arr = JSONArray()
                val snapshotKeys = pendingSeconds.keys.toList()
                for (pkg in snapshotKeys) {
                    val secs = pendingSeconds.remove(pkg) ?: 0
                    if (secs <= 0 || isHomeLauncher(pkg)) continue
                    val pkgIsBrowser = pkg.lowercase() in browserPackages
                    val pkgBrowser = if (pkgIsBrowser && pkg.equals(effectivePkg, true)) browser else null
                    val pkgMedia = if (pkg.equals(effectivePkg, true)) fgMedia else null
                    arr.put(JSONObject().apply {
                        put("packageName", pkg)
                        put("appName", resolveAppName(pkg))
                        put("secondsDelta", secs.coerceAtMost(1800))
                        if (pkgBrowser?.domain != null) put("browserDomain", pkgBrowser.domain)
                        if (pkgBrowser?.url != null) put("browserUrl", pkgBrowser.url)
                        if (pkgMedia != null) {
                            if (pkgMedia.videoId != null) put("videoId", pkgMedia.videoId)
                            put("title", pkgMedia.title)
                            if (pkgMedia.channelName != null) put("channelName", pkgMedia.channelName)
                            put("isShort", pkgMedia.isShort)
                            if (pkgMedia.durationSeconds != null) put("durationSeconds", pkgMedia.durationSeconds)
                        } else if (pkg == "com.google.android.youtube" && isShort) {
                            put("isShort", true)
                        }
                    })
                }
                if (arr.length() > 0) {
                    put("appUsageDeltas", arr)
                }
                lastDeltaFlushMs = now
            }
        }

        val res = MonitorApiClient.sendMobileHeartbeat(serverUrl, token, body)
        if (res.ok) {
            lastSentSig = sig
            lastKeepAliveMs = now
            val statusLabel = when {
                call != null -> "On ${call.app} ${call.type} call"
                !screenOn -> "Screen locked • Idle"
                !usageGranted -> "Grant Usage Access below to detect active apps (WhatsApp, YouTube, etc.)"
                isLauncher -> if (bgMedia.isNotEmpty()) "Home Screen • Playing ${bgMedia.first().appName}" else "Home Screen • Idle"
                fgMedia != null && fgMedia.isShort -> "YouTube Shorts • Active"
                fgMedia != null -> {
                    val stateWord = if (fgMedia.isPlaying) "Playing" else "Paused"
                    val shortTitle = fgMedia.title.take(36) + if (fgMedia.title.length > 36) "…" else ""
                    val ts = if (fgMedia.positionSeconds != null && fgMedia.durationSeconds != null) {
                        " • ${formatClock(fgMedia.positionSeconds)} / ${formatClock(fgMedia.durationSeconds)}"
                    } else ""
                    "${fgMedia.appName} • $shortTitle ($stateWord$ts)"
                }
                browser?.domain != null -> "${effectiveApp ?: "Browser"} • ${browser.domain}"
                !effectiveApp.isNullOrBlank() -> "$effectiveApp • Active"
                else -> "Waiting for first app switch..."
            }
            val incTag = if (inc) " • Incognito" else ""
            LiveSignalBus.lastPreview.set("$statusLabel$incTag")
            MonitorPrefs.recordSync(this, "$statusLabel$incTag")
            LiveSignalBus.notifyUiOnly()
            updateNotification(if (!usageGranted && call == null && screenOn) "Grant Usage Access to detect apps" else "$statusLabel$incTag")
        }
    }

    private fun queryForegroundPackage(nowMs: Long): String? {
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
        return try {
            val events = usm.queryEvents(nowMs - 300_000L, nowMs)
            val event = UsageEvents.Event()
            var latestPkg: String? = null
            var latestTs = 0L
            while (events.hasNextEvent()) {
                events.getNextEvent(event)
                val pkg = event.packageName ?: continue
                if (pkg == packageName || pkg in transientSystemPackages) continue
                val isForeground =
                    event.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
                    @Suppress("DEPRECATION")
                    (event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND)
                if (isForeground && event.timeStamp >= latestTs) {
                    latestTs = event.timeStamp
                    latestPkg = pkg
                }
            }
            if (!latestPkg.isNullOrBlank()) return latestPkg

            val stats = usm.queryUsageStats(
                UsageStatsManager.INTERVAL_DAILY,
                nowMs - 86_400_000L,
                nowMs
            )
            val best = stats
                ?.filter { it.packageName != packageName && it.packageName !in transientSystemPackages && it.lastTimeUsed > 0L }
                ?.maxByOrNull { it.lastTimeUsed }
            best?.packageName ?: lastPackage
        } catch (_: SecurityException) {
            null
        } catch (_: Exception) {
            null
        }
    }

    private fun resolveAppName(pkg: String): String {
        if (isHomeLauncher(pkg)) return "Home Screen"
        labelCache[pkg]?.let { return it }
        val resolved = try {
            val pm = packageManager
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getApplicationInfo(pkg, PackageManager.ApplicationInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getApplicationInfo(pkg, 0)
            }
            pm.getApplicationLabel(info).toString().take(60)
        } catch (_: Exception) {
            pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }.take(40)
        }
        labelCache[pkg] = resolved
        return resolved
    }

    private fun readBattery(): Pair<Int?, Boolean?> {
        return try {
            val intent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                ?: return Pair(null, null)
            val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            val pct = if (level >= 0 && scale > 0) (level * 100) / scale else null
            val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val charging =
                status == BatteryManager.BATTERY_STATUS_CHARGING ||
                status == BatteryManager.BATTERY_STATUS_FULL
            Pair(pct, charging)
        } catch (_: Exception) {
            Pair(null, null)
        }
    }

    private fun registerPhoneStateObserver() {
        val tm = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager ?: return
        if (!PermissionHelper.hasPhoneState(this)) return

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val cb = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
                    override fun onCallStateChanged(state: Int) {
                        handlePhoneState(state)
                    }
                }
                tm.registerTelephonyCallback(executor, cb)
                telephonyCallback = cb
            } else {
                @Suppress("DEPRECATION")
                val listener = object : PhoneStateListener() {
                    @Deprecated("Deprecated in Java")
                    override fun onCallStateChanged(state: Int, phoneNumber: String?) {
                        handlePhoneState(state)
                    }
                }
                @Suppress("DEPRECATION")
                tm.listen(listener, PhoneStateListener.LISTEN_CALL_STATE)
                legacyPhoneListener = listener
            }
        } catch (_: SecurityException) {
        }
    }

    private fun unregisterPhoneStateObserver() {
        val tm = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager ?: return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && telephonyCallback != null) {
                tm.unregisterTelephonyCallback(telephonyCallback!!)
                telephonyCallback = null
            } else if (legacyPhoneListener != null) {
                @Suppress("DEPRECATION")
                tm.listen(legacyPhoneListener, PhoneStateListener.LISTEN_NONE)
                legacyPhoneListener = null
            }
        } catch (_: Exception) {
        }
    }

    private fun handlePhoneState(state: Int) {
        val next = when (state) {
            TelephonyManager.CALL_STATE_RINGING ->
                CallSignal(active = true, type = "incoming", app = "phone", textHint = "incoming call")
            TelephonyManager.CALL_STATE_OFFHOOK ->
                CallSignal(active = true, type = "voice", app = "phone", textHint = "voice call")
            else -> null
        }
        val prev = LiveSignalBus.cellularCall.getAndSet(next)
        if (prev != next) {
            LiveSignalBus.notifyChanged()
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Study Monitor Sync",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps live mobile accountability synced cleanly with low battery usage."
                setShowBadge(false)
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(text: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setSmallIcon(R.drawable.ic_monitor)
            .setContentTitle("MLH Mobile Monitor")
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
    }

    private fun updateNotification(text: String) {
        val nm = getSystemService(NotificationManager::class.java) ?: return
        nm.notify(NOTIF_ID, buildNotification(text))
    }
}
