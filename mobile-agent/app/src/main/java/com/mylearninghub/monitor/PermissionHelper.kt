package com.mylearninghub.monitor

import android.Manifest
import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

/**
 * Shared pure-SDK permission verification helpers (zero AndroidX bloat).
 * Accurately handles Android 8-15 (API 26-35) short & full ComponentName formats.
 */
object PermissionHelper {

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                android.os.Process.myUid(),
                context.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                android.os.Process.myUid(),
                context.packageName
            )
        }
        if (mode == AppOpsManager.MODE_ALLOWED) return true
        if (mode == AppOpsManager.MODE_DEFAULT) {
            return try {
                val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
                    ?: return false
                val now = System.currentTimeMillis()
                val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - 86_400_000L, now)
                !stats.isNullOrEmpty()
            } catch (_: Exception) {
                false
            }
        }
        return false
    }

    fun hasNotificationAccess(context: Context): Boolean {
        val flat = Settings.Secure.getString(
            context.contentResolver,
            "enabled_notification_listeners"
        ).orEmpty()
        if (flat.isBlank()) return false
        val cn = ComponentName(context, MlhNotificationListener::class.java)
        val full = cn.flattenToString()
        val shortName = cn.flattenToShortString()
        return flat.split(':').any { entry ->
            val trimmed = entry.trim()
            trimmed.equals(full, ignoreCase = true) ||
                trimmed.equals(shortName, ignoreCase = true) ||
                trimmed.startsWith("${context.packageName}/", ignoreCase = true)
        }
    }

    fun hasBatteryExemption(context: Context): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    fun hasPhoneState(context: Context): Boolean {
        return context.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) ==
            PackageManager.PERMISSION_GRANTED
    }

    fun hasAccessibility(context: Context): Boolean {
        val flat = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ).orEmpty()
        if (flat.isBlank()) return false
        val cn = ComponentName(context, MlhAccessibilityService::class.java)
        val full = cn.flattenToString()
        val shortName = cn.flattenToShortString()
        return flat.split(':').any { entry ->
            val trimmed = entry.trim()
            trimmed.equals(full, ignoreCase = true) ||
                trimmed.equals(shortName, ignoreCase = true)
        }
    }
}
