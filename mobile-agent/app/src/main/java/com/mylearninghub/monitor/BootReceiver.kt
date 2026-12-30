package com.mylearninghub.monitor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            if (MonitorPrefs.isMonitoringEnabled(context) && MonitorPrefs.getToken(context).startsWith("mlh_ext_")) {
                try {
                    MonitorForegroundService.start(context)
                } catch (_: Exception) {
                    // Android 14+ may restrict background start until user opens app once
                }
            }
        }
    }
}
