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
    private val pendingSeconds = ConcurrentHashMap<String, Int>()
    private val labelCache = ConcurrentHashMap<String, String>()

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

        LiveSignalBus.setChangeListener {
            executor.execute { sendSnapshot(forceFlushDeltas = false) }
        }

        // Poll every 4s while screen is unlocked; sleeps cleanly when screen is off (90s keepalive)
        tickFuture = executor.scheduleWithFixedDelay({
            try {
                onTick()
            } catch (_: Exception) {
                // Keep service resilient
            }
        }, 1, 4, TimeUnit.SECONDS)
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
        tickFuture?.cancel(true)
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
        }
        unregisterPhoneStateObserver()
        // Send offline ping best-effort
        val url = MonitorPrefs.getServerUrl(this)
        val token = MonitorPrefs.getToken(this)
        if (token.startsWith("mlh_ext_")) {
            executor.execute {
                val payload = JSONObject().apply {
                    put("liveStatus", "offline")
                    put("screenOn", false)
                }
                MonitorApiClient.sendMobileHeartbeat(url, token, payload)
            }
        }
        executor.shutdown()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun onTick() {
        val now = System.currentTimeMillis()
        val dtSec = ((now - lastTickMs) / 1000L).toInt().coerceIn(0, 15)
        lastTickMs = now

        if (!screenOn && LiveSignalBus.currentCall() == null) {
            // Minimal battery drain when locked: 1 keepalive every 90s
            if (now - lastKeepAliveMs >= 90_000L) {
                sendSnapshot(forceFlushDeltas = true)
            }
            return
        }

        val fgPkg = queryForegroundPackage(now)
        if (!fgPkg.isNullOrBlank() && fgPkg != packageName) {
            if (dtSec > 0 && lastPackage == fgPkg) {
                pendingSeconds[fgPkg] = (pendingSeconds[fgPkg] ?: 0) + dtSec
            }
            val changed = fgPkg != lastPackage
            lastPackage = fgPkg
            lastAppName = resolveAppName(fgPkg)
            if (changed) {
                sendSnapshot(forceFlushDeltas = false)
                return
            }
        }

        val deltaDue = now - lastDeltaFlushMs >= 40_000L && pendingSeconds.isNotEmpty()
        val keepDue = now - lastKeepAliveMs >= 45_000L
        if (deltaDue || keepDue) {
            sendSnapshot(forceFlushDeltas = deltaDue)
        }
    }

    private fun sendSnapshot(forceFlushDeltas: Boolean) {
        val serverUrl = MonitorPrefs.getServerUrl(this)
        val token = MonitorPrefs.getToken(this)
        if (!token.startsWith("mlh_ext_")) return

        val now = System.currentTimeMillis()
        val call = LiveSignalBus.currentCall()
        val inc = LiveSignalBus.incognitoOpen.get()
        val media = LiveSignalBus.activeMedia.get()
        val domain = LiveSignalBus.browserDomain.get()
        val isShort = LiveSignalBus.youtubeShortVisible.get()

        val sig = "$screenOn|${lastPackage.orEmpty()}|${call?.type.orEmpty()}|${call?.app.orEmpty()}|$inc|${media?.title.orEmpty()}|${domain.orEmpty()}|$isShort"
        val shouldFlushDeltas = forceFlushDeltas || (now - lastDeltaFlushMs >= 40_000L)

        if (!shouldFlushDeltas && sig == lastSentSig && now - lastKeepAliveMs < 25_000L) {
            return
        }

        val (batteryPct, isCharging) = readBattery()
        val studyDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))
        val tzOffsetMin = -(TimeZone.getDefault().getOffset(now) / 60_000)

        val body = JSONObject().apply {
            put("liveStatus", if (call != null) "call" else if (!screenOn) "screen_off" else "active")
            put("screenOn", screenOn)
            put("packageName", lastPackage ?: JSONObject.NULL)
            put("appName", lastAppName ?: JSONObject.NULL)
            put("incognitoOpen", inc)
            if (domain != null) put("browserDomain", domain)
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

            if (media != null) {
                put("media", JSONObject().apply {
                    put("title", media.title)
                    put("app", media.app)
                })
            }

            if (shouldFlushDeltas && pendingSeconds.isNotEmpty()) {
                val arr = JSONArray()
                val snapshotKeys = pendingSeconds.keys.toList()
                for (pkg in snapshotKeys) {
                    val secs = pendingSeconds.remove(pkg) ?: 0
                    if (secs <= 0) continue
                    arr.put(JSONObject().apply {
                        put("packageName", pkg)
                        put("appName", resolveAppName(pkg))
                        put("secondsDelta", secs.coerceAtMost(1800))
                        if (pkg == "com.google.android.youtube" && isShort) {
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
                !screenOn -> "Screen locked"
                else -> lastAppName ?: "Active"
            }
            val incTag = if (inc) " • Incognito" else ""
            LiveSignalBus.lastPreview.set("$statusLabel$incTag")
            MonitorPrefs.recordSync(this, "$statusLabel$incTag")
            updateNotification("$statusLabel$incTag")
        }
    }

    private fun queryForegroundPackage(nowMs: Long): String? {
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
        return try {
            val events = usm.queryEvents(nowMs - 15_000L, nowMs)
            val event = UsageEvents.Event()
            var latestPkg: String? = null
            var latestTs = 0L
            while (events.hasNextEvent()) {
                events.getNextEvent(event)
                val isForeground =
                    event.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
                    @Suppress("DEPRECATION")
                    (event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND)
                if (isForeground && event.timeStamp >= latestTs) {
                    latestTs = event.timeStamp
                    latestPkg = event.packageName
                }
            }
            latestPkg ?: lastPackage
        } catch (_: SecurityException) {
            null
        }
    }

    private fun resolveAppName(pkg: String): String {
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
        val hasPerm = checkSelfPermission(android.Manifest.permission.READ_PHONE_STATE) ==
            PackageManager.PERMISSION_GRANTED
        if (!hasPerm) return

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
            // Permission revoked mid-run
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
