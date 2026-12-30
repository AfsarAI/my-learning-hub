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

data class MediaSignal(
    val title: String,
    val app: String
)

/**
 * Thread-safe in-memory state bridge between NotificationListener,
 * AccessibilityService (optional), Telephony callback, MonitorForegroundService,
 * and MainActivity live preview.
 * Never persists raw notification text or caller names/numbers.
 */
object LiveSignalBus {
    val cellularCall = AtomicReference<CallSignal?>(null)
    val notifCall = AtomicReference<CallSignal?>(null)
    val incognitoOpen = AtomicBoolean(false)
    val activeMedia = AtomicReference<MediaSignal?>(null)
    val browserDomain = AtomicReference<String?>(null)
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
}
