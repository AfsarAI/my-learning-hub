package com.mylearninghub.monitor

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.os.Build
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import java.net.URI
import java.net.URLDecoder
import java.util.ArrayDeque

/**
 * OPTIONAL AccessibilityService (OFF by default — user explicitly opts in).
 * Strictly reads ONLY:
 * 1. Normal-mode address bar domain / safe canonical URL inside supported browsers.
 *    FAIL-CLOSED Incognito guard checks BOTH NotificationListener state AND top-toolbar/NTP
 *    private indicators BEFORE touching any URL bar node — never leaks private URLs!
 * 2. Foreground YouTube watch player title, channel, live timebar ("3:07 / 32:32" — overrides
 *    cached position on seek/scrub!), play/pause state & 3-layer Shorts detector.
 * NEVER reads password fields, forms, keystrokes, comments, or chat message bodies!
 */
class MlhAccessibilityService : AccessibilityService() {

    private val browserPackages = LiveSignalBus.supportedBrowserPackages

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

    private val privateIdMarkers = listOf(
        "incognito",
        "private_browsing",
        "private_mode",
        "secret_mode",
        "inprivate"
    )

    private val privateExactIdSuffixes = setOf(
        "incognito_indicator",
        "incognito_badge",
        "incognito_icon",
        "incognito_mode_indicator",
        "incognito_ntp_container",
        "incognito_reauth_view",
        "incognito_tabs_layout",
        "incognito_description_container",
        "toolbar_incognito_badge",
        "incognito_tabs_stub",
        "incognito_tab_switcher",
        "incognito_cookie_controls_icon"
    )

    private val chromeToolbarProbeIdSuffixes = setOf(
        "location_bar_status_icon",
        "location_bar_status_icon_frame",
        "tab_switcher_button",
        "optional_toolbar_button",
        "toolbar",
        "cookie_controls_icon",
        "url_bar",
        "location_bar_edit_text",
        "search_box_text"
    )

    private val privateTextMarkers = listOf(
        "you've gone incognito",
        "you\u2019ve gone incognito",
        "close all incognito",
        "close all private",
        "private browsing",
        "private tab",
        "private tabs",
        "inprivate",
        "secret mode",
        "search in incognito",
        "incognito"
    )

    private val shortsViewIdSuffixes = listOf(
        "reel_player_page_container",
        "reel_recycler",
        "reel_progress_bar",
        "reel_dyn_share",
        "reel_dyn_like",
        "reel_dyn_comment",
        "reel_dyn_dislike",
        "reel_player_underlay",
        "reel_watch_fragment",
        "shorts_container",
        "shorts_player",
        "reel_channel_bar",
        "reel_pivot_button",
        "reel_sound_info",
        "reel_metapanel"
    )

    private val shortsActionLabels = setOf(
        "like", "dislike", "comment", "share", "remix", "use this sound", "sound"
    )

    private val feedChipLabels = setOf(
        "all", "mixes", "music", "live", "gaming", "new to you", "podcasts", "news", "recently uploaded"
    )

    private val safeQueryParams = setOf("v", "slug", "list", "course", "week", "id")

    private val uiNoiseExact = setOf(
        "subscribe", "subscribed", "share", "download", "remix", "comments",
        "save", "clip", "thanks", "join", "home", "shorts", "subscriptions",
        "you", "library", "search", "sponsored", "ad", "skip ad", "like",
        "dislike", "report", "show more", "more", "description", "live chat",
        "ask", "hype", "shop", "create", "notifications", "cast", "autoplay",
        "captions", "settings", "fullscreen", "next", "previous", "mute",
        "tap to unmute", "original sound", "use this sound"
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
    private var stickyYtPlaying: Boolean = false
    @Volatile
    private var stickyYtUpdatedMs: Long = 0L
    @Volatile
    private var lastObservedYtPosSec: Int? = null
    @Volatile
    private var lastObservedYtPosChangedMs: Long = 0L

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString()?.lowercase().orEmpty()
        if (pkg.isBlank()) return

        val now = System.currentTimeMillis()
        val pkgChanged = pkg != lastScanPkg
        val evtType = event?.eventType ?: 0
        val isWindowOrInteract =
            evtType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED ||
                evtType == AccessibilityEvent.TYPE_VIEW_CLICKED ||
                evtType == AccessibilityEvent.TYPE_VIEW_SCROLLED
        val minInterval = if (pkgChanged || isWindowOrInteract) 350L else 750L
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
                LiveSignalBus.notifyChanged(200L)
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

    private fun isInsidePopupMenu(node: AccessibilityNodeInfo): Boolean {
        var cur: AccessibilityNodeInfo? = node
        var steps = 0
        while (cur != null && steps < 4) {
            val cls = cur.className?.toString()?.lowercase().orEmpty()
            val id = cur.viewIdResourceName?.lowercase().orEmpty()
            if (cls.contains("listview") ||
                cls.contains("dropdownlistview") ||
                cls.contains("menuitem") ||
                cls.contains("popupwindow") ||
                id.contains("app_menu") ||
                id.contains("menu_item") ||
                id.contains("overflow_menu")
            ) {
                return true
            }
            cur = try {
                cur.parent
            } catch (_: Exception) {
                null
            }
            steps++
        }
        return false
    }

    private fun readNodePrivateHaystack(node: AccessibilityNodeInfo): String {
        val sb = StringBuilder(128)
        node.text?.let { sb.append(it).append(' ') }
        node.contentDescription?.let { sb.append(it).append(' ') }
        node.hintText?.let { sb.append(it).append(' ') }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            node.tooltipText?.let { sb.append(it).append(' ') }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            node.stateDescription?.let { sb.append(it).append(' ') }
        }
        return sb.toString().trim().lowercase()
    }

    private fun inspectSingleBrowserRoot(root: AccessibilityNodeInfo, screenHeight: Int): Boolean {
        val maxToolbarY = (screenHeight * 0.28f).toInt()
        val rect = Rect()
        val queue = ArrayDeque<Pair<AccessibilityNodeInfo, Int>>()
        queue.add(root to 0)
        var visited = 0

        while (queue.isNotEmpty() && visited < 260) {
            val (node, depth) = queue.removeFirst()
            visited++
            if (node.isPassword || !node.isVisibleToUser) continue

            val resId = node.viewIdResourceName?.lowercase().orEmpty()
            val idTail = resId.substringAfter(":id/", resId)
            val inPopupMenu = isInsidePopupMenu(node)

            // Exact known Chrome/Brave Incognito resource IDs (never skipped unless inside popup menu!)
            if (idTail in privateExactIdSuffixes && !inPopupMenu) {
                return true
            }

            val isLauncherBtnId = inPopupMenu && (
                resId.contains("new_incognito") ||
                    resId.contains("open_incognito") ||
                    resId.contains("incognito_toggle") ||
                    resId.contains("incognito_menu")
                )
            if (resId.isNotBlank() && !isLauncherBtnId && privateIdMarkers.any { resId.contains(it) }) {
                return true
            }

            node.getBoundsInScreen(rect)
            val hay = readNodePrivateHaystack(node)
            if (hay.isNotEmpty()) {
                // Explicit Chrome/Brave Incognito NTP / hint greeting anywhere on screen
                if (hay.contains("you've gone incognito") ||
                    hay.contains("you\u2019ve gone incognito") ||
                    hay.contains("search in incognito") ||
                    hay.contains("private browsing")
                ) {
                    return true
                }

                // Skip popup menu launch items strictly inside menus (ListView / MenuItem / PopupWindow)
                val isMenuPrompt = inPopupMenu && (
                    hay.contains("new incognito") || hay.contains("new private")
                    )

                // Always inspect Chrome/Brave toolbar & status icon nodes (even if slightly below 24%)
                if (idTail in chromeToolbarProbeIdSuffixes && !isMenuPrompt) {
                    if (privateTextMarkers.any { hay.contains(it) }) {
                        return true
                    }
                }

                // Short UI chrome indicators inside top toolbar region
                if (rect.top in 0..maxToolbarY && !isMenuPrompt && hay.length <= 96) {
                    if (privateTextMarkers.any { hay.contains(it) }) {
                        return true
                    }
                }
            }

            if (depth < 12) {
                for (i in 0 until node.childCount.coerceAtMost(16)) {
                    node.getChild(i)?.let { queue.add(it to (depth + 1)) }
                }
            }
        }
        return false
    }

    /**
     * Checks BOTH rootInActiveWindow AND interactive windows from getWindows() for the active browser.
     */
    private fun detectPrivateBrowserWindow(root: AccessibilityNodeInfo, pkg: String, screenHeight: Int): Boolean {
        if (inspectSingleBrowserRoot(root, screenHeight)) return true
        val winList: List<AccessibilityWindowInfo> = try {
            windows ?: emptyList()
        } catch (_: Exception) {
            emptyList()
        }
        for (win in winList) {
            val wRoot = try {
                win.root
            } catch (_: Exception) {
                null
            } ?: continue
            val wPkg = wRoot.packageName?.toString()?.lowercase().orEmpty()
            if (wPkg != pkg) continue
            if (wRoot == root) continue
            if (inspectSingleBrowserRoot(wRoot, screenHeight)) return true
        }
        return false
    }

    /**
     * Confirms a normal-mode browser toolbar/URL bar or normal NTP is genuinely visible on screen
     * before clearing an active a11yPrivate latch (prevents Chrome scroll auto-hide toolbar leaks!).
     */
    private fun hasVisibleNormalBrowserToolbar(root: AccessibilityNodeInfo, pkg: String): Boolean {
        val normalIds = listOf(
            "$pkg:id/url_bar",
            "$pkg:id/location_bar_edit_text",
            "$pkg:id/omnibox_text",
            "$pkg:id/mozac_browser_toolbar_url_view",
            "$pkg:id/search_box_text",
            "$pkg:id/mv_tiles_container",
            "com.android.chrome:id/url_bar",
            "com.brave.browser:id/url_bar"
        )
        val rect = Rect()
        for (id in normalIds) {
            val nodes = safeFindById(root, id)
            for (node in nodes) {
                if (!node.isVisibleToUser || node.isPassword) continue
                node.getBoundsInScreen(rect)
                if (rect.width() > 40 && rect.height() > 16 && rect.top >= 0) {
                    val hay = readNodePrivateHaystack(node)
                    if (privateTextMarkers.any { hay.contains(it) }) return false
                    return true
                }
            }
        }
        return false
    }

    private fun inspectBrowser(root: AccessibilityNodeInfo, pkg: String, nowMs: Long) {
        val screenHeight = resources.displayMetrics.heightPixels.coerceAtLeast(800)

        // Synchronously re-poll active notifications BEFORE touching ANY URL bar node!
        LiveSignalBus.refreshBrowserIncognitoNotifications()

        // FAIL-CLOSED PRIVACY GUARD 1: Notification listener flagged this browser Incognito
        if (pkg in LiveSignalBus.notifIncognitoPackages) {
            val added = LiveSignalBus.markA11yPrivate(pkg)
            if (added) LiveSignalBus.notifyChanged(150L)
            return
        }

        // FAIL-CLOSED PRIVACY GUARD 2: Independent toolbar / multi-window / NTP private-mode detection
        if (detectPrivateBrowserWindow(root, pkg, screenHeight)) {
            val added = LiveSignalBus.markA11yPrivate(pkg)
            if (added) LiveSignalBus.notifyChanged(150L)
            return
        }

        // AUTO-HIDE TOOLBAR LATCH: If Chrome/browser is currently latched private (e.g., user scrolled down
        // and auto-hid toolbar), do NOT unlatch unless a normal-mode toolbar/NTP is genuinely visible!
        val normalToolbarVisible = hasVisibleNormalBrowserToolbar(root, pkg)
        if (pkg in LiveSignalBus.a11yPrivatePackages) {
            if (!normalToolbarVisible) {
                LiveSignalBus.clearBrowserFor(pkg)
                return
            }
            val removed = LiveSignalBus.clearA11yPrivate(pkg)
            if (removed) {
                LiveSignalBus.notifyChanged(180L)
            }
        }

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

        // Final synchronous notification re-check right before publishing URL candidate
        LiveSignalBus.refreshBrowserIncognitoNotifications()
        if (LiveSignalBus.isBrowserIncognito(pkg)) {
            LiveSignalBus.clearBrowserFor(pkg)
            return
        }

        val parsed = sanitizeBrowserCandidate(rawCandidate)
        if (parsed == null) {
            if (LiveSignalBus.browserPage.getAndSet(null) != null) {
                LiveSignalBus.notifyChanged(200L)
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
            LiveSignalBus.notifyChanged(200L)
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

            if (host == "leetcode.com" || host.endsWith(".leetcode.com")) {
                val prob = Regex("""^/problems/([a-z0-9-]+)""", RegexOption.IGNORE_CASE).find(path)
                if (prob != null) {
                    val slug = prob.groupValues[1].lowercase()
                    return ParsedUrl("leetcode.com", "https://leetcode.com/problems/$slug/", null, false)
                }
            }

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

    private data class ShortsDetectionResult(
        val isShort: Boolean,
        val handle: String? = null,
        val caption: String? = null
    )

    /**
     * 3-Layer False-Positive-Safe YouTube Shorts Detector (handles Litho/Elements UI where
     * reel_* resource IDs are stripped or obfuscated on Android 15!).
     */
    private fun detectYouTubeShorts(
        root: AccessibilityNodeInfo,
        pkg: String,
        screenWidth: Int,
        screenHeight: Int
    ): ShortsDetectionResult {
        // Layer 1 direct ID lookup fast path
        val hasDirectId = shortsViewIdSuffixes.any { suffix ->
            safeFindById(root, "$pkg:id/$suffix").isNotEmpty() ||
                safeFindById(root, "com.google.android.youtube:id/$suffix").isNotEmpty()
        }

        val hasStandardTimebarIds =
            safeFindById(root, "$pkg:id/time_bar_current_time").isNotEmpty() ||
                safeFindById(root, "com.google.android.youtube:id/time_bar_current_time").isNotEmpty()

        val rect = Rect()
        val queue = ArrayDeque<Pair<AccessibilityNodeInfo, Int>>()
        queue.add(root to 0)
        var visited = 0

        var matchedSuffixId = hasDirectId
        var sawWatchTimebar = hasStandardTimebarIds
        var feedChipHits = 0
        var durationBadgeHits = 0
        val rightRailActions = HashSet<String>()
        var shortsTabSelected = false
        var sawPlayerCue = false
        var candidateHandle: String? = null
        var candidateCaption: String? = null

        val rightRailMinX = (screenWidth * 0.66f).toInt()
        val topFeedMaxY = (screenHeight * 0.22f).toInt()
        val bottomTabMinY = (screenHeight * 0.84f).toInt()

        while (queue.isNotEmpty() && visited < 220) {
            val (node, depth) = queue.removeFirst()
            visited++
            if (node.isPassword) continue

            val resId = node.viewIdResourceName?.lowercase().orEmpty()
            if (!matchedSuffixId && resId.isNotBlank()) {
                val idTail = resId.substringAfter(":id/", resId)
                if (shortsViewIdSuffixes.any { idTail == it || idTail.endsWith(it) }) {
                    matchedSuffixId = true
                }
            }

            node.getBoundsInScreen(rect)
            val txt = node.text?.toString()?.trim().orEmpty()
            val desc = node.contentDescription?.toString()?.trim().orEmpty()
            val txtLow = txt.lowercase()
            val descLow = desc.lowercase()

            if (timebarPattern.matches(txt) || timebarPattern.matches(desc)) {
                sawWatchTimebar = true
            }

            // Feed false-positive guards
            if (rect.top in 0..topFeedMaxY && txtLow in feedChipLabels) {
                feedChipHits++
            }
            if (singleTimePattern.matches(txt) && rect.top in (screenHeight * 0.18f).toInt()..(screenHeight * 0.82f).toInt()) {
                durationBadgeHits++
            }

            // Bottom nav Shorts tab selected?
            if (rect.top >= bottomTabMinY && (txtLow == "shorts" || descLow == "shorts") && node.isSelected) {
                shortsTabSelected = true
            }

            // Right-edge vertical Shorts action rail (Like / Dislike / Comment / Share / Remix / Sound)
            if (rect.left >= rightRailMinX && rect.top >= (screenHeight * 0.25f).toInt() && rect.bottom <= (screenHeight * 0.96f).toInt()) {
                for (act in shortsActionLabels) {
                    if (txtLow == act || descLow == act || descLow.startsWith("$act ") || descLow.contains("this $act")) {
                        rightRailActions.add(act)
                    }
                }
            }

            // Player cues & optional handle/caption extraction (left/bottom region, NOT comments!)
            if (txtLow == "subscribe" || txtLow == "subscribed" || descLow.contains("mute") || txtLow.contains("original sound") || descLow.contains("original sound")) {
                sawPlayerCue = true
            }
            if (rect.left < rightRailMinX && rect.top in (screenHeight * 0.55f).toInt()..(screenHeight * 0.90f).toInt()) {
                if (candidateHandle == null && txt.startsWith("@") && txt.length in 3..45 && !txt.contains(" ")) {
                    candidateHandle = cleanChannel(txt)
                    sawPlayerCue = true
                } else if (candidateCaption == null && isValidVideoTitle(txt) && txt.length in 8..90 && !txt.startsWith("@")) {
                    candidateCaption = txt.take(90)
                }
            }

            if (depth < 12) {
                for (i in 0 until node.childCount.coerceAtMost(14)) {
                    node.getChild(i)?.let { queue.add(it to (depth + 1)) }
                }
            }
        }

        // Strict negative guards against regular Watch player & Home/Subscriptions feed
        if (sawWatchTimebar) return ShortsDetectionResult(false)
        if (!matchedSuffixId && (feedChipHits >= 2 || durationBadgeHits >= 2)) {
            return ShortsDetectionResult(false)
        }

        val isShort =
            matchedSuffixId ||
                rightRailActions.size >= 2 ||
                (shortsTabSelected && sawPlayerCue)

        return if (isShort) {
            ShortsDetectionResult(true, candidateHandle, candidateCaption)
        } else {
            ShortsDetectionResult(false)
        }
    }

    private fun inspectYouTube(root: AccessibilityNodeInfo, pkg: String, nowMs: Long) {
        val isMusic = pkg == "com.google.android.apps.youtube.music"
        val appLabel = if (isMusic) "YT Music" else "YouTube"
        val dm = resources.displayMetrics
        val screenWidth = dm.widthPixels.coerceAtLeast(720)
        val screenHeight = dm.heightPixels.coerceAtLeast(800)
        val isLandscape = screenWidth > screenHeight

        // 1. 3-Layer Shorts Detection (immediately clears sticky regular video cache!)
        if (!isMusic && !isLandscape) {
            val shorts = detectYouTubeShorts(root, pkg, screenWidth, screenHeight)
            if (shorts.isShort) {
                clearStickyYouTube()
                val prevShort = LiveSignalBus.youtubeShortVisible.getAndSet(true)
                val shortSignal = RichMediaSignal(
                    packageName = pkg,
                    appName = appLabel,
                    title = shorts.caption ?: "YouTube Short",
                    channelName = shorts.handle,
                    isShort = true,
                    isPlaying = true,
                    source = "accessibility_shorts",
                    updatedAtMs = nowMs
                )
                val prevMedia = LiveSignalBus.a11yMedia.getAndSet(shortSignal)
                val changed = !prevShort ||
                    prevMedia?.isShort != true ||
                    prevMedia.channelName != shortSignal.channelName ||
                    prevMedia.title != shortSignal.title
                if (changed) {
                    LiveSignalBus.notifyChanged(350L)
                }
                return
            }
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
        val textCandidates = ArrayList<Pair<Int, String>>()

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

        // Handle results + sticky fullscreen cache (ALWAYS override stickyYtPosSec when timebar visible!)
        // Strict play-only rule: verify "Pause video" button OR advancing timebar!
        if (posSec != null) {
            if (lastObservedYtPosSec == null || posSec != lastObservedYtPosSec) {
                lastObservedYtPosSec = posSec
                lastObservedYtPosChangedMs = nowMs
            }
        }
        val timebarAdvancing =
            posSec != null &&
                lastObservedYtPosSec != null &&
                lastObservedYtPosChangedMs > 0L &&
                nowMs - lastObservedYtPosChangedMs <= 3_000L
        val verifiedPlaying = playing ?: (if (timebarAdvancing) true else if (posSec != null) false else stickyYtPlaying)

        val safeStickyTitle = stickyYtTitle
        if (title != null) {
            stickyYtTitle = title
            stickyYtChannel = channel ?: stickyYtChannel
            stickyYtDurationSec = durSec ?: stickyYtDurationSec
            if (posSec != null) {
                stickyYtPosSec = posSec // Explicit forward or backward scrub override!
            }
            stickyYtPlaying = verifiedPlaying
            stickyYtUpdatedMs = nowMs
            publishYt(pkg, appLabel, title, stickyYtChannel, stickyYtPlaying, stickyYtPosSec, stickyYtDurationSec, nowMs, wasShort)
        } else if (sawBottomBrowseTab && !sawWatchIndicator && !isLandscape) {
            val hadPrev = safeStickyTitle != null || LiveSignalBus.a11yMedia.get() != null
            clearStickyYouTube()
            LiveSignalBus.a11yMedia.set(null)
            if (hadPrev || wasShort) LiveSignalBus.notifyChanged(200L)
        } else if (safeStickyTitle != null && (isLandscape || sawWatchIndicator)) {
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
            stickyYtUpdatedMs = nowMs
            publishYt(pkg, appLabel, safeStickyTitle, stickyYtChannel, stickyYtPlaying, nextPos, stickyYtDurationSec, nowMs, wasShort)
        } else if (wasShort) {
            LiveSignalBus.a11yMedia.set(null)
            LiveSignalBus.notifyChanged(200L)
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
            positionSampledAtMs = nowMs,
            source = "accessibility",
            updatedAtMs = nowMs
        )
        val prev = LiveSignalBus.a11yMedia.getAndSet(next)
        val prevPos = prev?.positionSeconds
        val nextPos = next.positionSeconds
        val posJumped = prevPos != null &&
            nextPos != null &&
            kotlin.math.abs(nextPos - prevPos) >= 2
        val meaningfulChange =
            forceNotify ||
                prev == null ||
                prev.title != next.title ||
                prev.channelName != next.channelName ||
                prev.isPlaying != next.isPlaying ||
                prev.isShort != next.isShort ||
                prev.durationSeconds != next.durationSeconds ||
                posJumped
        if (meaningfulChange) {
            LiveSignalBus.notifyChanged(if (posJumped) 180L else 220L)
        }
    }

    private fun clearStickyYouTube() {
        stickyYtTitle = null
        stickyYtChannel = null
        stickyYtDurationSec = null
        stickyYtPosSec = null
        stickyYtPlaying = false
        stickyYtUpdatedMs = 0L
        lastObservedYtPosSec = null
        lastObservedYtPosChangedMs = 0L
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
        LiveSignalBus.a11yPrivatePackages.clear()
        LiveSignalBus.a11yPrivateLatchedAtMs.clear()
        return super.onUnbind(intent)
    }

    override fun onInterrupt() {
        // No-op
    }
}
