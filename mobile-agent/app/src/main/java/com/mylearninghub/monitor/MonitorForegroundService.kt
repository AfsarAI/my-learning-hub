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
import android.os.SystemClock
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
        private const val ACTIVE_POLL_MS = 2_000L
        private const val DELTA_FLUSH_MS = 20_000L
        private const val KEEPALIVE_SCREEN_ON_MS = 30_000L
        private const val KEEPALIVE_SCREEN_OFF_MS = 90_000L
        private const val BROWSER_URL_SETTLE_MS = 700L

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
    private var browserSettleFuture: ScheduledFuture<*>? = null
    private val pendingSeconds = ConcurrentHashMap<String, Int>()
    private val labelCache = ConcurrentHashMap<String, String>()

    // 700ms browser domain settle window (eliminates URL-before-Incognito-notification race!)
    @Volatile
    private var browserSettleKey: String? = null
    @Volatile
    private var browserSettleSinceMs: Long = 0L

    private val transientSystemPackages = setOf(
        "com.android.systemui",
        "com.google.android.inputmethod.latin",
        "com.android.permissioncontroller"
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

    // Seek/scrub baseline tracking
    @Volatile
    private var lastSentVideoKey: String = ""
    @Volatile
    private var lastSentPosSec: Int = -1
    @Volatile
    private var lastSentElapsedMs: Long = 0L
    @Volatile
    private var lastSentPlaying: Boolean = false
    @Volatile
    private var lastSentRate: Float = 1.0f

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

        LiveSignalBus.setChangeListener { debounceMs ->
            scheduleCoalescedSend(debounceMs.coerceIn(120L, 600L))
        }

        tickFuture = executor.scheduleWithFixedDelay({
            try {
                onTick()
            } catch (_: Exception) {
            }
        }, 600L, ACTIVE_POLL_MS, TimeUnit.MILLISECONDS)
    }

    private fun scheduleCoalescedSend(delayMs: Long) {
        if (executor.isShutdown) return
        coalescedSendFuture?.cancel(false)
        coalescedSendFuture = executor.schedule({
            try {
                sendSnapshot(forceFlushDeltas = false)
            } catch (_: Exception) {
            }
        }, delayMs, TimeUnit.MILLISECONDS)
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
        browserSettleFuture?.cancel(true)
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

    private fun isBrowserUrlSettled(pkg: String, domain: String, nowMs: Long): Boolean {
        val key = "${pkg.lowercase()}|${domain.lowercase()}"
        if (browserSettleKey != key) {
            browserSettleKey = key
            browserSettleSinceMs = nowMs
            browserSettleFuture?.cancel(false)
            if (!executor.isShutdown) {
                browserSettleFuture = executor.schedule({
                    try {
                        LiveSignalBus.refreshBrowserIncognitoNotifications()
                        sendSnapshot(forceFlushDeltas = false)
                    } catch (_: Exception) {
                    }
                }, BROWSER_URL_SETTLE_MS + 40L, TimeUnit.MILLISECONDS)
            }
            return false
        }
        return nowMs - browserSettleSinceMs >= BROWSER_URL_SETTLE_MS
    }

    private fun clearBrowserSettle() {
        browserSettleKey = null
        browserSettleSinceMs = 0L
        browserSettleFuture?.cancel(false)
        browserSettleFuture = null
    }

    private fun shouldAccumulateTimeForPkg(pkg: String): Boolean {
        val low = pkg.lowercase()
        val isYtApp = low.contains("youtube")
        val incPkgs = LiveSignalBus.allIncognitoPackages()
        val isBrowser = LiveSignalBus.isBrowserPkg(low)
        val isInc = isBrowser && low in incPkgs
        if (isInc) return true // Logs strictly generic "<Browser> (Incognito)" screen time (0 study!)
        val activeBrowser = LiveSignalBus.browserPage.get()
        val isBrowserYt = isBrowser && activeBrowser?.packageName.equals(low, true) &&
            (activeBrowser?.videoId != null || activeBrowser?.domain?.contains("youtube.com") == true)
        if (isYtApp || isBrowserYt) {
            // Strict play-only rule: paused YouTube lectures MUST NOT accumulate time!
            val fgMedia = resolveForegroundMedia(pkg, fgIsIncognito = false)
            return fgMedia != null && fgMedia.isPlaying
        }
        return true
    }

    private fun onTick() {
        val now = System.currentTimeMillis()
        val dtSec = ((now - lastTickMs) / 1000L).toInt().coerceIn(0, 5)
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
            clearBrowserSettle()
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
            if (dtSec > 0 && lastPackage == fgPkg && !isLauncher && shouldAccumulateTimeForPkg(fgPkg)) {
                pendingSeconds[fgPkg] = ((pendingSeconds[fgPkg] ?: 0) + dtSec).coerceAtMost(45)
            }
            val changed = fgPkg != lastPackage
            if (changed) {
                val prevPkg = lastPackage
                if (prevPkg != null && dtSec > 0 && !isHomeLauncher(prevPkg) && shouldAccumulateTimeForPkg(prevPkg)) {
                    pendingSeconds[prevPkg] = ((pendingSeconds[prevPkg] ?: 0) + dtSec).coerceAtMost(45)
                }
                lastPackage = fgPkg
                lastAppName = resolveAppName(fgPkg)
                clearBrowserSettle()
                LiveSignalBus.refreshBrowserIncognitoNotifications()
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

    private fun resolveForegroundMedia(effectivePkg: String?, fgIsIncognito: Boolean): RichMediaSignal? {
        if (effectivePkg.isNullOrBlank() || fgIsIncognito) return null
        val isYtPkg = effectivePkg.contains("youtube", ignoreCase = true)
        val isBrowser = LiveSignalBus.isBrowserPkg(effectivePkg)
        val a11y = LiveSignalBus.a11yMedia.get()
        val session = LiveSignalBus.mediaSession.get()
        val browser = LiveSignalBus.browserPage.get()

        // Browser watching YouTube (only when NOT Incognito!)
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
                playbackRate = matchedSession?.playbackRate ?: 1.0f,
                positionSampledAtMs = matchedSession?.positionSampledAtMs ?: System.currentTimeMillis(),
                source = if (matchedSession != null) "media_session" else "accessibility"
            )
        }

        // Native YouTube / YT Music
        if (isYtPkg) {
            val matchedSession = session?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
            val matchedA11y = a11y?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
            val isShort = LiveSignalBus.youtubeShortVisible.get() || matchedA11y?.isShort == true
            if (isShort) {
                return RichMediaSignal(
                    packageName = effectivePkg,
                    appName = resolveAppName(effectivePkg),
                    title = matchedA11y?.title?.takeIf { it.isNotBlank() } ?: "YouTube Short",
                    channelName = matchedA11y?.channelName,
                    isShort = true,
                    isPlaying = true,
                    positionSeconds = null,
                    durationSeconds = null,
                    playbackRate = 1.0f,
                    positionSampledAtMs = System.currentTimeMillis(),
                    source = "accessibility_shorts"
                )
            }
            if (matchedSession != null) {
                // Accessibility timebar overrides MediaSession position if fresher or when MediaSession lacks position
                val a11yPos = matchedA11y?.positionSeconds
                val sessPos = matchedSession.positionSeconds
                val pickA11yPos = a11yPos != null &&
                    (sessPos == null || (matchedA11y.positionSampledAtMs > matchedSession.positionSampledAtMs &&
                        kotlin.math.abs(a11yPos - sessPos) >= 3))
                return matchedSession.copy(
                    title = matchedSession.title.ifBlank { matchedA11y?.title.orEmpty() },
                    channelName = matchedSession.channelName ?: matchedA11y?.channelName,
                    positionSeconds = if (pickA11yPos) a11yPos else sessPos,
                    positionSampledAtMs = if (pickA11yPos) matchedA11y!!.positionSampledAtMs else matchedSession.positionSampledAtMs,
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
        val elapsedNow = SystemClock.elapsedRealtime()
        val usageGranted = PermissionHelper.hasUsageAccess(this)
        val notifGranted = PermissionHelper.hasNotificationAccess(this)
        val call = LiveSignalBus.currentCall()

        // Final synchronous notification re-poll BEFORE reading ANY browser URL!
        val effectivePkg = if (usageGranted) lastPackage else null
        val effectiveApp = if (usageGranted) lastAppName else null
        val isLauncher = isHomeLauncher(effectivePkg, effectiveApp)
        val fgIsBrowser = LiveSignalBus.isBrowserPkg(effectivePkg)
        if (fgIsBrowser) {
            LiveSignalBus.refreshBrowserIncognitoNotifications()
        }

        val incPackages = LiveSignalBus.allIncognitoPackages()
        val fgIsIncognito = fgIsBrowser && effectivePkg!!.lowercase() in incPackages
        if (fgIsIncognito || !fgIsBrowser) {
            clearBrowserSettle()
        }

        // Strict fail-closed scrub + 700ms settle window for new/changed browser domains!
        val rawBrowser = if (!isLauncher && fgIsBrowser && !fgIsIncognito) {
            LiveSignalBus.browserPage.get()?.takeIf { it.packageName.equals(effectivePkg, ignoreCase = true) }
        } else null
        val browser = if (rawBrowser != null && isBrowserUrlSettled(effectivePkg!!, rawBrowser.domain, now)) {
            // Re-poll one last time at the end of the 700ms settle window!
            LiveSignalBus.refreshBrowserIncognitoNotifications()
            if (LiveSignalBus.isBrowserIncognito(effectivePkg)) {
                LiveSignalBus.clearBrowserFor(effectivePkg)
                clearBrowserSettle()
                null
            } else {
                rawBrowser
            }
        } else {
            null
        }
        val finalIncPackages = LiveSignalBus.allIncognitoPackages()
        val finalFgIsIncognito = fgIsBrowser && effectivePkg!!.lowercase() in finalIncPackages

        val fgMedia = if (!isLauncher) resolveForegroundMedia(effectivePkg, finalFgIsIncognito) else null
        val bgMedia = LiveSignalBus.backgroundMediaList.get()
            .filter { item ->
                val pLow = item.packageName.lowercase()
                (effectivePkg == null || !item.packageName.equals(effectivePkg, ignoreCase = true)) &&
                    !(LiveSignalBus.isBrowserPkg(pLow) && pLow in finalIncPackages)
            }
            .take(2)

        val isShort = !finalFgIsIncognito &&
            (fgMedia?.isShort == true || (effectivePkg?.contains("youtube", true) == true && LiveSignalBus.youtubeShortVisible.get()))

        // Seek / scrub detection (forward OR backward jump >= 3s!)
        val currentVideoKey = fgMedia?.let { "${it.packageName}:${it.videoId ?: it.title}:${if (it.isShort) 1 else 0}" }.orEmpty()
        val predictedPosSec = if (lastSentPlaying && lastSentElapsedMs > 0L && lastSentPosSec >= 0) {
            val dt = ((elapsedNow - lastSentElapsedMs).coerceAtLeast(0L) / 1000.0) * lastSentRate
            (lastSentPosSec + dt).toInt()
        } else {
            lastSentPosSec
        }
        val seekDetected =
            fgMedia != null &&
                !fgMedia.isShort &&
                currentVideoKey == lastSentVideoKey &&
                fgMedia.positionSeconds != null &&
                lastSentPosSec >= 0 &&
                kotlin.math.abs(fgMedia.positionSeconds - predictedPosSec) >= 3

        val sig = buildString {
            append(screenOn).append('|')
            append(usageGranted).append('|')
            append(notifGranted).append('|')
            append(effectivePkg.orEmpty()).append('|')
            append(finalFgIsIncognito).append('|')
            append(finalIncPackages.sorted().joinToString(",")).append('|')
            append(call?.type.orEmpty()).append('|')
            append(call?.app.orEmpty()).append('|')
            append(browser?.domain.orEmpty()).append('|')
            append(browser?.url.orEmpty()).append('|')
            append(fgMedia?.videoId.orEmpty()).append('|')
            append(fgMedia?.title.orEmpty()).append('|')
            append(fgMedia?.channelName.orEmpty()).append('|')
            append(fgMedia?.isPlaying).append('|')
            append(fgMedia?.playbackRate).append('|')
            append(isShort).append('|')
            append(bgMedia.joinToString(",") { "${it.packageName}:${it.title}" })
        }

        val shouldFlushDeltas = forceFlushDeltas || (now - lastDeltaFlushMs >= DELTA_FLUSH_MS)
        if (!seekDetected && !shouldFlushDeltas && sig == lastSentSig && now - lastKeepAliveMs < 15_000L) {
            return
        }

        val (batteryPct, isCharging) = readBattery()
        val studyDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))
        val tzOffsetMin = -(TimeZone.getDefault().getOffset(now) / 60_000)

        val liveStatus = when {
            call != null -> "call"
            !screenOn -> "screen_off"
            isLauncher -> "idle"
            isShort -> "watching"
            !effectivePkg.isNullOrBlank() || !effectiveApp.isNullOrBlank() -> "active"
            else -> "idle"
        }

        val incPkgArray = JSONArray()
        for (p in finalIncPackages.sorted()) incPkgArray.put(p)

        val body = JSONObject().apply {
            put("liveStatus", liveStatus)
            put("screenOn", screenOn)
            put("usageAccessGranted", usageGranted)
            put("notificationAccessGranted", notifGranted)
            put("packageName", effectivePkg ?: JSONObject.NULL)
            put("appName", if (isLauncher) "Home Screen" else (effectiveApp ?: JSONObject.NULL))
            put("incognitoOpen", finalFgIsIncognito || finalIncPackages.isNotEmpty())
            put("isPrivateWindow", finalFgIsIncognito)
            put("incognitoPackages", incPkgArray)
            if (seekDetected) put("seekDetected", true)

            if (!finalFgIsIncognito && browser?.domain != null) put("browserDomain", browser.domain)
            if (!finalFgIsIncognito && browser?.url != null) put("browserUrl", browser.url)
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

            if (!finalFgIsIncognito && fgMedia != null) {
                put("media", JSONObject().apply {
                    put("title", fgMedia.title)
                    put("app", fgMedia.appName)
                    if (fgMedia.videoId != null) put("videoId", fgMedia.videoId)
                    if (fgMedia.channelName != null) put("channelName", fgMedia.channelName)
                    put("isShort", fgMedia.isShort)
                    put("isPlaying", fgMedia.isPlaying)
                    put("mediaState", if (fgMedia.isPlaying) "playing" else "paused")
                    put("playbackRate", fgMedia.playbackRate.toDouble())
                    put("positionSampledAtMs", fgMedia.positionSampledAtMs)
                    if (fgMedia.positionSeconds != null) put("positionSeconds", fgMedia.positionSeconds)
                    if (fgMedia.durationSeconds != null) put("durationSeconds", fgMedia.durationSeconds)
                    put("source", fgMedia.source)
                })
            } else if (!finalFgIsIncognito && isShort && effectivePkg?.contains("youtube", true) == true) {
                // Never drop Shorts even if MediaSession and videoId are completely absent!
                put("media", JSONObject().apply {
                    put("title", "YouTube Short")
                    put("app", "YouTube")
                    put("isShort", true)
                    put("isPlaying", true)
                    put("source", "accessibility_shorts")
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
                        put("playbackRate", bg.playbackRate.toDouble())
                        put("positionSampledAtMs", bg.positionSampledAtMs)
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
                    val pkgLow = pkg.lowercase()
                    val pkgIsBrowser = LiveSignalBus.isBrowserPkg(pkgLow)
                    val pkgIsIncognito = pkgIsBrowser && pkgLow in finalIncPackages
                    val pkgBrowser = if (pkgIsBrowser && !pkgIsIncognito && pkg.equals(effectivePkg, true)) browser else null
                    val pkgMedia = if (!pkgIsIncognito && pkg.equals(effectivePkg, true)) fgMedia else null
                    val pkgIsYt = pkgLow.contains("youtube") || pkgBrowser?.videoId != null || pkgBrowser?.domain?.contains("youtube.com") == true
                    val effectiveSecs = if (pkgIsYt && pkgMedia != null && !pkgMedia.isPlaying) 0 else secs.coerceAtMost(45)
                    arr.put(JSONObject().apply {
                        put("packageName", pkg)
                        put("appName", resolveAppName(pkg))
                        put("secondsDelta", effectiveSecs)
                        if (pkgIsIncognito) {
                            put("isPrivateWindow", true)
                        } else {
                            if (pkgBrowser?.domain != null) put("browserDomain", pkgBrowser.domain)
                            if (pkgBrowser?.url != null) put("browserUrl", pkgBrowser.url)
                            if (pkgMedia != null) {
                                if (pkgMedia.videoId != null) put("videoId", pkgMedia.videoId)
                                put("title", pkgMedia.title)
                                put("isPlaying", pkgMedia.isPlaying)
                                put("mediaState", if (pkgMedia.isPlaying) "playing" else "paused")
                                put("hasVideoElement", true)
                                if (pkgMedia.channelName != null) put("channelName", pkgMedia.channelName)
                                put("isShort", pkgMedia.isShort)
                                if (pkgMedia.durationSeconds != null) put("durationSeconds", pkgMedia.durationSeconds)
                            } else if (pkgLow.contains("youtube") && isShort) {
                                put("isShort", true)
                                put("isPlaying", true)
                                put("title", "YouTube Short")
                            }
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
            lastSentVideoKey = currentVideoKey
            lastSentPosSec = fgMedia?.positionSeconds ?: -1
            lastSentElapsedMs = elapsedNow
            lastSentPlaying = fgMedia?.isPlaying ?: false
            lastSentRate = fgMedia?.playbackRate ?: 1.0f

            val statusLabel = when {
                call != null -> "On ${call.app} ${call.type} call"
                !screenOn -> "Screen locked • Idle"
                !usageGranted -> "Grant Usage Access below to detect active apps (WhatsApp, YouTube, etc.)"
                isLauncher -> if (bgMedia.isNotEmpty()) "Home Screen • Playing ${bgMedia.first().appName}" else "Home Screen • Idle"
                finalFgIsIncognito -> "${effectiveApp ?: "Browser"} • Incognito (Site hidden)"
                isShort -> {
                    val handleTag = fgMedia?.channelName?.let { " • @$it" }.orEmpty()
                    "YouTube Shorts • Active$handleTag"
                }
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
            val incTag = if (finalIncPackages.isNotEmpty() && !finalFgIsIncognito) " • Incognito" else ""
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
            LiveSignalBus.notifyChanged(150L)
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
