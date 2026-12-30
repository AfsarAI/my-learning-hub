package com.mylearninghub.monitor

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Privacy-strict NotificationListenerService:
 * - Inspects ONLY ongoing call notifications (Notification.CATEGORY_CALL / call apps)
 *   to extract strictly call-state keywords (voice/video/incoming) — NEVER stores caller name/number!
 * - Detects persistent Chrome/Brave Incognito notification flag (`incognitoOpen`).
 * - Queries MediaSessionManager.getActiveSessions(...) for exact foreground & background media
 *   metadata (title, artist/channel, duration, position, play/pause state).
 * - NEVER reads or stores SMS, OTP, WhatsApp/Telegram chat message bodies, or banking notifications!
 */
class MlhNotificationListener : NotificationListenerService() {

    companion object {
        @Volatile
        private var instance: MlhNotificationListener? = null

        fun rescanMediaSessions(foregroundPkg: String?) {
            instance?.scanMediaSessions(foregroundPkg)
        }
    }

    private val callPackages = setOf(
        "com.whatsapp",
        "com.whatsapp.w4b",
        "com.google.android.dialer",
        "com.android.dialer",
        "com.android.incallui",
        "com.google.android.apps.meetings",
        "org.telegram.messenger"
    )

    private val browserPackages = setOf(
        "com.android.chrome",
        "com.brave.browser",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.microsoft.emmx",
        "org.mozilla.firefox",
        "com.sec.android.app.sbrowser",
        "com.opera.browser"
    )

    private val mediaPackages = setOf(
        "com.google.android.youtube",
        "app.revanced.android.youtube",
        "com.google.android.apps.youtube.music",
        "com.spotify.music"
    )

    private val sensitivePackages = listOf(
        "bitwarden", "1password", "lastpass", "keepass", "dashlane",
        "phonepe", "paytm", "paisa.user", "bhim", "cred.club",
        "onlinesbi", "hdfcbank", "icicibank", "axisbank", "kotak", "razorpay", "paypal"
    )

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
        rescanActiveNotifications()
        scanMediaSessions(LiveSignalBus.currentForegroundPkg.get())
    }

    override fun onListenerDisconnected() {
        if (instance === this) instance = null
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        rescanActiveNotifications()
        scanMediaSessions(LiveSignalBus.currentForegroundPkg.get())
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        rescanActiveNotifications()
        scanMediaSessions(LiveSignalBus.currentForegroundPkg.get())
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

    private fun rescanActiveNotifications() {
        val list = try {
            activeNotifications ?: emptyArray()
        } catch (_: Exception) {
            return
        }

        var foundCall: CallSignal? = null
        var foundIncognito = false
        var fallbackNotifMedia: RichMediaSignal? = null

        for (sbn in list) {
            val pkg = sbn.packageName?.lowercase().orEmpty()
            val notif = sbn.notification ?: continue
            val extras = notif.extras ?: continue
            val isOngoing = (notif.flags and Notification.FLAG_ONGOING_EVENT) != 0

            // 1. Browser persistent Incognito notification check (strictly boolean flag!)
            if (pkg in browserPackages && isOngoing) {
                val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.lowercase().orEmpty()
                val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.lowercase().orEmpty()
                if (title.contains("incognito") || text.contains("incognito")) {
                    foundIncognito = true
                }
                continue
            }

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

            // 3. Notification fallback metadata only for known media players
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

        val prevCall = LiveSignalBus.notifCall.getAndSet(foundCall)
        val prevInc = LiveSignalBus.incognitoOpen.getAndSet(foundIncognito)
        // Store notification fallback only if MediaSession has nothing active
        if (LiveSignalBus.mediaSession.get() == null && fallbackNotifMedia != null) {
            LiveSignalBus.mediaSession.set(fallbackNotifMedia)
        }

        if (prevCall != foundCall || prevInc != foundIncognito) {
            LiveSignalBus.notifyChanged()
        }
    }

    private fun scanMediaSessions(foregroundPkg: String?) {
        val msm = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return
        val controllers = try {
            msm.getActiveSessions(ComponentName(this, MlhNotificationListener::class.java))
        } catch (_: SecurityException) {
            return
        } catch (_: Exception) {
            return
        }

        val fgLow = foregroundPkg?.lowercase().orEmpty()
        var fgSignal: RichMediaSignal? = null
        val bgSignals = ArrayList<BgMediaSignal>()
        val nowMs = System.currentTimeMillis()
        val elapsedNow = SystemClock.elapsedRealtime()

        for (ctrl in controllers) {
            val pkg = ctrl.packageName?.lowercase().orEmpty()
            if (pkg.isBlank() || isSensitive(pkg)) continue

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

            var posSec: Int? = null
            if (pb != null && pb.position >= 0L) {
                var posMs = pb.position
                if (isPlaying && pb.lastPositionUpdateTime > 0L) {
                    val delta = (elapsedNow - pb.lastPositionUpdateTime).coerceAtLeast(0L)
                    val speed = if (pb.playbackSpeed > 0f) pb.playbackSpeed else 1f
                    posMs += (delta * speed).toLong()
                }
                val rawSec = (posMs / 1000L).toInt().coerceAtLeast(0)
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
                        durationSeconds = durSec
                    )
                )
            }
        }

        val prevFg = LiveSignalBus.mediaSession.getAndSet(fgSignal)
        val prevBg = LiveSignalBus.backgroundMediaList.getAndSet(bgSignals)

        val fgChanged =
            prevFg?.packageName != fgSignal?.packageName ||
                prevFg?.title != fgSignal?.title ||
                prevFg?.channelName != fgSignal?.channelName ||
                prevFg?.isPlaying != fgSignal?.isPlaying ||
                prevFg?.durationSeconds != fgSignal?.durationSeconds
        val bgChanged =
            prevBg.map { "${it.packageName}:${it.title}" } != bgSignals.map { "${it.packageName}:${it.title}" }

        if (fgChanged || bgChanged) {
            LiveSignalBus.notifyChanged()
        }
    }
}
