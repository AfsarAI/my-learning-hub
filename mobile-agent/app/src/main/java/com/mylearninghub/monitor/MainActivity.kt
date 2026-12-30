package com.mylearninghub.monitor

import android.Manifest
import android.app.Activity
import android.app.AppOpsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.format.DateUtils
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import java.util.concurrent.Executors

class MainActivity : Activity() {

    private lateinit var tvLiveStatus: TextView
    private lateinit var tvLastSync: TextView
    private lateinit var tvCurrentDetail: TextView
    private lateinit var btnToggleMonitor: Button
    private lateinit var etServerUrl: EditText
    private lateinit var etToken: EditText
    private lateinit var tvVerifyResult: TextView
    private lateinit var btnSaveVerify: Button
    private lateinit var btnUsageAccess: Button
    private lateinit var btnNotifAccess: Button
    private lateinit var btnBattery: Button
    private lateinit var btnPhoneState: Button
    private lateinit var btnAccessibility: Button

    private val bgExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    private val uiRefreshRunnable = object : Runnable {
        override fun run() {
            refreshUi()
            mainHandler.postDelayed(this, 3_000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        tvLiveStatus = findViewById(R.id.tvLiveStatus)
        tvLastSync = findViewById(R.id.tvLastSync)
        tvCurrentDetail = findViewById(R.id.tvCurrentDetail)
        btnToggleMonitor = findViewById(R.id.btnToggleMonitor)
        etServerUrl = findViewById(R.id.etServerUrl)
        etToken = findViewById(R.id.etToken)
        tvVerifyResult = findViewById(R.id.tvVerifyResult)
        btnSaveVerify = findViewById(R.id.btnSaveVerify)
        btnUsageAccess = findViewById(R.id.btnUsageAccess)
        btnNotifAccess = findViewById(R.id.btnNotifAccess)
        btnBattery = findViewById(R.id.btnBattery)
        btnPhoneState = findViewById(R.id.btnPhoneState)
        btnAccessibility = findViewById(R.id.btnAccessibility)

        etServerUrl.setText(MonitorPrefs.getServerUrl(this))
        etToken.setText(MonitorPrefs.getToken(this))

        btnSaveVerify.setOnClickListener { verifyAndSave() }
        btnToggleMonitor.setOnClickListener { toggleMonitoring() }

        btnUsageAccess.setOnClickListener {
            startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        }
        btnNotifAccess.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        btnBattery.setOnClickListener {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:$packageName")
            }
            try {
                startActivity(intent)
            } catch (_: Exception) {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }
        }
        btnPhoneState.setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                requestPermissions(arrayOf(Manifest.permission.READ_PHONE_STATE), 101)
            }
        }
        btnAccessibility.setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
    }

    override fun onResume() {
        super.onResume()
        refreshUi()
        mainHandler.post(uiRefreshRunnable)
    }

    override fun onPause() {
        mainHandler.removeCallbacks(uiRefreshRunnable)
        super.onPause()
    }

    override fun onDestroy() {
        bgExecutor.shutdown()
        super.onDestroy()
    }

    private fun verifyAndSave() {
        val url = etServerUrl.text.toString().trim().ifBlank { MonitorPrefs.DEFAULT_SERVER_URL }
        val token = etToken.text.toString().trim()
        if (!token.startsWith("mlh_ext_")) {
            showVerifyMessage("Token must start with mlh_ext_", false)
            return
        }
        btnSaveVerify.isEnabled = false
        showVerifyMessage("Verifying with server...", true)
        bgExecutor.execute {
            val res = MonitorApiClient.verifyToken(url, token)
            mainHandler.post {
                btnSaveVerify.isEnabled = true
                if (res.ok) {
                    val handle = res.body?.optString("handle").orEmpty()
                    MonitorPrefs.saveConnection(this, url, token, handle)
                    showVerifyMessage("Connected to @$handle — ready to monitor!", true)
                    refreshUi()
                } else {
                    showVerifyMessage("Failed: ${res.error ?: "Invalid token"}", false)
                }
            }
        }
    }

    private fun toggleMonitoring() {
        if (MonitorPrefs.isMonitoringEnabled(this) || MonitorForegroundService.isRunning) {
            MonitorPrefs.setMonitoringEnabled(this, false)
            MonitorForegroundService.stop(this)
            refreshUi()
            return
        }

        val token = MonitorPrefs.getToken(this)
        if (!token.startsWith("mlh_ext_")) {
            showVerifyMessage("Save & verify your mlh_ext_... token first.", false)
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 102)
        }

        MonitorPrefs.setMonitoringEnabled(this, true)
        MonitorForegroundService.start(this)
        refreshUi()
    }

    private fun showVerifyMessage(msg: String, ok: Boolean) {
        tvVerifyResult.visibility = View.VISIBLE
        tvVerifyResult.text = msg
        tvVerifyResult.setTextColor(
            resources.getColor(if (ok) R.color.accent_emerald else R.color.accent_amber, theme)
        )
    }

    private fun refreshUi() {
        val enabled = MonitorPrefs.isMonitoringEnabled(this) && MonitorForegroundService.isRunning
        val handle = MonitorPrefs.getHandle(this)
        val lastMs = MonitorPrefs.getLastSyncedMs(this)

        tvLiveStatus.text = if (enabled) {
            "LIVE • Monitoring${if (handle.isNotBlank()) " (@$handle)" else ""}"
        } else {
            "Paused • Tap Start Monitoring"
        }
        tvLiveStatus.setTextColor(
            resources.getColor(if (enabled) R.color.accent_emerald else R.color.text_primary, theme)
        )

        tvLastSync.text = if (lastMs > 0L) {
            val rel = DateUtils.getRelativeTimeSpanString(lastMs, System.currentTimeMillis(), DateUtils.SECOND_IN_MILLIS)
            "Last synced: $rel • ${MonitorPrefs.getLastStatusLabel(this)}"
        } else {
            "Last synced: Never"
        }
        tvCurrentDetail.text = if (enabled) {
            "Live preview: ${LiveSignalBus.lastPreview.get()}"
        } else {
            "Zero screenshots, call audio, SMS/OTP, or chat message bodies."
        }

        btnToggleMonitor.text = if (enabled) "Pause Monitoring" else "Start Monitoring"
        btnToggleMonitor.setBackgroundResource(if (enabled) R.drawable.btn_secondary else R.drawable.btn_primary)

        btnUsageAccess.text = "1. Usage Access — ${if (hasUsageAccess()) "Granted ✓" else "Tap to Grant"}"
        btnNotifAccess.text = "2. Notification Access (Calls & Incognito) — ${if (hasNotifAccess()) "Granted ✓" else "Tap to Grant"}"
        btnBattery.text = "3. Battery Optimization Exemption — ${if (hasBatteryExemption()) "Granted ✓" else "Tap to Allow"}"
        btnPhoneState.text = "4. Phone State (Cellular Calls) — ${if (hasPhoneState()) "Granted ✓" else "Optional"}"
        btnAccessibility.text = "5. Domain & Shorts Reader — ${if (hasAccessibility()) "Enabled ✓" else "Optional (OFF)"}"
    }

    private fun hasUsageAccess(): Boolean {
        val appOps = getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), packageName)
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), packageName)
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun hasNotifAccess(): Boolean {
        val flat = Settings.Secure.getString(contentResolver, "enabled_notification_listeners").orEmpty()
        val cn = ComponentName(this, MlhNotificationListener::class.java).flattenToString()
        return flat.contains(cn)
    }

    private fun hasBatteryExemption(): Boolean {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return pm.isIgnoringBatteryOptimizations(packageName)
    }

    private fun hasPhoneState(): Boolean {
        return checkSelfPermission(Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasAccessibility(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        val cn = ComponentName(this, MlhAccessibilityService::class.java).flattenToString()
        return enabled.contains(cn)
    }
}
