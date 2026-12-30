package com.mylearninghub.monitor

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Privacy-strict NotificationListenerService:
 * - Inspects ONLY ongoing call notifications (Notification.CATEGORY_CALL / call apps)
 *   to extract strictly call-state keywords (voice/video/incoming) — NEVER stores caller name/number!
 * - Detects persistent Chrome/Brave Incognito notification flag (`incognitoOpen`).
 * - Reads active media notification title/app (e.g. YouTube/Spotify playing).
 * - NEVER reads or stores SMS, OTP, WhatsApp/Telegram chat message bodies, or banking notifications!
 */
class MlhNotificationListener : NotificationListenerService() {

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
        "com.chrome.dev"
    )

    private val mediaPackages = setOf(
        "com.google.android.youtube",
        "com.google.android.apps.youtube.music",
        "com.spotify.music"
    )

    override fun onListenerConnected() {
        super.onListenerConnected()
        rescanActiveNotifications()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        rescanActiveNotifications()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        rescanActiveNotifications()
    }

    private fun rescanActiveNotifications() {
        val list = try {
            activeNotifications ?: emptyArray()
        } catch (_: Exception) {
            return
        }

        var foundCall: CallSignal? = null
        var foundIncognito = false
        var foundMedia: MediaSignal? = null

        for (sbn in list) {
            val pkg = sbn.packageName?.lowercase().orEmpty()
            val notif = sbn.notification ?: continue
            val extras = notif.extras ?: continue
            val isOngoing = (notif.flags and Notification.FLAG_ONGOING_EVENT) != 0

            // 1. Chrome / Brave persistent Incognito notification check (strictly boolean flag!)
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

            // 3. Active media playback notification title (e.g. YouTube / Spotify)
            if (pkg in mediaPackages && (notif.category == Notification.CATEGORY_TRANSPORT || isOngoing)) {
                val mediaTitle = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
                if (mediaTitle.isNotBlank() && foundMedia == null) {
                    val appLabel = when (pkg) {
                        "com.google.android.youtube" -> "YouTube"
                        "com.google.android.apps.youtube.music" -> "YT Music"
                        "com.spotify.music" -> "Spotify"
                        else -> "Media"
                    }
                    foundMedia = MediaSignal(title = mediaTitle.take(120), app = appLabel)
                }
            }
        }

        val prevCall = LiveSignalBus.notifCall.getAndSet(foundCall)
        val prevInc = LiveSignalBus.incognitoOpen.getAndSet(foundIncognito)
        val prevMedia = LiveSignalBus.activeMedia.getAndSet(foundMedia)

        if (prevCall != foundCall || prevInc != foundIncognito || prevMedia != foundMedia) {
            LiveSignalBus.notifyChanged()
        }
    }
}
