package com.mylearninghub.monitor

import java.util.concurrent.ConcurrentHashMap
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
    val playbackRate: Float = 1.0f,
    val positionSampledAtMs: Long = System.currentTimeMillis(),
    val source: String = "media_session", // "media_session" | "accessibility" | "accessibility_shorts" | "notification"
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
    val playbackRate: Float = 1.0f,
    val positionSampledAtMs: Long = System.currentTimeMillis(),
    val videoId: String? = null
)

/**
 * Thread-safe in-memory state bridge between NotificationListener (calls/Incognito/MediaSession),
 * AccessibilityService (YouTube player/Shorts & browser URL bar), Telephony callback,
 * MonitorForegroundService, and MainActivity live preview.
 * Never persists raw notification bodies, chat messages, private URLs, or caller names/numbers.
 */
object LiveSignalBus {
    val supportedBrowserPackages: Set<String> = setOf(
        "com.android.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.chrome.canary",
        "com.brave.browser",
        "com.brave.browser_beta",
        "com.microsoft.emmx",
        "org.mozilla.firefox",
        "org.mozilla.firefox_beta",
        "com.sec.android.app.sbrowser",
        "com.opera.browser"
    )

    val chromePackages: Set<String> = setOf(
        "com.android.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.chrome.canary"
    )

    val bravePackages: Set<String> = setOf(
        "com.brave.browser",
        "com.brave.browser_beta"
    )

    val cellularCall = AtomicReference<CallSignal?>(null)
    val notifCall = AtomicReference<CallSignal?>(null)
    val currentForegroundPkg = AtomicReference<String?>(null)

    // Fail-closed per-browser-package Incognito / Private mode tracking
    val notifIncognitoPackages: MutableSet<String> = ConcurrentHashMap.newKeySet()
    val a11yPrivatePackages: MutableSet<String> = ConcurrentHashMap.newKeySet()
    val a11yPrivateLatchedAtMs: ConcurrentHashMap<String, Long> = ConcurrentHashMap()

    // Strictly boolean/package-only notification presence telemetry (ZERO text stored!)
    val activeBrowserNotifPackages: MutableSet<String> = ConcurrentHashMap.newKeySet()
    val observedBrowserNotifPackages: MutableSet<String> = ConcurrentHashMap.newKeySet()
    val isNotifListenerConnected = AtomicBoolean(false)

    val a11yMedia = AtomicReference<RichMediaSignal?>(null)
    val mediaSession = AtomicReference<RichMediaSignal?>(null)
    val backgroundMediaList = AtomicReference<List<BgMediaSignal>>(emptyList())
    val browserPage = AtomicReference<BrowserPageSignal?>(null)
    val youtubeShortVisible = AtomicBoolean(false)

    val lastPreview = AtomicReference("Waiting for first sync...")

    @Volatile
    private var changeListener: ((debounceMs: Long) -> Unit)? = null

    @Volatile
    private var uiListener: (() -> Unit)? = null

    @Volatile
    private var notifRescanHook: (() -> Unit)? = null

    fun setChangeListener(listener: ((debounceMs: Long) -> Unit)?) {
        changeListener = listener
    }

    fun setUiListener(listener: (() -> Unit)?) {
        uiListener = listener
    }

    fun setNotifRescanHook(hook: (() -> Unit)?) {
        notifRescanHook = hook
    }

    fun refreshBrowserIncognitoNotifications() {
        try {
            notifRescanHook?.invoke()
        } catch (_: Exception) {
        }
    }

    fun markA11yPrivate(pkg: String): Boolean {
        val low = pkg.lowercase()
        a11yPrivateLatchedAtMs[low] = System.currentTimeMillis()
        val added = a11yPrivatePackages.add(low)
        clearBrowserFor(low)
        return added
    }

    fun clearA11yPrivate(pkg: String): Boolean {
        val low = pkg.lowercase()
        a11yPrivateLatchedAtMs.remove(low)
        return a11yPrivatePackages.remove(low)
    }

    fun hasObservedNotifForAny(pkgs: Set<String>): Boolean {
        if (!isNotifListenerConnected.get()) return false
        return pkgs.any { it in activeBrowserNotifPackages || it in observedBrowserNotifPackages }
    }

    fun notifyChanged(debounceMs: Long = 200L) {
        changeListener?.invoke(debounceMs)
        uiListener?.invoke()
    }

    fun notifyUiOnly() {
        uiListener?.invoke()
    }

    fun currentCall(): CallSignal? {
        return notifCall.get() ?: cellularCall.get()
    }

    fun isBrowserPkg(pkg: String?): Boolean {
        if (pkg.isNullOrBlank()) return false
        return pkg.lowercase() in supportedBrowserPackages
    }

    fun isBrowserIncognito(pkg: String?): Boolean {
        if (pkg.isNullOrBlank()) return false
        val low = pkg.lowercase()
        return low in notifIncognitoPackages || low in a11yPrivatePackages
    }

    fun allIncognitoPackages(): Set<String> {
        val out = LinkedHashSet<String>()
        out.addAll(notifIncognitoPackages)
        out.addAll(a11yPrivatePackages)
        return out
    }

    fun anyIncognitoOpen(): Boolean =
        notifIncognitoPackages.isNotEmpty() || a11yPrivatePackages.isNotEmpty()

    fun clearBrowserFor(pkg: String?) {
        if (pkg.isNullOrBlank()) return
        val current = browserPage.get()
        if (current != null && current.packageName.equals(pkg, ignoreCase = true)) {
            browserPage.set(null)
        }
        val fgMedia = mediaSession.get()
        if (fgMedia != null && fgMedia.packageName.equals(pkg, ignoreCase = true)) {
            mediaSession.set(null)
        }
        val bgList = backgroundMediaList.get()
        if (bgList.any { it.packageName.equals(pkg, ignoreCase = true) }) {
            backgroundMediaList.set(bgList.filterNot { it.packageName.equals(pkg, ignoreCase = true) })
        }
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
