package com.mylearninghub.monitor

import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

data class CallSignal(
    val active: Boolean,
    val type: String, // "voice" | "video" | "incoming"
    val app: String,  // "phone" | "whatsapp" | "meet" | "telegram" | "other"
    val packageName: String? = null,
    val textHint: String? = null
)

data class RichMediaSignal(
    val packageName: String,
    val appName: String,
    val videoId: String? = null,
    val title: String,
    val channelName: String? = null,
    val isShort: Boolean = false,
    val isPlaying: Boolean = true,
    val positionSeconds: Int? = null,
    val durationSeconds: Int? = null,
    val source: String = "media_session", // "media_session" | "accessibility" | "notification"
    val updatedAtMs: Long = System.currentTimeMillis()
)

data class BrowserPageSignal(
    val packageName: String,
    val domain: String,
    val url: String? = null,
    val videoId: String? = null,
    val isShort: Boolean = false,
    val updatedAtMs: Long = System.currentTimeMillis()
)

data class BgMediaSignal(
    val packageName: String,
    val appName: String,
    val title: String,
    val channelName: String? = null,
    val isPlaying: Boolean = true,
    val positionSeconds: Int? = null,
    val durationSeconds: Int? = null,
    val videoId: String? = null
)

/**
 * Thread-safe in-memory state bridge between NotificationListener (calls/Incognito/MediaSession),
 * AccessibilityService (YouTube player & browser URL bar), Telephony callback,
 * MonitorForegroundService, and MainActivity live preview.
 * Never persists raw notification bodies, chat messages, or caller names/numbers.
 */
object LiveSignalBus {
    val cellularCall = AtomicReference<CallSignal?>(null)
    val notifCall = AtomicReference<CallSignal?>(null)
    val incognitoOpen = AtomicBoolean(false)
    val currentForegroundPkg = AtomicReference<String?>(null)

    val a11yMedia = AtomicReference<RichMediaSignal?>(null)
    val mediaSession = AtomicReference<RichMediaSignal?>(null)
    val backgroundMediaList = AtomicReference<List<BgMediaSignal>>(emptyList())
    val browserPage = AtomicReference<BrowserPageSignal?>(null)
    val youtubeShortVisible = AtomicBoolean(false)

    val lastPreview = AtomicReference("Waiting for first sync...")

    @Volatile
    private var changeListener: (() -> Unit)? = null

    @Volatile
    private var uiListener: (() -> Unit)? = null

    fun setChangeListener(listener: (() -> Unit)?) {
        changeListener = listener
    }

    fun setUiListener(listener: (() -> Unit)?) {
        uiListener = listener
    }

    fun notifyChanged() {
        changeListener?.invoke()
        uiListener?.invoke()
    }

    fun notifyUiOnly() {
        uiListener?.invoke()
    }

    fun currentCall(): CallSignal? {
        return notifCall.get() ?: cellularCall.get()
    }

    fun clearBrowserIfNot(pkg: String?) {
        val current = browserPage.get() ?: return
        if (pkg == null || !current.packageName.equals(pkg, ignoreCase = true)) {
            browserPage.set(null)
        }
    }

    fun clearYouTubeIfNot(pkg: String?) {
        val current = a11yMedia.get()
        if (current != null && (pkg == null || !current.packageName.equals(pkg, ignoreCase = true))) {
            a11yMedia.set(null)
        }
        if (pkg == null || !pkg.contains("youtube", ignoreCase = true)) {
            youtubeShortVisible.set(false)
        }
    }
}
