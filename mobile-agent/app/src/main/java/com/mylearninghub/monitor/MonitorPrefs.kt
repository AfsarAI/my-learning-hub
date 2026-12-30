package com.mylearninghub.monitor

import android.content.Context

object MonitorPrefs {
    private const val PREF_NAME = "mlh_mobile_monitor_prefs"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_TOKEN = "ext_token"
    private const val KEY_HANDLE = "connected_handle"
    private const val KEY_MONITORING_ENABLED = "monitoring_enabled"
    private const val KEY_LAST_SYNCED_MS = "last_synced_ms"
    private const val KEY_LAST_STATUS = "last_status_label"

    const val DEFAULT_SERVER_URL = "https://my-learning-hub-steel.vercel.app"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)

    fun getServerUrl(context: Context): String {
        val raw = prefs(context).getString(KEY_SERVER_URL, DEFAULT_SERVER_URL).orEmpty().trim()
        val cleaned = raw.trimEnd('/')
        return if (cleaned.startsWith("https://", ignoreCase = true) || cleaned.startsWith("http://", ignoreCase = true)) {
            cleaned
        } else {
            DEFAULT_SERVER_URL
        }
    }

    fun getToken(context: Context): String =
        prefs(context).getString(KEY_TOKEN, "").orEmpty().trim()

    fun getHandle(context: Context): String =
        prefs(context).getString(KEY_HANDLE, "").orEmpty().trim()

    fun isMonitoringEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_MONITORING_ENABLED, false)

    fun getLastSyncedMs(context: Context): Long =
        prefs(context).getLong(KEY_LAST_SYNCED_MS, 0L)

    fun getLastStatusLabel(context: Context): String =
        prefs(context).getString(KEY_LAST_STATUS, "Idle").orEmpty()

    fun saveConnection(context: Context, serverUrl: String, token: String, handle: String) {
        prefs(context).edit()
            .putString(KEY_SERVER_URL, serverUrl.trim().trimEnd('/'))
            .putString(KEY_TOKEN, token.trim())
            .putString(KEY_HANDLE, handle.trim())
            .apply()
    }

    fun setMonitoringEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_MONITORING_ENABLED, enabled).apply()
    }

    fun recordSync(context: Context, statusLabel: String) {
        prefs(context).edit()
            .putLong(KEY_LAST_SYNCED_MS, System.currentTimeMillis())
            .putString(KEY_LAST_STATUS, statusLabel)
            .apply()
    }
}
