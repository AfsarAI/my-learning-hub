package com.mylearninghub.monitor

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.net.URL

/**
 * OPTIONAL AccessibilityService (OFF by default — user must opt in explicitly).
 * Strictly reads ONLY:
 * 1. Bare hostname inside Chrome / Brave address bar (`url_bar`).
 * 2. Whether YouTube Shorts feed (`reel_player_page_container`) is on screen.
 * NEVER reads password fields, forms, keystrokes, or chat message bodies!
 */
class MlhAccessibilityService : AccessibilityService() {

    private val urlBarIds = listOf(
        "com.android.chrome:id/url_bar",
        "com.brave.browser:id/url_bar"
    )

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString()?.lowercase().orEmpty()
        val root = rootInActiveWindow ?: return

        if (pkg == "com.android.chrome" || pkg == "com.brave.browser") {
            var bareDomain: String? = null
            for (id in urlBarIds) {
                val nodes = root.findAccessibilityNodeInfosByViewId(id)
                val raw = nodes?.firstOrNull()?.text?.toString()?.trim()
                if (!raw.isNullOrBlank()) {
                    bareDomain = extractBareHost(raw)
                    break
                }
            }
            if (bareDomain != null && bareDomain != LiveSignalBus.browserDomain.get()) {
                LiveSignalBus.browserDomain.set(bareDomain)
                LiveSignalBus.notifyChanged()
            }
            LiveSignalBus.youtubeShortVisible.set(false)
        } else if (pkg == "com.google.android.youtube") {
            val isShort = hasShortsNode(root)
            if (isShort != LiveSignalBus.youtubeShortVisible.getAndSet(isShort)) {
                LiveSignalBus.notifyChanged()
            }
            LiveSignalBus.browserDomain.set(null)
        } else {
            LiveSignalBus.browserDomain.set(null)
            LiveSignalBus.youtubeShortVisible.set(false)
        }
    }

    private fun extractBareHost(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.contains(" ") || trimmed.length > 250) return null
        val withProto = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "https://$trimmed"
        }
        return try {
            val host = URL(withProto).host.lowercase().removePrefix("www.")
            if (host.contains(".") && !host.contains("..")) host.take(100) else null
        } catch (_: Exception) {
            null
        }
    }

    private fun hasShortsNode(root: AccessibilityNodeInfo): Boolean {
        val candidates = listOf(
            "com.google.android.youtube:id/reel_player_page_container",
            "com.google.android.youtube:id/reel_progress_bar"
        )
        return candidates.any { id ->
            try {
                !root.findAccessibilityNodeInfosByViewId(id).isNullOrEmpty()
            } catch (_: Exception) {
                false
            }
        }
    }

    override fun onInterrupt() {
        // No-op
    }
}
