package com.mylearninghub.monitor

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.net.URI
import java.net.URLDecoder
import java.util.ArrayDeque

/**
 * OPTIONAL AccessibilityService (OFF by default — user explicitly opts in).
 * Strictly reads ONLY:
 * 1. Address bar domain / safe canonical URL inside supported browsers (Brave, Chrome, Edge, Firefox, etc.).
 * 2. Foreground YouTube watch player title, channel, timestamp ("3:07 / 32:32"), play/pause state & Shorts marker.
 * NEVER reads password fields, forms, keystrokes, comments, or chat message bodies!
 */
class MlhAccessibilityService : AccessibilityService() {

    private val browserPackages = setOf(
        "com.android.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.brave.browser",
        "com.microsoft.emmx",
        "org.mozilla.firefox",
        "com.sec.android.app.sbrowser",
        "com.opera.browser"
    )

    private val youtubePackages = setOf(
        "com.google.android.youtube",
        "app.revanced.android.youtube",
        "com.google.android.apps.youtube.music"
    )

    private val sensitiveDomainHints = listOf(
        "my-learning-hub-steel.vercel.app",
        "accounts.google.com",
        "myaccount.google.com",
        "mail.google.com",
        "passwords.google.com",
        "pay.google.com",
        "payments.google.com",
        "login.microsoftonline.com",
        "onlinesbi",
        "hdfcbank",
        "icicibank",
        "axisbank",
        "kotak",
        "sbi.co.in",
        "pnbindia",
        "paytm.com",
        "phonepe.com",
        "razorpay.com",
        "stripe.com",
        "1password.com",
        "bitwarden.com",
        "lastpass.com",
        "dashlane.com",
        "keepass"
    )

    private val safeQueryParams = setOf("v", "slug", "list", "course", "week", "id")

    private val uiNoiseExact = setOf(
        "subscribe", "subscribed", "share", "download", "remix", "comments",
        "save", "clip", "thanks", "join", "home", "shorts", "subscriptions",
        "you", "library", "search", "sponsored", "ad", "skip ad", "like",
        "dislike", "report", "show more", "more", "description", "live chat",
        "ask", "hype", "shop", "create", "notifications", "cast", "autoplay",
        "captions", "settings", "fullscreen", "next", "previous"
    )

    private val timebarPattern = Regex("""^(\d{1,2}:)?\d{1,2}:\d{2}\s*/\s*(\d{1,2}:)?\d{1,2}:\d{2}$""")
    private val singleTimePattern = Regex("""^(\d{1,2}:)?\d{1,2}:\d{2}$""")
    private val statsLinePattern = Regex("""^\d+([.,]\d+)?\s*(k|m|b|lakh|crore)?\s*(views|likes|subscribers|subs|comments|watching|ago).*$""", RegexOption.IGNORE_CASE)
    private val bareDomainPattern = Regex("""^(https?://)?([a-z0-9-]+(\.[a-z0-9-]+)+)(/[^\s]*)?$""", RegexOption.IGNORE_CASE)
    private val videoIdPattern = Regex("""^[a-zA-Z0-9_-]{6,20}$""")

    @Volatile
    private var lastScanPkg: String = ""
    @Volatile
    private var lastScanMs: Long = 0L

    // Sticky cache for fullscreen landscape playback when YouTube hides controls
    @Volatile
    private var stickyYtTitle: String? = null
    @Volatile
    private var stickyYtChannel: String? = null
    @Volatile
    private var stickyYtDurationSec: Int? = null
    @Volatile
    private var stickyYtPosSec: Int? = null
    @Volatile
    private var stickyYtPlaying: Boolean = true
    @Volatile
    private var stickyYtUpdatedMs: Long = 0L

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString()?.lowercase().orEmpty()
        if (pkg.isBlank()) return

        val now = System.currentTimeMillis()
        val pkgChanged = pkg != lastScanPkg
        val isWindowSwitch = event?.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
        val minInterval = if (pkgChanged || isWindowSwitch) 400L else 1_500L
        if (now - lastScanMs < minInterval && !pkgChanged) {
            return
        }

        if (pkg !in browserPackages && pkg !in youtubePackages) {
            if (pkgChanged) {
                clearStickyYouTube()
                LiveSignalBus.clearBrowserIfNot(null)
                LiveSignalBus.clearYouTubeIfNot(null)
                lastScanPkg = pkg
                lastScanMs = now
                LiveSignalBus.notifyChanged()
            }
            return
        }

        val root = try {
            rootInActiveWindow
        } catch (_: Exception) {
            null
        } ?: return

        lastScanPkg = pkg
        lastScanMs = now

        if (pkg in browserPackages) {
            clearStickyYouTube()
            LiveSignalBus.clearYouTubeIfNot(null)
            inspectBrowser(root, pkg, now)
        } else if (pkg in youtubePackages) {
            LiveSignalBus.clearBrowserIfNot(null)
            inspectYouTube(root, pkg, now)
        }
    }

    private fun inspectBrowser(root: AccessibilityNodeInfo, pkg: String, nowMs: Long) {
        val ids = listOf(
            "$pkg:id/url_bar",
            "$pkg:id/location_bar_edit_text",
            "$pkg:id/omnibox_text",
            "$pkg:id/mozac_browser_toolbar_url_view",
            "$pkg:id/search_box_text",
            "$pkg:id/location_bar_url_bar",
            "com.android.chrome:id/url_bar",
            "com.brave.browser:id/url_bar"
        )

        var rawCandidate: String? = null
        for (id in ids) {
            val nodes = safeFindById(root, id)
            val node = nodes.firstOrNull { !it.isPassword } ?: continue
            val text = node.text?.toString()?.trim().orEmpty()
            if (text.isNotBlank() && looksLikeUrlOrDomain(text)) {
                rawCandidate = text
                break
            }
        }

        // Fallback: bounded scan strictly inside top toolbar region (top 16% of screen)
        if (rawCandidate == null) {
            val screenHeight = resources.displayMetrics.heightPixels.coerceAtLeast(800)
            val maxTop = (screenHeight * 0.16f).toInt()
            val maxBottom = (screenHeight * 0.24f).toInt()
            val rect = Rect()
            val queue = ArrayDeque<Pair<AccessibilityNodeInfo, Int>>()
            queue.add(root to 0)
            var visited = 0
            while (queue.isNotEmpty() && visited < 120) {
                val (node, depth) = queue.removeFirst()
                visited++
                if (node.isPassword) continue
                node.getBoundsInScreen(rect)
                if (rect.top in 0..maxTop && rect.bottom in 1..maxBottom) {
                    val cls = node.className?.toString().orEmpty()
                    if (cls.contains("EditText") || cls.contains("TextView")) {
                        val txt = node.text?.toString()?.trim().orEmpty()
                        if (txt.isNotBlank() && looksLikeUrlOrDomain(txt)) {
                            rawCandidate = txt
                            break
                        }
                    }
                }
                if (depth < 8 && rect.top <= maxBottom) {
                    for (i in 0 until node.childCount.coerceAtMost(12)) {
                        node.getChild(i)?.let { queue.add(it to (depth + 1)) }
                    }
                }
            }
        }

        if (rawCandidate == null) return

        val parsed = sanitizeBrowserCandidate(rawCandidate)
        if (parsed == null) {
            // Sensitive URL (banking/auth/mail/password manager): clear immediately so nothing leaks
            if (LiveSignalBus.browserPage.getAndSet(null) != null) {
                LiveSignalBus.notifyChanged()
            }
            return
        }

        val prev = LiveSignalBus.browserPage.get()
        val next = BrowserPageSignal(
            packageName = pkg,
            domain = parsed.domain,
            url = parsed.url,
            videoId = parsed.videoId,
            isShort = parsed.isShort,
            updatedAtMs = nowMs
        )
        if (prev == null || prev.domain != next.domain || prev.url != next.url || prev.videoId != next.videoId || prev.isShort != next.isShort) {
            LiveSignalBus.browserPage.set(next)
            LiveSignalBus.notifyChanged()
        }
    }

    private fun looksLikeUrlOrDomain(raw: String): Boolean {
        val s = raw.trim()
        if (s.length < 4 || s.length > 350 || s.contains(" ")) return false
        val low = s.lowercase()
        if (low.startsWith("search") || low.startsWith("ask ")) return false
        return bareDomainPattern.matches(s)
    }

    private data class ParsedUrl(val domain: String, val url: String, val videoId: String?, val isShort: Boolean)

    private fun sanitizeBrowserCandidate(raw: String): ParsedUrl? {
        val trimmed = raw.trim()
        val withProto = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "https://$trimmed"
        }
        return try {
            val uri = URI(withProto)
            val scheme = uri.scheme?.lowercase().orEmpty()
            if (scheme != "http" && scheme != "https") return null
            val host = uri.host?.lowercase()?.removePrefix("www.")?.removePrefix("m.").orEmpty()
            if (host.isBlank() || !host.contains(".") || host.contains("..")) return null
            if (sensitiveDomainHints.any { host == it || host.endsWith(".$it") || host.contains(it) }) {
                return null
            }

            val path = uri.rawPath.orEmpty()
            val queryParams = parseQueryParams(uri.rawQuery.orEmpty())

            // Canonical YouTube URL + videoId / Shorts extraction
            if (host == "youtube.com" || host == "youtu.be" || host == "music.youtube.com") {
                val shortsMatch = Regex("""^/shorts/([a-zA-Z0-9_-]{6,20})""").find(path)
                if (shortsMatch != null) {
                    val vid = shortsMatch.groupValues[1]
                    return ParsedUrl("youtube.com", "https://www.youtube.com/shorts/$vid", vid, true)
                }
                if (host == "youtu.be") {
                    val vid = path.trimStart('/').substringBefore('/')
                    if (videoIdPattern.matches(vid)) {
                        return ParsedUrl("youtube.com", "https://www.youtube.com/watch?v=$vid", vid, false)
                    }
                }
                val v = queryParams["v"]
                if (v != null && videoIdPattern.matches(v)) {
                    return ParsedUrl("youtube.com", "https://www.youtube.com/watch?v=$v", v, false)
                }
                val liveMatch = Regex("""^/live/([a-zA-Z0-9_-]{6,20})""").find(path)
                if (liveMatch != null) {
                    val vid = liveMatch.groupValues[1]
                    return ParsedUrl("youtube.com", "https://www.youtube.com/watch?v=$vid", vid, false)
                }
                return ParsedUrl(host, "https://$host", null, false)
            }

            // Canonical LeetCode problem URL
            if (host == "leetcode.com" || host.endsWith(".leetcode.com")) {
                val prob = Regex("""^/problems/([a-z0-9-]+)""", RegexOption.IGNORE_CASE).find(path)
                if (prob != null) {
                    val slug = prob.groupValues[1].lowercase()
                    return ParsedUrl("leetcode.com", "https://leetcode.com/problems/$slug/", null, false)
                }
            }

            // Never leak chat/message paths for WhatsApp/Telegram/Gemini/ChatGPT
            if (host.contains("whatsapp.com") || host.contains("telegram.org") || host.contains("discord.com") || host == "chatgpt.com" || host == "gemini.google.com") {
                return ParsedUrl(host, "https://$host", null, false)
            }

            val cleanQs = queryParams.entries
                .filter { it.key.lowercase() in safeQueryParams && it.value.length <= 80 }
                .joinToString("&") { "${it.key}=${it.value}" }
            val safePath = path.take(140)
            val safeUrl = buildString {
                append("https://")
                append(host)
                append(safePath)
                if (cleanQs.isNotEmpty()) {
                    append('?')
                    append(cleanQs)
                }
            }.take(300)
            ParsedUrl(host, safeUrl, null, false)
        } catch (_: Exception) {
            null
        }
    }

    private fun parseQueryParams(rawQuery: String): Map<String, String> {
        if (rawQuery.isBlank()) return emptyMap()
        val out = LinkedHashMap<String, String>()
        for (pair in rawQuery.split('&')) {
            val idx = pair.indexOf('=')
            if (idx <= 0) continue
            val k = pair.substring(0, idx)
            val v = try {
                URLDecoder.decode(pair.substring(idx + 1), "UTF-8")
            } catch (_: Exception) {
                pair.substring(idx + 1)
            }
            out[k] = v
        }
        return out
    }

    private fun inspectYouTube(root: AccessibilityNodeInfo, pkg: String, nowMs: Long) {
        val isMusic = pkg == "com.google.android.apps.youtube.music"
        val appLabel = if (isMusic) "YT Music" else "YouTube"
        val dm = resources.displayMetrics
        val isLandscape = dm.widthPixels > dm.heightPixels
        val screenHeight = dm.heightPixels.coerceAtLeast(800)

        // 1. Shorts detection
        val shortsIds = listOf(
            "$pkg:id/reel_player_page_container",
            "$pkg:id/reel_recycler",
            "$pkg:id/reel_progress_bar",
            "$pkg:id/reel_dyn_share",
            "com.google.android.youtube:id/reel_player_page_container",
            "com.google.android.youtube:id/reel_progress_bar"
        )
        val isShort = !isMusic && shortsIds.any { safeFindById(root, it).isNotEmpty() }
        if (isShort) {
            clearStickyYouTube()
            val prevShort = LiveSignalBus.youtubeShortVisible.getAndSet(true)
            val shortSignal = RichMediaSignal(
                packageName = pkg,
                appName = appLabel,
                title = "YouTube Short",
                isShort = true,
                isPlaying = true,
                source = "accessibility",
                updatedAtMs = nowMs
            )
            val prevMedia = LiveSignalBus.a11yMedia.getAndSet(shortSignal)
            if (!prevShort || prevMedia?.isShort != true) {
                LiveSignalBus.notifyChanged()
            }
            return
        }

        val wasShort = LiveSignalBus.youtubeShortVisible.getAndSet(false)

        // 2. Direct view-ID extraction for watch player metadata
        var title: String? = null
        var channel: String? = null
        var posSec: Int? = null
        var durSec: Int? = null
        var playing: Boolean? = null

        val titleIds = listOf(
            "$pkg:id/title",
            "$pkg:id/video_title",
            "$pkg:id/watch_player_title",
            "$pkg:id/player_title",
            "com.google.android.youtube:id/title",
            "com.google.android.youtube:id/video_title"
        )
        for (id in titleIds) {
            val found = safeFindById(root, id)
                .mapNotNull { it.text?.toString()?.trim() }
                .firstOrNull { isValidVideoTitle(it) }
            if (found != null) {
                title = found.take(160)
                break
            }
        }

        val channelIds = listOf(
            "$pkg:id/owner_text",
            "$pkg:id/channel_name",
            "com.google.android.youtube:id/owner_text",
            "com.google.android.youtube:id/channel_name"
        )
        for (id in channelIds) {
            val found = safeFindById(root, id)
                .mapNotNull { it.text?.toString()?.trim() }
                .firstOrNull { isValidChannelName(it) }
            if (found != null) {
                channel = cleanChannel(found)
                break
            }
        }

        val curTimeText = safeFindById(root, "$pkg:id/time_bar_current_time").firstOrNull()?.text?.toString()?.trim()
            ?: safeFindById(root, "com.google.android.youtube:id/time_bar_current_time").firstOrNull()?.text?.toString()?.trim()
        val totTimeText = safeFindById(root, "$pkg:id/time_bar_total_time").firstOrNull()?.text?.toString()?.trim()
            ?: safeFindById(root, "com.google.android.youtube:id/time_bar_total_time").firstOrNull()?.text?.toString()?.trim()
        if (curTimeText != null && totTimeText != null) {
            posSec = parseSingleTime(curTimeText)
            durSec = parseSingleTime(totTimeText)
        }

        // 3. Bounded BFS scan of player + title/channel band (stops above recommendation feed!)
        val maxY = if (isLandscape) screenHeight else (screenHeight * 0.72f).toInt()
        val rect = Rect()
        val queue = ArrayDeque<Pair<AccessibilityNodeInfo, Int>>()
        queue.add(root to 0)
        var visited = 0
        var sawBottomBrowseTab = false
        var sawWatchIndicator = false
        val textCandidates = ArrayList<Pair<Int, String>>() // (topPx, text)

        while (queue.isNotEmpty() && visited < 180) {
            val (node, depth) = queue.removeFirst()
            visited++
            if (node.isPassword) continue

            val desc = node.contentDescription?.toString()?.trim().orEmpty()
            val descLow = desc.lowercase()
            if (playing == null) {
                when {
                    descLow == "pause video" || descLow == "pause" -> {
                        playing = true
                        sawWatchIndicator = true
                    }
                    descLow == "play video" || descLow == "play" -> {
                        playing = false
                        sawWatchIndicator = true
                    }
                }
            }

            if (posSec == null || durSec == null) {
                val tb = parseTimebar(desc) ?: parseTimebar(node.text?.toString())
                if (tb != null) {
                    posSec = tb.first
                    durSec = tb.second
                    sawWatchIndicator = true
                }
            }

            node.getBoundsInScreen(rect)
            val txt = node.text?.toString()?.trim().orEmpty()
            if (txt.isNotBlank()) {
                val low = txt.lowercase()
                if (rect.top > screenHeight * 0.85f && (low == "home" || low == "subscriptions" || low == "you")) {
                    sawBottomBrowseTab = true
                }
                if (low == "subscribe" || low == "subscribed") {
                    sawWatchIndicator = true
                }
                if (rect.top in 0..maxY) {
                    if (title == null && isValidVideoTitle(txt) && rect.top >= (screenHeight * 0.20f).toInt()) {
                        textCandidates.add(rect.top to txt)
                    } else if (channel == null && txt.startsWith("@") && txt.length in 3..50) {
                        channel = cleanChannel(txt)
                    }
                }
            }

            if (depth < 10) {
                for (i in 0 until node.childCount.coerceAtMost(14)) {
                    node.getChild(i)?.let { queue.add(it to (depth + 1)) }
                }
            }
        }

        if (title == null && sawWatchIndicator && textCandidates.isNotEmpty()) {
            // Pick the highest-positioned meaningful title candidate directly under the video player
            textCandidates.sortBy { it.first }
            val picked = textCandidates.firstOrNull { (_, t) -> t.length >= 8 && !statsLinePattern.matches(t) }
            if (picked != null) {
                title = picked.second.take(160)
            }
            if (channel == null && picked != null) {
                val ch = textCandidates.firstOrNull { (y, t) ->
                    y > picked.first && y - picked.first < 240 && t != picked.second && isValidChannelName(t)
                }
                if (ch != null) channel = cleanChannel(ch.second)
            }
        }

        // Handle results + sticky fullscreen cache
        val safeStickyTitle = stickyYtTitle
        if (title != null) {
            stickyYtTitle = title
            stickyYtChannel = channel ?: stickyYtChannel
            stickyYtDurationSec = durSec ?: stickyYtDurationSec
            stickyYtPosSec = posSec ?: stickyYtPosSec
            stickyYtPlaying = playing ?: stickyYtPlaying
            stickyYtUpdatedMs = nowMs
            publishYt(pkg, appLabel, title, stickyYtChannel, stickyYtPlaying, stickyYtPosSec, stickyYtDurationSec, nowMs, wasShort)
        } else if (sawBottomBrowseTab && !sawWatchIndicator && !isLandscape) {
            // User returned to YouTube Home/Browse feed -> clear sticky cache
            val hadPrev = safeStickyTitle != null || LiveSignalBus.a11yMedia.get() != null
            clearStickyYouTube()
            LiveSignalBus.a11yMedia.set(null)
            if (hadPrev || wasShort) LiveSignalBus.notifyChanged()
        } else if (safeStickyTitle != null && (isLandscape || sawWatchIndicator)) {
            // Fullscreen landscape controls auto-hidden -> retain sticky metadata and extrapolate position
            val elapsedSec = if (stickyYtPlaying && stickyYtUpdatedMs > 0L) {
                ((nowMs - stickyYtUpdatedMs) / 1000L).toInt().coerceAtLeast(0)
            } else 0
            val nextPos = posSec ?: stickyYtPosSec?.let { base ->
                val raw = base + elapsedSec
                stickyYtDurationSec?.let { d -> raw.coerceAtMost(d) } ?: raw
            }
            if (playing != null) stickyYtPlaying = playing
            if (durSec != null) stickyYtDurationSec = durSec
            if (posSec != null) stickyYtPosSec = posSec
            publishYt(pkg, appLabel, safeStickyTitle, stickyYtChannel, stickyYtPlaying, nextPos, stickyYtDurationSec, nowMs, wasShort)
        } else if (wasShort) {
            LiveSignalBus.a11yMedia.set(null)
            LiveSignalBus.notifyChanged()
        }
    }

    private fun publishYt(
        pkg: String,
        appLabel: String,
        title: String,
        channel: String?,
        isPlaying: Boolean,
        posSec: Int?,
        durSec: Int?,
        nowMs: Long,
        forceNotify: Boolean
    ) {
        val next = RichMediaSignal(
            packageName = pkg,
            appName = appLabel,
            title = title.take(160),
            channelName = channel?.take(80),
            isShort = false,
            isPlaying = isPlaying,
            positionSeconds = posSec,
            durationSeconds = durSec,
            source = "accessibility",
            updatedAtMs = nowMs
        )
        val prev = LiveSignalBus.a11yMedia.getAndSet(next)
        val meaningfulChange =
            forceNotify ||
                prev == null ||
                prev.title != next.title ||
                prev.channelName != next.channelName ||
                prev.isPlaying != next.isPlaying ||
                prev.isShort != next.isShort ||
                prev.durationSeconds != next.durationSeconds
        if (meaningfulChange) {
            LiveSignalBus.notifyChanged()
        }
    }

    private fun clearStickyYouTube() {
        stickyYtTitle = null
        stickyYtChannel = null
        stickyYtDurationSec = null
        stickyYtPosSec = null
        stickyYtPlaying = true
        stickyYtUpdatedMs = 0L
    }

    private fun isValidVideoTitle(text: String): Boolean {
        val t = text.trim()
        if (t.length < 4 || t.length > 200) return false
        val low = t.lowercase()
        if (low in uiNoiseExact) return false
        if (singleTimePattern.matches(t) || timebarPattern.matches(t)) return false
        if (statsLinePattern.matches(t)) return false
        if (t.all { it.isDigit() || it == ',' || it == '.' || it == ':' || it == ' ' }) return false
        return true
    }

    private fun isValidChannelName(text: String): Boolean {
        val t = text.trim()
        if (t.length < 2 || t.length > 70) return false
        val low = t.lowercase()
        if (low in uiNoiseExact) return false
        if (statsLinePattern.matches(t)) return false
        if (singleTimePattern.matches(t) || timebarPattern.matches(t)) return false
        return true
    }

    private fun cleanChannel(raw: String): String {
        return raw.trim()
            .removePrefix("@")
            .replace(Regex("""\s*[•·]\s*[\d.,]+\s*(lakh|crore|views|subscribers|subs|k|m|b|yr|mo|day|hr).*$""", RegexOption.IGNORE_CASE), "")
            .trim()
            .take(80)
    }

    private fun parseSingleTime(raw: String?): Int? {
        val s = raw?.trim().orEmpty()
        if (!singleTimePattern.matches(s)) return null
        val parts = s.split(':').mapNotNull { it.toIntOrNull() }
        return when (parts.size) {
            2 -> parts[0] * 60 + parts[1]
            3 -> parts[0] * 3600 + parts[1] * 60 + parts[2]
            else -> null
        }
    }

    private fun parseTimebar(raw: String?): Pair<Int, Int>? {
        val s = raw?.trim().orEmpty()
        if (!timebarPattern.matches(s)) return null
        val parts = s.split('/').map { it.trim() }
        if (parts.size != 2) return null
        val pos = parseSingleTime(parts[0]) ?: return null
        val dur = parseSingleTime(parts[1]) ?: return null
        if (dur <= 0) return null
        return pos.coerceAtMost(dur) to dur
    }

    private fun safeFindById(root: AccessibilityNodeInfo, id: String): List<AccessibilityNodeInfo> {
        return try {
            root.findAccessibilityNodeInfosByViewId(id) ?: emptyList()
        } catch (_: Exception) {
            emptyList()
        }
    }

    override fun onUnbind(intent: android.content.Intent?): Boolean {
        clearStickyYouTube()
        LiveSignalBus.clearBrowserIfNot(null)
        LiveSignalBus.clearYouTubeIfNot(null)
        return super.onUnbind(intent)
    }

    override fun onInterrupt() {
        // No-op
    }
}
