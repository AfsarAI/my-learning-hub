package com.mylearninghub.monitor

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.ConcurrentHashMap

/**
 * Privacy-strict NotificationListenerService:
 * - Inspects ONLY ongoing call notifications (Notification.CATEGORY_CALL / call apps)
 *   to extract strictly call-state keywords (voice/video/incoming) — NEVER stores caller name/number!
 * - Tracks per-browser-package Incognito / Private / Secret / InPrivate notification flags strictly as booleans.
 * - Registers live MediaController.Callbacks so scrubbing/seeking, pausing, resuming, and speed changes
 *   trigger immediate timestamp pushes using Android's official elapsedRealtime() formula.
 * - Scrubs MediaSession metadata for ANY browser package currently in Incognito/Private mode!
 * - NEVER reads or stores SMS, OTP, WhatsApp/Telegram chat message bodies, or banking notifications!
 */
class MlhNotificationListener : NotificationListenerService() {

    companion object {
        @Volatile
        private var instance: MlhNotificationListener? = null

        fun rescanMediaSessions(foregroundPkg: String?) {
            instance?.scanMediaSessions(foregroundPkg, notifyOnChange = true)
        }

        fun refreshBrowserIncognitoNotifications() {
            instance?.rescanActiveNotifications()
        }
    }

    private val scanLock = Any()

    private val callPackages = setOf(
        "com.whatsapp",
        "com.whatsapp.w4b",
        "com.google.android.dialer",
        "com.android.dialer",
        "com.android.incallui",
        "com.google.android.apps.meetings",
        "org.telegram.messenger"
    )

    private val mediaPackages = setOf(
        "com.google.android.youtube",
        "app.revanced.android.youtube",
        "com.google.android.apps.youtube.music",
        "com.spotify.music"
    )

    private val privateNotifMarkers = listOf(
        "incognito",
        "close all incognito",
        "private tab",
        "private tabs",
        "close all private",
        "private browsing",
        "inprivate",
        "secret mode",
        "incognito_tabs"
    )

    private val sensitivePackages = listOf(
        "bitwarden", "1password", "lastpass", "keepass", "dashlane",
        "phonepe", "paytm", "paisa.user", "bhim", "cred.club",
        "onlinesbi", "hdfcbank", "icicibank", "axisbank", "kotak", "razorpay", "paypal"
    )

    private val registeredCallbacks = ConcurrentHashMap<MediaSession.Token, Pair<MediaController, MediaController.Callback>>()
    private val callbackHandler = Handler(Looper.getMainLooper())

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
        LiveSignalBus.isNotifListenerConnected.set(true)
        LiveSignalBus.setNotifRescanHook { rescanActiveNotifications() }
        rescanActiveNotifications()
        scanMediaSessions(LiveSignalBus.currentForegroundPkg.get(), notifyOnChange = true)
    }

    override fun onListenerDisconnected() {
        unregisterAllCallbacks()
        LiveSignalBus.isNotifListenerConnected.set(false)
        LiveSignalBus.setNotifRescanHook(null)
        LiveSignalBus.activeBrowserNotifPackages.clear()
        if (instance === this) instance = null
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        unregisterAllCallbacks()
        LiveSignalBus.isNotifListenerConnected.set(false)
        LiveSignalBus.setNotifRescanHook(null)
        LiveSignalBus.activeBrowserNotifPackages.clear()
        if (instance === this) instance = null
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        rescanActiveNotifications()
        scanMediaSessions(LiveSignalBus.currentForegroundPkg.get(), notifyOnChange = true)
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        rescanActiveNotifications()
        scanMediaSessions(LiveSignalBus.currentForegroundPkg.get(), notifyOnChange = true)
    }

    private fun unregisterAllCallbacks() {
        for ((_, pair) in registeredCallbacks) {
            try {
                pair.first.unregisterCallback(pair.second)
            } catch (_: Exception) {
            }
        }
        registeredCallbacks.clear()
    }

    private fun syncCallbacks(controllers: List<MediaController>) {
        val activeTokens = controllers.mapNotNull { it.sessionToken }.toSet()

        // Cleanup stale callbacks
        val staleTokens = registeredCallbacks.keys.filter { it !in activeTokens }
        for (tok in staleTokens) {
            registeredCallbacks.remove(tok)?.let { (ctrl, cb) ->
                try {
                    ctrl.unregisterCallback(cb)
                } catch (_: Exception) {
                }
            }
        }

        // Register callbacks for new controllers (catches live seek/scrub/pause/resume immediately!)
        for (ctrl in controllers) {
            val pkg = ctrl.packageName?.lowercase().orEmpty()
            if (pkg.isBlank() || isSensitive(pkg)) continue
            val tok = ctrl.sessionToken ?: continue
            if (registeredCallbacks.containsKey(tok)) continue

            val cb = object : MediaController.Callback() {
                override fun onPlaybackStateChanged(state: PlaybackState?) {
                    scanMediaSessions(LiveSignalBus.currentForegroundPkg.get(), notifyOnChange = true)
                    LiveSignalBus.notifyChanged(180L)
                }

                override fun onMetadataChanged(metadata: MediaMetadata?) {
                    scanMediaSessions(LiveSignalBus.currentForegroundPkg.get(), notifyOnChange = true)
                    LiveSignalBus.notifyChanged(200L)
                }

                override fun onSessionDestroyed() {
                    registeredCallbacks.remove(tok)
                    scanMediaSessions(LiveSignalBus.currentForegroundPkg.get(), notifyOnChange = true)
                }
            }
            try {
                ctrl.registerCallback(cb, callbackHandler)
                registeredCallbacks[tok] = ctrl to cb
            } catch (_: Exception) {
            }
        }
    }

    private fun appLabelFor(pkg: String): String {
        return when {
            pkg == "com.google.android.apps.youtube.music" -> "YT Music"
            pkg.contains("youtube") -> "YouTube"
            pkg.contains("spotify") -> "Spotify"
            pkg.contains("brave") -> "Brave"
            pkg.contains("chrome") -> "Chrome"
            pkg.contains("firefox") -> "Firefox"
            pkg.contains("emmx") -> "Edge"
            pkg.contains("sbrowser") -> "Samsung Internet"
            pkg.contains("opera") -> "Opera"
            else -> pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }.take(30)
        }
    }

    private fun isSensitive(pkg: String): Boolean {
        val low = pkg.lowercase()
        return sensitivePackages.any { low.contains(it) }
    }

    /**
     * Boolean-only Incognito notification inspector across ALL browser notifications
     * (including non-ongoing, FLAG_GROUP_SUMMARY, child notifications, extras, ticker,
     * channelId, and action titles like "Close all Incognito tabs").
     * All extracted text is immediately discarded after matching — NEVER stored or logged!
     */
    private fun isPrivateBrowserNotification(notif: Notification): Boolean {
        val extras = notif.extras
        val sb = StringBuilder(256)
        if (extras != null) {
            extras.getCharSequence(Notification.EXTRA_TITLE)?.let { sb.append(it).append(' ') }
            extras.getCharSequence(Notification.EXTRA_TITLE_BIG)?.let { sb.append(it).append(' ') }
            extras.getCharSequence(Notification.EXTRA_TEXT)?.let { sb.append(it).append(' ') }
            extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.let { sb.append(it).append(' ') }
            extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.let { sb.append(it).append(' ') }
            extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)?.let { sb.append(it).append(' ') }
            extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach { line ->
                if (line != null) sb.append(line).append(' ')
            }
        }
        notif.tickerText?.let { sb.append(it).append(' ') }
        notif.channelId?.let { sb.append(it).append(' ') }
        notif.actions?.forEach { action ->
            action?.title?.let { sb.append(it).append(' ') }
        }
        val combined = sb.toString().lowercase()
        val matched = privateNotifMarkers.any { combined.contains(it) }
        return matched
    }

    private fun rescanActiveNotifications() = synchronized(scanLock) {
        val list = try {
            activeNotifications ?: emptyArray()
        } catch (_: Exception) {
            return@synchronized
        }

        var foundCall: CallSignal? = null
        val foundIncognitoPkgs = HashSet<String>()
        val foundActiveBrowserNotifs = HashSet<String>()
        var fallbackNotifMedia: RichMediaSignal? = null

        for (sbn in list) {
            val pkg = sbn.packageName?.lowercase().orEmpty()
            val notif = sbn.notification ?: continue
            val extras = notif.extras
            val isOngoing = (notif.flags and Notification.FLAG_ONGOING_EVENT) != 0

            // 1. Per-browser-package Incognito / Private / Secret / InPrivate check:
            //    DO NOT skip non-ongoing or FLAG_GROUP_SUMMARY notifications!
            if (LiveSignalBus.isBrowserPkg(pkg)) {
                foundActiveBrowserNotifs.add(pkg)
                if (isPrivateBrowserNotification(notif)) {
                    foundIncognitoPkgs.add(pkg)
                }
                continue
            }

            if (extras == null) continue

            // 2. Call state check (strictly keywords, caller name/number immediately discarded!)
            val isCallCategory = notif.category == Notification.CATEGORY_CALL
            if (isCallCategory || (pkg in callPackages && isOngoing)) {
                val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.lowercase().orEmpty()
                val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.lowercase().orEmpty()
                val combined = "$title $text"

                val keywordMatch =
                    combined.contains("video call") ||
                    combined.contains("voice call") ||
                    combined.contains("incoming") ||
                    combined.contains("ongoing call") ||
                    combined.contains("ringing") ||
                    combined.contains("calling") ||
                    (isCallCategory && isOngoing)

                if (keywordMatch && foundCall == null) {
                    val callType = when {
                        combined.contains("video call") -> "video"
                        combined.contains("incoming") || combined.contains("ringing") -> "incoming"
                        else -> "voice"
                    }
                    val callApp = when {
                        pkg.contains("whatsapp") -> "whatsapp"
                        pkg.contains("meetings") -> "meet"
                        pkg.contains("telegram") -> "telegram"
                        pkg.contains("dialer") || pkg.contains("incallui") -> "phone"
                        else -> "other"
                    }
                    val hint = when (callType) {
                        "video" -> "video call"
                        "incoming" -> "incoming call"
                        else -> "voice call"
                    }
                    foundCall = CallSignal(
                        active = true,
                        type = callType,
                        app = callApp,
                        packageName = pkg,
                        textHint = hint
                    )
                }
                continue
            }

            // 3. Notification fallback metadata strictly for native media players (never browsers!)
            if (pkg in mediaPackages && (notif.category == Notification.CATEGORY_TRANSPORT || isOngoing)) {
                val mediaTitle = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
                val mediaArtist = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
                if (mediaTitle.isNotBlank() && fallbackNotifMedia == null) {
                    fallbackNotifMedia = RichMediaSignal(
                        packageName = pkg,
                        appName = appLabelFor(pkg),
                        title = mediaTitle.take(160),
                        channelName = mediaArtist.takeIf { it.isNotBlank() }?.take(80),
                        isPlaying = true,
                        source = "notification"
                    )
                }
            }
        }

        LiveSignalBus.activeBrowserNotifPackages.clear()
        LiveSignalBus.activeBrowserNotifPackages.addAll(foundActiveBrowserNotifs)
        if (foundActiveBrowserNotifs.isNotEmpty()) {
            LiveSignalBus.observedBrowserNotifPackages.addAll(foundActiveBrowserNotifs)
        }

        val prevInc = HashSet(LiveSignalBus.notifIncognitoPackages)
        val incChanged = prevInc != foundIncognitoPkgs
        if (incChanged) {
            LiveSignalBus.notifIncognitoPackages.clear()
            LiveSignalBus.notifIncognitoPackages.addAll(foundIncognitoPkgs)
            for (incPkg in foundIncognitoPkgs) {
                LiveSignalBus.clearBrowserFor(incPkg)
            }
            // Clear a11y private latch only when browser is NOT currently foreground
            // (foreground clearing requires positive normal-mode toolbar proof in AccessibilityService!)
            val currentFg = LiveSignalBus.currentForegroundPkg.get()?.lowercase()
            val cleared = prevInc - foundIncognitoPkgs
            for (cPkg in cleared) {
                if (cPkg != currentFg) {
                    LiveSignalBus.clearA11yPrivate(cPkg)
                }
            }
        }

        val prevCall = LiveSignalBus.notifCall.getAndSet(foundCall)
        if (LiveSignalBus.mediaSession.get() == null && fallbackNotifMedia != null) {
            LiveSignalBus.mediaSession.set(fallbackNotifMedia)
        }

        if (prevCall != foundCall || incChanged) {
            LiveSignalBus.notifyChanged(150L)
        }
    }

    private fun scanMediaSessions(foregroundPkg: String?, notifyOnChange: Boolean) {
        val msm = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return
        val controllers = try {
            msm.getActiveSessions(ComponentName(this, MlhNotificationListener::class.java))
        } catch (_: SecurityException) {
            return
        } catch (_: Exception) {
            return
        }

        syncCallbacks(controllers)

        val fgLow = foregroundPkg?.lowercase().orEmpty()
        var fgSignal: RichMediaSignal? = null
        val bgSignals = ArrayList<BgMediaSignal>()
        val nowMs = System.currentTimeMillis()
        val elapsedNow = SystemClock.elapsedRealtime()

        var rescannedForBrowser = false
        for (ctrl in controllers) {
            val pkg = ctrl.packageName?.lowercase().orEmpty()
            if (pkg.isBlank() || isSensitive(pkg)) continue

            // Fail-closed privacy scrub: synchronously re-poll Incognito notifications BEFORE emitting ANY browser media!
            if (LiveSignalBus.isBrowserPkg(pkg)) {
                if (!rescannedForBrowser) {
                    rescannedForBrowser = true
                    rescanActiveNotifications()
                }
                if (LiveSignalBus.isBrowserIncognito(pkg)) {
                    continue
                }
            }

            val meta = ctrl.metadata
            val title = meta?.getString(MediaMetadata.METADATA_KEY_TITLE)?.trim().orEmpty()
            if (title.isBlank()) continue

            val artist = (meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
                ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
                ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM))
                ?.trim()
                ?.takeIf { it.isNotBlank() }
                ?.take(80)

            val durMs = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
            val durSec = if (durMs > 0L) (durMs / 1000L).toInt().coerceAtMost(86_400) else null

            val pb = ctrl.playbackState
            val pbState = pb?.state ?: PlaybackState.STATE_NONE
            val isPlaying = pbState == PlaybackState.STATE_PLAYING
            val isPausedOrActive =
                isPlaying ||
                pbState == PlaybackState.STATE_PAUSED ||
                pbState == PlaybackState.STATE_BUFFERING
            val speed = pb?.playbackSpeed?.takeIf { it > 0.0f && it <= 4.0f } ?: 1.0f

            // Official Android MediaSession timestamp snapshot formula
            var posSec: Int? = null
            if (pb != null && pb.position >= 0L) {
                val liveMs = if (isPlaying && pb.lastPositionUpdateTime > 0L) {
                    pb.position.coerceAtLeast(0L) +
                        ((elapsedNow - pb.lastPositionUpdateTime).coerceAtLeast(0L) * speed).toLong()
                } else {
                    pb.position.coerceAtLeast(0L)
                }
                val rawSec = (liveMs / 1000L).toInt().coerceAtLeast(0)
                posSec = durSec?.let { rawSec.coerceAtMost(it) } ?: rawSec
            }

            val label = appLabelFor(pkg)
            if (fgLow.isNotBlank() && pkg == fgLow && isPausedOrActive) {
                if (fgSignal == null || isPlaying) {
                    fgSignal = RichMediaSignal(
                        packageName = pkg,
                        appName = label,
                        title = title.take(160),
                        channelName = artist,
                        isPlaying = isPlaying,
                        positionSeconds = posSec,
                        durationSeconds = durSec,
                        playbackRate = speed,
                        positionSampledAtMs = nowMs,
                        source = "media_session",
                        updatedAtMs = nowMs
                    )
                }
            } else if (isPlaying && bgSignals.size < 2) {
                bgSignals.add(
                    BgMediaSignal(
                        packageName = pkg,
                        appName = label,
                        title = title.take(160),
                        channelName = artist,
                        isPlaying = true,
                        positionSeconds = posSec,
                        durationSeconds = durSec,
                        playbackRate = speed,
                        positionSampledAtMs = nowMs
                    )
                )
            }
        }

        val prevFg = LiveSignalBus.mediaSession.getAndSet(fgSignal)
        val prevBg = LiveSignalBus.backgroundMediaList.getAndSet(bgSignals)

        if (!notifyOnChange) return

        val prevPos = prevFg?.positionSeconds
        val nextPos = fgSignal?.positionSeconds
        val posJumped = prevPos != null &&
            nextPos != null &&
            kotlin.math.abs(nextPos - prevPos) >= 3

        val fgChanged =
            prevFg?.packageName != fgSignal?.packageName ||
                prevFg?.title != fgSignal?.title ||
                prevFg?.channelName != fgSignal?.channelName ||
                prevFg?.isPlaying != fgSignal?.isPlaying ||
                prevFg?.playbackRate != fgSignal?.playbackRate ||
                prevFg?.durationSeconds != fgSignal?.durationSeconds ||
                posJumped
        val bgChanged =
            prevBg.map { "${it.packageName}:${it.title}" } != bgSignals.map { "${it.packageName}:${it.title}" }

        if (fgChanged || bgChanged) {
            LiveSignalBus.notifyChanged(if (posJumped) 180L else 220L)
        }
    }
}
