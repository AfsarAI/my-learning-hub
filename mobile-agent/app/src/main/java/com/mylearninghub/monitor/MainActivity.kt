package com.mylearninghub.monitor

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.format.DateUtils
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.net.URI
import java.util.concurrent.Executors

class MainActivity : Activity() {

    private lateinit var rootScroll: ScrollView
    private lateinit var cardHeroStatus: LinearLayout
    private lateinit var viewStatusDot: View
    private lateinit var tvLiveStatus: TextView
    private lateinit var tvLastSync: TextView
    private lateinit var tvCurrentDetail: TextView
    private lateinit var tvPrivacyGuard: TextView
    private lateinit var tvChromeNotifTip: TextView
    private lateinit var btnToggleMonitor: Button

    private lateinit var badgeTokenState: TextView
    private lateinit var tokenLockedContainer: LinearLayout
    private lateinit var tvLockedHandle: TextView
    private lateinit var tvLockedHost: TextView
    private lateinit var tvLockedTokenMask: TextView
    private lateinit var btnEditToken: Button
    private lateinit var tokenEditContainer: LinearLayout
    private lateinit var etServerUrl: EditText
    private lateinit var etToken: EditText
    private lateinit var tvVerifyResult: TextView
    private lateinit var btnCancelEdit: Button
    private lateinit var btnSaveVerify: Button

    private lateinit var tvPermSummary: TextView
    private lateinit var cardRestrictedHelp: LinearLayout
    private lateinit var btnOpenAppInfo: Button

    private lateinit var cardUsageAccess: LinearLayout
    private lateinit var badgeUsageAccess: TextView
    private lateinit var cardNotifAccess: LinearLayout
    private lateinit var badgeNotifAccess: TextView
    private lateinit var cardBattery: LinearLayout
    private lateinit var badgeBattery: TextView
    private lateinit var cardPhoneState: LinearLayout
    private lateinit var badgePhoneState: TextView
    private lateinit var cardAccessibility: LinearLayout
    private lateinit var badgeAccessibility: TextView

    private var isEditingToken = false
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
        configureEdgeToEdge()

        rootScroll = findViewById(R.id.rootScroll)
        cardHeroStatus = findViewById(R.id.cardHeroStatus)
        viewStatusDot = findViewById(R.id.viewStatusDot)
        tvLiveStatus = findViewById(R.id.tvLiveStatus)
        tvLastSync = findViewById(R.id.tvLastSync)
        tvCurrentDetail = findViewById(R.id.tvCurrentDetail)
        tvPrivacyGuard = findViewById(R.id.tvPrivacyGuard)
        tvChromeNotifTip = findViewById(R.id.tvChromeNotifTip)
        btnToggleMonitor = findViewById(R.id.btnToggleMonitor)

        badgeTokenState = findViewById(R.id.badgeTokenState)
        tokenLockedContainer = findViewById(R.id.tokenLockedContainer)
        tvLockedHandle = findViewById(R.id.tvLockedHandle)
        tvLockedHost = findViewById(R.id.tvLockedHost)
        tvLockedTokenMask = findViewById(R.id.tvLockedTokenMask)
        btnEditToken = findViewById(R.id.btnEditToken)
        tokenEditContainer = findViewById(R.id.tokenEditContainer)
        etServerUrl = findViewById(R.id.etServerUrl)
        etToken = findViewById(R.id.etToken)
        tvVerifyResult = findViewById(R.id.tvVerifyResult)
        btnCancelEdit = findViewById(R.id.btnCancelEdit)
        btnSaveVerify = findViewById(R.id.btnSaveVerify)

        tvPermSummary = findViewById(R.id.tvPermSummary)
        cardRestrictedHelp = findViewById(R.id.cardRestrictedHelp)
        btnOpenAppInfo = findViewById(R.id.btnOpenAppInfo)

        cardUsageAccess = findViewById(R.id.cardUsageAccess)
        badgeUsageAccess = findViewById(R.id.badgeUsageAccess)
        cardNotifAccess = findViewById(R.id.cardNotifAccess)
        badgeNotifAccess = findViewById(R.id.badgeNotifAccess)
        cardBattery = findViewById(R.id.cardBattery)
        badgeBattery = findViewById(R.id.badgeBattery)
        cardPhoneState = findViewById(R.id.cardPhoneState)
        badgePhoneState = findViewById(R.id.badgePhoneState)
        cardAccessibility = findViewById(R.id.cardAccessibility)
        badgeAccessibility = findViewById(R.id.badgeAccessibility)

        applySystemBarInsets()

        etServerUrl.setText(MonitorPrefs.getServerUrl(this))
        etToken.setText(MonitorPrefs.getToken(this))
        isEditingToken = !hasSavedVerifiedToken()

        btnSaveVerify.setOnClickListener { verifyAndSave() }
        btnToggleMonitor.setOnClickListener { toggleMonitoring() }

        btnEditToken.setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle("Edit Sync Token?")
                .setMessage("Your token is currently verified and connected. Unlock only if you want to change servers or paste a new mlh_ext_... token.")
                .setPositiveButton("Unlock & Edit") { _, _ ->
                    isEditingToken = true
                    etServerUrl.setText(MonitorPrefs.getServerUrl(this))
                    etToken.setText(MonitorPrefs.getToken(this))
                    refreshUi()
                }
                .setNegativeButton("Cancel", null)
                .show()
        }

        btnCancelEdit.setOnClickListener {
            isEditingToken = false
            tvVerifyResult.visibility = View.GONE
            refreshUi()
        }

        btnOpenAppInfo.setOnClickListener {
            openAppInfo()
        }

        tvChromeNotifTip.setOnClickListener {
            openChromeNotifSettings()
        }

        cardUsageAccess.setOnClickListener {
            startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        }
        cardNotifAccess.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        cardBattery.setOnClickListener {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:$packageName")
            }
            try {
                startActivity(intent)
            } catch (_: Exception) {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }
        }
        cardPhoneState.setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !PermissionHelper.hasPhoneState(this)) {
                requestPermissions(arrayOf(Manifest.permission.READ_PHONE_STATE), 101)
            } else {
                openAppInfo()
            }
        }
        cardAccessibility.setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
    }

    private fun configureEdgeToEdge() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.setSystemBarsAppearance(
                0,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                    WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            )
        }
    }

    private fun applySystemBarInsets() {
        rootScroll.setOnApplyWindowInsetsListener { view, insets ->
            val topInset: Int
            val bottomInset: Int
            val leftInset: Int
            val rightInset: Int
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                )
                topInset = bars.top
                bottomInset = bars.bottom
                leftInset = bars.left
                rightInset = bars.right
            } else {
                @Suppress("DEPRECATION")
                topInset = insets.systemWindowInsetTop
                @Suppress("DEPRECATION")
                bottomInset = insets.systemWindowInsetBottom
                @Suppress("DEPRECATION")
                leftInset = insets.systemWindowInsetLeft
                @Suppress("DEPRECATION")
                rightInset = insets.systemWindowInsetRight
            }
            view.setPadding(leftInset, topInset, rightInset, bottomInset)
            insets
        }
        rootScroll.requestApplyInsets()
    }

    override fun onResume() {
        super.onResume()
        LiveSignalBus.setUiListener {
            mainHandler.post { refreshUi() }
        }
        refreshUi()
        mainHandler.post(uiRefreshRunnable)
    }

    override fun onPause() {
        LiveSignalBus.setUiListener(null)
        mainHandler.removeCallbacks(uiRefreshRunnable)
        super.onPause()
    }

    override fun onDestroy() {
        LiveSignalBus.setUiListener(null)
        bgExecutor.shutdown()
        super.onDestroy()
    }

    private fun hasSavedVerifiedToken(): Boolean =
        MonitorPrefs.getToken(this).startsWith("mlh_ext_")

    private fun openAppInfo() {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:$packageName")
        }
        try {
            startActivity(intent)
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_SETTINGS))
        }
    }

    private fun openChromeNotifSettings() {
        val chromePkg = "com.android.chrome"
        try {
            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, chromePkg)
            }
            startActivity(intent)
        } catch (_: Exception) {
            try {
                startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.parse("package:$chromePkg")
                    }
                )
            } catch (_: Exception) {
                startActivity(Intent(Settings.ACTION_SETTINGS))
            }
        }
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
                    isEditingToken = false
                    tvVerifyResult.visibility = View.GONE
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

        if (!hasSavedVerifiedToken()) {
            isEditingToken = true
            refreshUi()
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
            resources.getColor(if (ok) R.color.accent_emerald_text else R.color.accent_amber_text, theme)
        )
    }

    private fun maskToken(token: String): String {
        if (token.length <= 14) return "mlh_ext_••••"
        return "mlh_ext_••••••••${token.takeLast(4)}"
    }

    private fun extractHost(urlStr: String): String {
        return try {
            URI(urlStr).host ?: urlStr
        } catch (_: Exception) {
            urlStr
        }
    }

    private fun applyPermissionCard(
        card: LinearLayout,
        badge: TextView,
        granted: Boolean,
        required: Boolean,
        grantedText: String = "GRANTED ✓",
        missingText: String = "TAP TO GRANT"
    ) {
        if (granted) {
            card.setBackgroundResource(R.drawable.perm_card_granted)
            badge.setBackgroundResource(R.drawable.pill_emerald)
            badge.setTextColor(resources.getColor(R.color.accent_emerald_text, theme))
            badge.text = grantedText
        } else if (required) {
            card.setBackgroundResource(R.drawable.perm_card_needed)
            badge.setBackgroundResource(R.drawable.pill_amber)
            badge.setTextColor(resources.getColor(R.color.accent_amber_text, theme))
            badge.text = missingText
        } else {
            card.setBackgroundResource(R.drawable.perm_card_optional)
            badge.setBackgroundResource(R.drawable.pill_muted)
            badge.setTextColor(resources.getColor(R.color.text_secondary, theme))
            badge.text = missingText
        }
    }

    private fun refreshUi() {
        val enabled = MonitorPrefs.isMonitoringEnabled(this) && MonitorForegroundService.isRunning
        val hasToken = hasSavedVerifiedToken()
        val handle = MonitorPrefs.getHandle(this)
        val lastMs = MonitorPrefs.getLastSyncedMs(this)

        val usageOk = PermissionHelper.hasUsageAccess(this)
        val notifOk = PermissionHelper.hasNotificationAccess(this)
        val batteryOk = PermissionHelper.hasBatteryExemption(this)
        val phoneOk = PermissionHelper.hasPhoneState(this)
        val a11yOk = PermissionHelper.hasAccessibility(this)

        // Hero Status Card (Emerald when live + usage ok; Amber when paused or missing Usage Access)
        when {
            enabled && usageOk -> {
                cardHeroStatus.setBackgroundResource(R.drawable.card_live_emerald)
                viewStatusDot.setBackgroundResource(R.drawable.dot_emerald)
                tvLiveStatus.text = "LIVE • Monitoring${if (handle.isNotBlank()) " (@$handle)" else ""}"
                tvLiveStatus.setTextColor(resources.getColor(R.color.accent_emerald_text, theme))
            }
            enabled && !usageOk -> {
                cardHeroStatus.setBackgroundResource(R.drawable.card_live_amber)
                viewStatusDot.setBackgroundResource(R.drawable.dot_amber)
                tvLiveStatus.text = "LIVE • Action Needed${if (handle.isNotBlank()) " (@$handle)" else ""}"
                tvLiveStatus.setTextColor(resources.getColor(R.color.accent_amber_text, theme))
            }
            else -> {
                cardHeroStatus.setBackgroundResource(R.drawable.card_bg)
                viewStatusDot.setBackgroundResource(R.drawable.dot_amber)
                tvLiveStatus.text = "Paused • Tap Start Monitoring"
                tvLiveStatus.setTextColor(resources.getColor(R.color.text_primary, theme))
            }
        }

        tvLastSync.text = if (lastMs > 0L) {
            val rel = DateUtils.getRelativeTimeSpanString(lastMs, System.currentTimeMillis(), DateUtils.SECOND_IN_MILLIS)
            "Last synced: $rel"
        } else {
            "Last synced: Never"
        }

        tvCurrentDetail.text = when {
            enabled && !usageOk ->
                "⚠ Grant Usage Access below to detect active apps (WhatsApp, YouTube, etc.)"
            enabled -> {
                val base = LiveSignalBus.lastPreview.get()
                if (a11yOk) "$base\nDomain & YouTube reader active" else base
            }
            !usageOk ->
                "Grant Usage Access below before starting so apps & screen time sync accurately."
            else ->
                "Zero screenshots, call audio, SMS/OTP, or chat message bodies."
        }
        tvCurrentDetail.setTextColor(
            resources.getColor(
                if (enabled && !usageOk) R.color.accent_amber_text else R.color.text_secondary,
                theme
            )
        )

        btnToggleMonitor.text = if (enabled) "Pause Monitoring" else "Start Monitoring"
        btnToggleMonitor.setBackgroundResource(if (enabled) R.drawable.btn_outline_rose else R.drawable.btn_primary)
        btnToggleMonitor.setTextColor(if (enabled) 0xFFFDA4AF.toInt() else 0xFFFFFFFF.toInt())

        // Locked vs. Editable Token Card
        if (hasToken && !isEditingToken) {
            tokenLockedContainer.visibility = View.VISIBLE
            tokenEditContainer.visibility = View.GONE
            badgeTokenState.setBackgroundResource(R.drawable.pill_emerald)
            badgeTokenState.setTextColor(resources.getColor(R.color.accent_emerald_text, theme))
            badgeTokenState.text = "VERIFIED ✓"
            tvLockedHandle.text = "● Verified & Connected${if (handle.isNotBlank()) " (@$handle)" else ""}"
            tvLockedHost.text = extractHost(MonitorPrefs.getServerUrl(this))
            tvLockedTokenMask.text = maskToken(MonitorPrefs.getToken(this))
        } else {
            tokenLockedContainer.visibility = View.GONE
            tokenEditContainer.visibility = View.VISIBLE
            badgeTokenState.setBackgroundResource(if (hasToken) R.drawable.pill_amber else R.drawable.pill_muted)
            badgeTokenState.setTextColor(
                resources.getColor(if (hasToken) R.color.accent_amber_text else R.color.text_secondary, theme)
            )
            badgeTokenState.text = if (hasToken) "EDITING" else "NOT PAIRED"
            btnCancelEdit.visibility = if (hasToken) View.VISIBLE else View.GONE
        }

        // Permissions Checklist Vibrant Visual Hierarchy
        val coreReady = listOf(usageOk, notifOk, batteryOk, phoneOk).count { it }
        tvPermSummary.text = "$coreReady / 4 Ready"
        tvPermSummary.setTextColor(
            resources.getColor(if (coreReady == 4) R.color.accent_emerald_text else R.color.accent_amber_text, theme)
        )

        cardRestrictedHelp.visibility = if (!usageOk || !notifOk || !a11yOk) View.VISIBLE else View.GONE

        // Zero-URL Browser Privacy Guard Diagnostics
        val chromeNotifOn = notifOk && LiveSignalBus.hasObservedNotifForAny(LiveSignalBus.chromePackages)
        val braveNotifOn = notifOk && LiveSignalBus.hasObservedNotifForAny(LiveSignalBus.bravePackages)
        val incPkgs = LiveSignalBus.allIncognitoPackages()
        val incLabels = buildList {
            if (incPkgs.any { it in LiveSignalBus.chromePackages }) add("Chrome")
            if (incPkgs.any { it in LiveSignalBus.bravePackages }) add("Brave")
            if (incPkgs.any { it !in LiveSignalBus.chromePackages && it !in LiveSignalBus.bravePackages }) add("Other")
        }
        val incText = if (incLabels.isEmpty()) "none" else incLabels.joinToString(", ")
        tvPrivacyGuard.text =
            "Browser Privacy Guard: Chrome notif=${if (chromeNotifOn) "ON" else "MISSING"} • Brave notif=${if (braveNotifOn) "ON" else "MISSING"} • Incognito=[$incText]"
        tvChromeNotifTip.visibility = if (!chromeNotifOn) View.VISIBLE else View.GONE

        applyPermissionCard(cardUsageAccess, badgeUsageAccess, usageOk, required = true)
        applyPermissionCard(cardNotifAccess, badgeNotifAccess, notifOk, required = true)
        applyPermissionCard(cardBattery, badgeBattery, batteryOk, required = true, missingText = "TAP TO ALLOW")
        applyPermissionCard(cardPhoneState, badgePhoneState, phoneOk, required = false, missingText = "OPTIONAL")
        applyPermissionCard(
            cardAccessibility,
            badgeAccessibility,
            a11yOk,
            required = false,
            grantedText = "ON ✓",
            missingText = "OPTIONAL • OFF"
        )
    }
}
