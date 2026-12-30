'use strict';

const DEFAULT_API_BASE = 'https://my-learning-hub-steel.vercel.app';
const IDLE_THRESHOLD_SEC = 120; // 2m without mouse/keyboard -> evaluate away (unless AI dictation/audio/video active!)
const ALARM_NAME = 'mlh_browser_tick';
const MAX_HEARTBEAT_DELTA_SEC = 45;
const FLUSH_MIN_INTERVAL_MS = 12_000;
const TAB_SWITCH_DEBOUNCE_MS = 25; // Sub-second coalescing for instant tab switches!

const EXCLUDED_HOSTS = [
  'my-learning-hub-steel.vercel.app',
  'accounts.google.com',
  'myaccount.google.com',
  'mail.google.com',
  'passwords.google.com',
  'pay.google.com',
  'payments.google.com',
  'login.microsoftonline.com',
  'auth0.com',
];

const EXCLUDED_PATTERNS = [
  /(^|\.)onlinesbi\.sbi$/i,
  /(^|\.)hdfcbank\.com$/i,
  /(^|\.)icicibank\.com$/i,
  /(^|\.)axisbank\.com$/i,
  /(^|\.)kotak\.com$/i,
  /(^|\.)sbi\.co\.in$/i,
  /(^|\.)pnbindia\.in$/i,
  /(^|\.)paytm\.com$/i,
  /(^|\.)phonepe\.com$/i,
  /(^|\.)razorpay\.com$/i,
  /(^|\.)stripe\.com$/i,
  /(^|\.)1password\.com$/i,
  /(^|\.)bitwarden\.com$/i,
  /(^|\.)lastpass\.com$/i,
  /(^|\.)dashlane\.com$/i,
  /^(netbanking|banking|upi|payments)\./i,
];

// Runtime tracking state (NEVER assume windowFocused=true on service worker wake!)
const tabYtVideoMap = new Map();
const tabContextMetaMap = new Map();
const tabIitmVideoMap = new Map();
const tabMediaStateMap = new Map();

let activeTabState = null; // { tabId, windowId, url, domain, title, audible, sessionStartedAt, lastTickMs, lastFlushMs }
let currentIdleState = 'active';
let tabSyncTimer = null;
let lastKeepAliveMs = 0;
let seqCounter = Date.now();
let cachedBrowserIdentity = null; // { clientId, browserName, browserKey }

function nextSeq() {
  const now = Date.now();
  seqCounter = Math.max(seqCounter + 1, now);
  return seqCounter;
}

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeBaseUrl(raw) {
  const cleaned = String(raw || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(cleaned) ? cleaned : DEFAULT_API_BASE;
}

async function detectBrowserIdentity() {
  if (cachedBrowserIdentity) return cachedBrowserIdentity;
  const stored = await chrome.storage.local.get(['clientId', 'browserName', 'browserKey']);
  let clientId = typeof stored.clientId === 'string' && stored.clientId.trim() ? stored.clientId.trim() : '';
  if (!clientId) {
    clientId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `br-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  let browserName = 'Chrome';
  let browserKey = 'chrome';
  try {
    if (typeof navigator !== 'undefined' && navigator.brave && typeof navigator.brave.isBrave === 'function') {
      const isBrave = await navigator.brave.isBrave();
      if (isBrave) {
        browserName = 'Brave';
        browserKey = 'brave';
      }
    }
    if (browserKey === 'chrome' && typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      if (/Edg\//i.test(ua)) {
        browserName = 'Edge';
        browserKey = 'edge';
      } else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) {
        browserName = 'Opera';
        browserKey = 'opera';
      } else if (/Vivaldi/i.test(ua)) {
        browserName = 'Vivaldi';
        browserKey = 'vivaldi';
      } else if (/Firefox/i.test(ua)) {
        browserName = 'Firefox';
        browserKey = 'firefox';
      } else if (/Chromium/i.test(ua)) {
        browserName = 'Chromium';
        browserKey = 'chromium';
      }
    }
  } catch {
    // Keep Chrome fallback
  }

  cachedBrowserIdentity = { clientId, browserName, browserKey };
  await chrome.storage.local.set(cachedBrowserIdentity);
  return cachedBrowserIdentity;
}

function isYouTubeVideoUrl(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    if (h !== 'www.youtube.com' && h !== 'youtube.com' && h !== 'm.youtube.com') return false;
    return u.pathname === '/watch' || u.pathname.startsWith('/shorts/');
  } catch {
    return false;
  }
}

function isPrivacyBlocked(tab) {
  if (!tab || tab.incognito) return true;
  const rawUrl = tab.url || '';
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return true;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (EXCLUDED_HOSTS.some((ex) => host === ex || host.endsWith(`.${ex}`))) return true;
    if (EXCLUDED_PATTERNS.some((re) => re.test(host))) return true;
  } catch {
    return true;
  }
  return false;
}

async function getWindowSnapshot(windowId) {
  try {
    const win =
      typeof windowId === 'number' && windowId >= 0
        ? await chrome.windows.get(windowId)
        : await chrome.windows.getLastFocused();
    if (!win) return { focused: false, bounds: null };
    const state =
      win.state === 'maximized' || win.state === 'fullscreen' || win.state === 'minimized'
        ? win.state
        : 'normal';
    const bounds =
      typeof win.left === 'number' &&
      typeof win.top === 'number' &&
      typeof win.width === 'number' &&
      typeof win.height === 'number' &&
      win.width > 0 &&
      win.height > 0
        ? { left: Math.round(win.left), top: Math.round(win.top), width: Math.round(win.width), height: Math.round(win.height), state }
        : null;
    return {
      focused: Boolean(win.focused && state !== 'minimized'),
      bounds,
    };
  } catch {
    return { focused: false, bounds: null };
  }
}

async function getConfig() {
  const stored = await chrome.storage.local.get(['apiBaseUrl', 'extToken', 'connectedHandle', 'connectedName']);
  return {
    apiBaseUrl: normalizeBaseUrl(stored.apiBaseUrl),
    extToken: typeof stored.extToken === 'string' ? stored.extToken.trim() : '',
    connectedHandle: stored.connectedHandle || '',
    connectedName: stored.connectedName || '',
  };
}

function friendlyBucketLabel(bucket) {
  const map = {
    iitm: 'IITM BS Portal',
    leetcode: 'LeetCode',
    github: 'GitHub',
    chatgpt: 'ChatGPT',
    gemini: 'Gemini',
    other_ai: 'AI / Cloud',
    coding_other: 'Coding Judge',
    docs_research: 'Docs & Research',
    distraction: 'Distraction',
    other: 'Browsing',
    yt_study: 'YouTube • Study',
    yt_entertainment: 'YouTube • Entertainment',
    yt_shorts: 'YouTube Short',
  };
  return map[bucket] || bucket || 'Browser';
}

async function postJson(action, payload) {
  const cfg = await getConfig();
  if (!cfg.extToken) return { ok: false, skipped: true };
  const identity = await detectBrowserIdentity();
  try {
    const res = await fetch(`${cfg.apiBaseUrl}/api/monitor?action=${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Extension-Token': cfg.extToken,
      },
      body: JSON.stringify({
        clientId: identity.clientId,
        browserName: identity.browserName,
        browserKey: identity.browserKey,
        seq: nextSeq(),
        ...payload,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      await chrome.storage.local.set({
        lastError: json?.error?.message || `Sync failed (HTTP ${res.status})`,
      });
      return { ok: false, status: res.status, json };
    }
    return { ok: true, json };
  } catch {
    await chrome.storage.local.set({
      lastError: 'Network error reaching Study Monitor server.',
    });
    return { ok: false };
  }
}

async function sendKeepAlivePing(windowFocused = false) {
  const now = Date.now();
  if (now - lastKeepAliveMs < 20_000) return;
  lastKeepAliveMs = now;
  const res = await postJson('ext-browser-heartbeat', {
    eventType: 'keep_alive',
    windowFocused,
    liveStatus: currentIdleState === 'active' ? 'online' : 'away',
  });
  if (res.ok) {
    await chrome.storage.local.set({
      lastSyncedAt: new Date().toISOString(),
      idleState: currentIdleState,
      lastError: '',
    });
  }
}

function getIitmVideoMeta(tabId) {
  return tabIitmVideoMap.get(tabId) || null;
}

function getEffectiveTabMedia(tabId) {
  const iitm = tabIitmVideoMap.get(tabId) || null;
  const page = tabMediaStateMap.get(tabId) || null;
  const hasVideoElement = Boolean(iitm || page?.hasVideoElement);
  const isPlaying = Boolean(iitm?.isPlaying || page?.isPlaying);
  const userIdleSec = typeof page?.userIdleSec === 'number' ? page.userIdleSec : 0;
  const mediaState = hasVideoElement ? (isPlaying ? 'playing' : 'paused') : 'none';
  return { hasVideoElement, isPlaying, mediaState, userIdleSec };
}

function isTabVideoPlaying(tabId) {
  const eff = getEffectiveTabMedia(tabId);
  return eff.hasVideoElement && eff.isPlaying;
}

function isTabIdleByEngagement(tabId) {
  const eff = getEffectiveTabMedia(tabId);
  if (eff.hasVideoElement) return !eff.isPlaying;
  if (currentIdleState !== 'active') return true;
  const page = tabMediaStateMap.get(tabId);
  if (page && typeof page.lastActivityAtMs === 'number' && page.lastActivityAtMs > 0) {
    return Date.now() - page.lastActivityAtMs >= IDLE_THRESHOLD_SEC * 1000;
  }
  return false;
}

function shouldStayActiveWhileIdle(state) {
  if (!state) return false;
  // Strict play-only rule: ONLY actively playing videos keep an idle tab alive!
  // Reading/coding/AI tools (Gemini, ChatGPT, LeetCode, Docs) strictly stop at 120s idle!
  return isTabVideoPlaying(state.tabId);
}

async function collectBackgroundMedia(excludeTabId) {
  const results = [];
  const seen = new Set();
  const seenTabIds = new Set();
  try {
    const audibleTabs = await chrome.tabs.query({ audible: true });
    for (const tab of audibleTabs) {
      if (!tab || tab.id === excludeTabId || isPrivacyBlocked(tab)) continue;
      if (results.length >= 3) break;
      const rawUrl = tab.url || '';
      let domain = '';
      let videoId = '';
      let isShort = false;
      try {
        const u = new URL(rawUrl);
        domain = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
        if (domain === 'youtube.com' && u.pathname === '/watch') {
          videoId = u.searchParams.get('v') || '';
        } else if (domain === 'youtube.com' && u.pathname.startsWith('/shorts/')) {
          videoId = (u.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,20})/) || [])[1] || '';
          isShort = true;
        }
      } catch {
        continue;
      }
      const cachedYt = tabYtVideoMap.get(tab.id);
      const effectiveVid = videoId || (cachedYt ? cachedYt.videoId : '');
      const dedupeKey = effectiveVid ? `vid:${effectiveVid}` : `tab:${tab.id}:${domain}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      seenTabIds.add(tab.id);

      const cleanTitle = (cachedYt?.title || tab.title || domain)
        .replace(/^\(\d+\)\s*/, '')
        .replace(/\s*-\s*YouTube$/i, '')
        .trim()
        .slice(0, 180);

      results.push({
        tabId: tab.id,
        videoId: effectiveVid,
        url: effectiveVid
          ? isShort || cachedYt?.isShort
            ? `https://www.youtube.com/shorts/${effectiveVid}`
            : `https://www.youtube.com/watch?v=${effectiveVid}`
          : rawUrl.slice(0, 300),
        domain: effectiveVid ? 'youtube.com' : domain,
        title: domain.includes('whatsapp') ? 'WhatsApp Web' : cleanTitle || domain,
        channelName: cachedYt?.channelName || null,
        sourceBucket: effectiveVid
          ? isShort || cachedYt?.isShort
            ? 'yt_shorts'
            : 'yt_entertainment'
          : domain.includes('spotify') || domain.includes('music')
            ? 'distraction'
            : 'other',
        classification: effectiveVid ? (isShort || cachedYt?.isShort ? 'shorts' : 'entertainment') : 'other',
        isPlaying: true,
        isShort: Boolean(isShort || cachedYt?.isShort),
        thumbnailUrl: effectiveVid ? `https://i.ytimg.com/vi/${effectiveVid}/hqdefault.jpg` : null,
        positionSeconds: cachedYt?.positionSeconds ?? 0,
        durationSeconds: cachedYt?.durationSeconds ?? null,
        playbackRate: cachedYt?.playbackRate ?? 1,
      });
    }

    // Also include tracked playing video tabs whose audible flag hasn't settled yet
    if (results.length < 3) {
      for (const [tId, yt] of tabYtVideoMap.entries()) {
        if (results.length >= 3) break;
        if (tId === excludeTabId || seenTabIds.has(tId) || !yt.isPlaying) continue;
        const dedupeKey = `vid:${yt.videoId}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        results.push({
          tabId: tId,
          videoId: yt.videoId,
          url: yt.url || `https://www.youtube.com/watch?v=${yt.videoId}`,
          domain: 'youtube.com',
          title: yt.title || 'YouTube Video',
          channelName: yt.channelName || null,
          sourceBucket: yt.isShort ? 'yt_shorts' : 'yt_entertainment',
          classification: yt.isShort ? 'shorts' : 'entertainment',
          isPlaying: true,
          isShort: Boolean(yt.isShort),
          thumbnailUrl: `https://i.ytimg.com/vi/${yt.videoId}/hqdefault.jpg`,
          positionSeconds: yt.positionSeconds ?? 0,
          durationSeconds: yt.durationSeconds ?? null,
          playbackRate: yt.playbackRate ?? 1,
        });
      }
    }
  } catch {
    // Ignore tab query errors
  }
  return results;
}

async function sendYouTubeHeartbeat(payload, senderTab) {
  const tabId = senderTab?.id;
  if (tabId !== undefined && tabId >= 0) {
    if (payload.liveStatus === 'offline') {
      tabYtVideoMap.delete(tabId);
    } else if (payload.videoId) {
      tabYtVideoMap.set(tabId, {
        videoId: payload.videoId,
        title: payload.title || 'YouTube Video',
        channelName: payload.channelName || null,
        url: payload.url || null,
        isShort: Boolean(payload.isShort),
        isPlaying: payload.liveStatus === 'watching' && payload.isPlaying !== false,
        positionSeconds: Number(payload.positionSeconds) || 0,
        durationSeconds: Number(payload.durationSeconds) > 0 ? Number(payload.durationSeconds) : null,
        playbackRate: Number(payload.playbackRate) || 1,
      });
    }
  }

  // CRITICAL: Verify actual OS window focus + tab.active before claiming foreground!
  const winSnap = await getWindowSnapshot(senderTab?.windowId);
  const isTabActive = senderTab ? Boolean(senderTab.active) : false;
  const isForeground = Boolean(winSnap.focused && isTabActive);
  const isPlayingAudible = Boolean(payload.liveStatus === 'watching' && payload.isPlaying !== false);

  // Never let an unfocused paused background YouTube tab spam the server!
  if (!isForeground && !isPlayingAudible && payload.liveStatus !== 'offline') {
    return;
  }

  const backgroundMedia = isForeground ? await collectBackgroundMedia(tabId) : undefined;

  const res = await postJson('ext-heartbeat', {
    ...payload,
    ...(typeof tabId === 'number' && tabId >= 0 ? { tabId } : {}),
    windowFocused: isForeground,
    isBackgroundMedia: !isForeground && isPlayingAudible,
    windowBounds: winSnap.bounds,
    ...(backgroundMedia !== undefined ? { backgroundMedia } : {}),
  });

  if (res.ok) {
    lastKeepAliveMs = Date.now();
    const cls = res.json.classification || (payload.isShort ? 'shorts' : 'entertainment');
    const bucket = cls === 'study' ? 'yt_study' : cls === 'shorts' ? 'yt_shorts' : 'yt_entertainment';
    await chrome.storage.local.set({
      lastSyncedAt: new Date().toISOString(),
      lastTitle: payload.title || 'YouTube Video',
      lastDomain: 'youtube.com',
      lastBucket: bucket,
      lastBucketLabel: friendlyBucketLabel(bucket),
      lastClassification: cls,
      lastCategoryName: res.json.youtubeCategoryName || null,
      lastStatus: payload.liveStatus || 'watching',
      idleState: currentIdleState,
      lastError: '',
    });
  }
}

async function flushBrowserState(state, statusOverride, includeDelta = true) {
  if (!state) return;
  const now = Date.now();
  const winSnap = await getWindowSnapshot(state.windowId);
  const iitmVid = getIitmVideoMeta(state.tabId);
  const isPlayingVid = isTabVideoPlaying(state.tabId);

  // Verify tab is genuinely still active inside its window
  let isTabActive = true;
  if (statusOverride !== 'offline') {
    try {
      const liveTab = await chrome.tabs.get(state.tabId);
      isTabActive = Boolean(liveTab.active);
      state.audible = Boolean(liveTab.audible);
      if (liveTab.title) state.title = liveTab.title;
    } catch {
      isTabActive = false;
    }
  }

  const isForeground = Boolean(winSnap.focused && isTabActive && statusOverride !== 'offline');
  const effMedia = getEffectiveTabMedia(state.tabId);
  const pageIdle = isTabIdleByEngagement(state.tabId);
  const keepActive = !pageIdle || shouldStayActiveWhileIdle(state);
  const canCountTime =
    includeDelta &&
    statusOverride !== 'paused' &&
    statusOverride !== 'offline' &&
    statusOverride !== 'away' &&
    ((effMedia.hasVideoElement && effMedia.isPlaying) ||
      (!effMedia.hasVideoElement && isForeground && keepActive));

  // CRITICAL: Synchronously capture & reset lastTickMs to eliminate concurrent double-counting!
  const prevTickMs = state.lastTickMs;
  state.lastTickMs = now;
  state.lastFlushMs = now;
  const secondsDelta =
    canCountTime && prevTickMs
      ? Math.max(0, Math.min(MAX_HEARTBEAT_DELTA_SEC, Math.round((now - prevTickMs) / 1000)))
      : 0;

  // CRITICAL: Unfocused non-playing tabs NEVER send competing foreground 'paused'/'active' pings!
  if (!isForeground && !isPlayingVid && statusOverride !== 'offline' && statusOverride !== 'away') {
    await sendKeepAlivePing(false);
    return;
  }

  const extraMeta = {
    ...(tabContextMetaMap.get(state.tabId) || {}),
    ...(iitmVid || {}),
    hasVideoElement: effMedia.hasVideoElement,
    isPlaying: effMedia.hasVideoElement ? effMedia.isPlaying : undefined,
    mediaState: effMedia.mediaState,
  };
  const liveStatus =
    statusOverride ||
    (effMedia.hasVideoElement
      ? effMedia.isPlaying
        ? 'watching'
        : 'paused'
      : keepActive
        ? 'active'
        : 'away');

  const backgroundMedia = await collectBackgroundMedia(isForeground ? state.tabId : -1);

  const res = await postJson('ext-browser-heartbeat', {
    liveStatus,
    windowFocused: isForeground,
    isBackgroundMedia: !isForeground && isPlayingVid,
    windowBounds: winSnap.bounds,
    backgroundMedia,
    url: state.url,
    domain: state.domain,
    title: state.title,
    secondsDelta: liveStatus === 'paused' || liveStatus === 'away' || liveStatus === 'offline' ? 0 : secondsDelta,
    hasVideoElement: effMedia.hasVideoElement,
    isPlaying: effMedia.hasVideoElement ? effMedia.isPlaying && liveStatus === 'watching' : liveStatus === 'active' || liveStatus === 'watching',
    mediaState: liveStatus === 'paused' ? 'paused' : effMedia.mediaState,
    isIdle: pageIdle && !isPlayingVid,
    studyDate: getLocalDateKey(),
    tzOffset: new Date().getTimezoneOffset(),
    sessionStartedAt: state.sessionStartedAt,
    contextMeta: extraMeta,
    ...(statusOverride === 'offline' || statusOverride === 'away' ? { ifPageKeyMatches: true } : {}),
  });

  if (res.ok && !res.json.excluded && !res.json.skipped) {
    lastKeepAliveMs = now;
    const bucket = res.json.sourceBucket || 'other';
    await chrome.storage.local.set({
      lastSyncedAt: new Date().toISOString(),
      lastTitle: res.json.title || state.title || state.domain,
      lastDomain: state.domain,
      lastBucket: bucket,
      lastBucketLabel: friendlyBucketLabel(bucket),
      lastClassification: res.json.classification || 'other',
      lastCategoryName: extraMeta.difficulty || extraMeta.section || null,
      lastStatus: liveStatus,
      idleState: currentIdleState,
      lastError: '',
    });
  } else if (res.ok) {
    lastKeepAliveMs = now;
  }
}

async function flushPreviousSecondsOnly(state, wasPlayingOverride) {
  if (!state || !state.lastTickMs) return;
  const eff = getEffectiveTabMedia(state.tabId);
  const isPlaying = typeof wasPlayingOverride === 'boolean' ? wasPlayingOverride : eff.isPlaying;
  if (eff.hasVideoElement && !isPlaying) return;
  if (!eff.hasVideoElement && isTabIdleByEngagement(state.tabId)) return;
  const prevTick = state.lastTickMs;
  state.lastTickMs = Date.now();
  const delta = Math.max(0, Math.min(MAX_HEARTBEAT_DELTA_SEC, Math.round((Date.now() - prevTick) / 1000)));
  if (delta <= 0) return;
  await postJson('ext-browser-heartbeat', {
    flushOnly: true,
    url: state.url,
    domain: state.domain,
    title: state.title,
    secondsDelta: delta,
    hasVideoElement: eff.hasVideoElement,
    isPlaying: true,
    mediaState: eff.hasVideoElement ? 'playing' : 'none',
    studyDate: getLocalDateKey(),
    tzOffset: new Date().getTimezoneOffset(),
    contextMeta: tabContextMetaMap.get(state.tabId) || {},
  });
}

async function handleActiveTabChange(tab, opts = {}) {
  const winSnap = await getWindowSnapshot(tab?.windowId);

  if (!tab || isPrivacyBlocked(tab)) {
    if (activeTabState) {
      await flushBrowserState(activeTabState, 'offline', true);
      activeTabState = null;
    }
    await sendKeepAlivePing(winSnap.focused);
    return;
  }

  if (isYouTubeVideoUrl(tab.url || '')) {
    const prev = activeTabState;
    activeTabState = null;
    // Flush previous tab's seconds WITHOUT wiping active_sessions (zero offline flicker!)
    if (prev) {
      void flushPreviousSecondsOnly(prev);
    }
    // Immediately send the YouTube tab itself (don't wait for content script!)
    const cachedYt = tabYtVideoMap.get(tab.id);
    let vid = cachedYt?.videoId || '';
    let isShort = Boolean(cachedYt?.isShort);
    try {
      const u = new URL(tab.url);
      if (u.pathname === '/watch') vid = u.searchParams.get('v') || vid;
      else if (u.pathname.startsWith('/shorts/')) {
        vid = (u.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,20})/) || [])[1] || vid;
        isShort = true;
      }
    } catch {
      // ignore
    }
    if (vid) {
      const cleanYtTitle = (cachedYt?.title || tab.title || 'YouTube Video')
        .replace(/^\(\d+\)\s*/, '')
        .replace(/\s*-\s*YouTube$/i, '')
        .trim();
      const ytPlaying = cachedYt ? Boolean(cachedYt.isPlaying) : Boolean(tab.audible);
      await sendYouTubeHeartbeat(
        {
          liveStatus: ytPlaying ? 'watching' : 'paused',
          videoId: vid,
          title: cleanYtTitle,
          channelName: cachedYt?.channelName || null,
          url: isShort ? `https://www.youtube.com/shorts/${vid}` : `https://www.youtube.com/watch?v=${vid}`,
          isShort,
          positionSeconds: cachedYt?.positionSeconds ?? 0,
          durationSeconds: cachedYt?.durationSeconds ?? null,
          isPlaying: ytPlaying,
          mediaState: ytPlaying ? 'playing' : 'paused',
          hasVideoElement: true,
          playbackRate: cachedYt?.playbackRate ?? 1,
          secondsDelta: 0,
          studyDate: getLocalDateKey(),
          tzOffset: new Date().getTimezoneOffset(),
        },
        tab
      );
    }
    return;
  }

  let domain = '';
  try {
    domain = new URL(tab.url).hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  } catch {
    return;
  }

  const samePage =
    activeTabState &&
    activeTabState.tabId === tab.id &&
    activeTabState.url === tab.url;

  if (samePage) {
    let changed = false;
    activeTabState.windowId = tab.windowId;
    if (tab.title && tab.title !== activeTabState.title) {
      activeTabState.title = tab.title;
      changed = true;
    }
    if (typeof tab.audible === 'boolean' && tab.audible !== activeTabState.audible) {
      activeTabState.audible = tab.audible;
      changed = true;
    }
    if (changed || opts.forceFlush) {
      await flushBrowserState(activeTabState, undefined, true);
    }
    return;
  }

  const prev = activeTabState;
  activeTabState = {
    tabId: tab.id,
    windowId: tab.windowId,
    url: tab.url,
    domain,
    title: tab.title || domain,
    audible: Boolean(tab.audible),
    sessionStartedAt: new Date().toISOString(),
    lastTickMs: Date.now(),
    lastFlushMs: 0,
  };

  // Push NEW tab FIRST (atomic replace -> ~150-350ms, ZERO offline flicker!)
  const newTabPromise =
    (winSnap.focused && (currentIdleState === 'active' || shouldStayActiveWhileIdle(activeTabState))) ||
    isTabVideoPlaying(tab.id)
      ? flushBrowserState(activeTabState, 'active', false)
      : winSnap.focused
        ? flushBrowserState(activeTabState, 'away', false)
        : Promise.resolve();

  // Flush previous tab's accumulated seconds in parallel without wiping active_sessions!
  if (prev) {
    void flushPreviousSecondsOnly(prev);
  }
  await newTabPromise;
}

async function syncCurrentActiveTab(opts = {}) {
  try {
    // STRICT: Only query the currently focused window when waking up, NOT arbitrary background windows!
    const win = await chrome.windows.getLastFocused();
    if (!win || !win.focused || win.state === 'minimized') {
      if (activeTabState && !isTabVideoPlaying(activeTabState.tabId)) {
        await sendKeepAlivePing(false);
      }
      return;
    }
    const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
    await handleActiveTabChange(tab, opts);
  } catch {
    await sendKeepAlivePing(false);
  }
}

function scheduleImmediateTabSync(opts = {}) {
  if (tabSyncTimer) clearTimeout(tabSyncTimer);
  tabSyncTimer = setTimeout(() => {
    tabSyncTimer = null;
    void syncCurrentActiveTab(opts);
  }, TAB_SWITCH_DEBOUNCE_MS);
}

async function ensureAlarm() {
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  }
}

// Always-on lifecycle hooks
try {
  chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SEC);
} catch {
  // Ignore if unsupported
}

chrome.runtime.onInstalled.addListener(() => {
  void detectBrowserIdentity();
  void ensureAlarm();
  void syncCurrentActiveTab({ forceFlush: true });
});

chrome.runtime.onStartup.addListener(() => {
  void detectBrowserIdentity();
  void ensureAlarm();
  void syncCurrentActiveTab({ forceFlush: true });
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  const winSnap = await getWindowSnapshot(activeTabState?.windowId);

  if (!activeTabState) {
    if (winSnap.focused) {
      await syncCurrentActiveTab();
    } else {
      await sendKeepAlivePing(false);
    }
    return;
  }

  const now = Date.now();
  if (now - activeTabState.lastFlushMs < FLUSH_MIN_INTERVAL_MS) return;

  // CRITICAL: Never let an unfocused background browser alarm hijack focus!
  if ((winSnap.focused && (currentIdleState === 'active' || shouldStayActiveWhileIdle(activeTabState))) || isTabVideoPlaying(activeTabState.tabId)) {
    await flushBrowserState(activeTabState, undefined, true);
  } else if (winSnap.focused) {
    await flushBrowserState(activeTabState, 'away', false);
  } else {
    await sendKeepAlivePing(false);
  }
});

chrome.tabs.onActivated.addListener(() => {
  scheduleImmediateTabSync({ forceFlush: true });
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (!tab.active) {
    // Background tab started/stopped playing audio -> refresh backgroundMedia strip immediately!
    if (changeInfo.audible !== undefined) {
      if (activeTabState) {
        void flushBrowserState(activeTabState, undefined, true);
      } else {
        void (async () => {
          const bg = await collectBackgroundMedia(-1);
          await postJson('ext-browser-heartbeat', {
            eventType: 'keep_alive',
            windowFocused: false,
            backgroundMedia: bg,
          });
        })();
      }
    }
    return;
  }
  if (changeInfo.url || changeInfo.title || changeInfo.audible !== undefined) {
    scheduleImmediateTabSync({ forceFlush: true });
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // Immediately tell server THIS browser lost focus so the newly focused browser/IDE wins immediately!
    if (activeTabState) {
      void flushBrowserState(activeTabState, 'away', true);
    } else {
      void sendKeepAlivePing(false);
    }
  } else {
    scheduleImmediateTabSync({ forceFlush: true });
  }
});

chrome.idle.onStateChanged.addListener(async (nextState) => {
  currentIdleState = nextState;
  void chrome.storage.local.set({ idleState: nextState });
  const winSnap = await getWindowSnapshot(activeTabState?.windowId);

  if (nextState === 'locked') {
    if (activeTabState) {
      await flushBrowserState(activeTabState, 'away', true);
    } else {
      await sendKeepAlivePing(false);
    }
    return;
  }

  // Clean up unused helper warnings / keep strict idle threshold check
  if (nextState !== 'active') {
    if (activeTabState && shouldStayActiveWhileIdle(activeTabState)) {
      await flushBrowserState(activeTabState, 'watching', true);
    } else if (activeTabState && winSnap.focused) {
      await flushBrowserState(activeTabState, 'away', false);
    } else {
      await sendKeepAlivePing(false);
    }
  } else if (winSnap.focused) {
    if (activeTabState) {
      activeTabState.lastTickMs = Date.now();
      await flushBrowserState(activeTabState, 'active', false);
    } else {
      scheduleImmediateTabSync({ forceFlush: true });
    }
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const prevYt = tabYtVideoMap.get(tabId);
  if (prevYt) {
    tabYtVideoMap.delete(tabId);
    void postJson('ext-heartbeat', {
      liveStatus: 'offline',
      windowFocused: false,
      tabId,
      videoId: prevYt.videoId,
      title: prevYt.title,
      url: prevYt.url,
      isShort: prevYt.isShort,
      secondsDelta: 0,
      ifVideoIdMatches: true,
    });
  }
  tabContextMetaMap.delete(tabId);
  tabIitmVideoMap.delete(tabId);
  tabMediaStateMap.delete(tabId);
  if (activeTabState && activeTabState.tabId === tabId) {
    const closing = activeTabState;
    activeTabState = null;
    void flushBrowserState(closing, 'offline', true);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'EXT_HEARTBEAT' && message.payload) {
    void sendYouTubeHeartbeat(message.payload, sender.tab);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'BROWSER_CONTEXT_META' && sender.tab?.id !== undefined) {
    tabContextMetaMap.set(sender.tab.id, message.contextMeta || {});
    // CRITICAL: Ignore background tab metadata pushes — NEVER overwrite focused browser!
    if (sender.tab.active) {
      void (async () => {
        const winSnap = await getWindowSnapshot(sender.tab.windowId);
        if (!winSnap.focused) return;
        if (activeTabState && activeTabState.tabId === sender.tab.id) {
          if (message.title) activeTabState.title = message.title;
          await flushBrowserState(activeTabState, 'active', true);
        } else {
          await handleActiveTabChange(sender.tab, { forceFlush: true });
        }
      })();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'IITM_IFRAME_VIDEO_STATE' && sender.tab?.id !== undefined && message.payload) {
    const prevIitm = tabIitmVideoMap.get(sender.tab.id);
    const wasPlaying = Boolean(prevIitm?.isPlaying);
    const isPlaying = Boolean(message.payload.isPlaying);
    tabIitmVideoMap.set(sender.tab.id, message.payload);
    // CRITICAL: Guard IITM iframe heartbeats strictly against unfocused/background windows!
    if (sender.tab.active) {
      void (async () => {
        const winSnap = await getWindowSnapshot(sender.tab.windowId);
        if (!winSnap.focused && !isPlaying) {
          // Paused IITM video in background Chrome window -> NEVER hijack Brave!
          return;
        }
        if (activeTabState && activeTabState.tabId === sender.tab.id) {
          if (wasPlaying && !isPlaying) {
            await flushPreviousSecondsOnly(activeTabState, true);
          }
          await flushBrowserState(activeTabState, isPlaying ? 'watching' : 'paused', isPlaying);
        }
      })();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'BROWSER_MEDIA_STATE' && sender.tab?.id !== undefined && message.payload) {
    const prevPage = tabMediaStateMap.get(sender.tab.id);
    const wasPlaying = Boolean(prevPage?.isPlaying);
    const nextPayload = message.payload;
    tabMediaStateMap.set(sender.tab.id, nextPayload);
    if (sender.tab.active && activeTabState && activeTabState.tabId === sender.tab.id) {
      const hasVid = Boolean(nextPayload.hasVideoElement || tabIitmVideoMap.get(sender.tab.id));
      const isPlaying = Boolean(nextPayload.isPlaying || tabIitmVideoMap.get(sender.tab.id)?.isPlaying);
      void (async () => {
        const winSnap = await getWindowSnapshot(sender.tab.windowId);
        if (hasVid) {
          if (!winSnap.focused && !isPlaying) return;
          if (wasPlaying && !isPlaying) {
            await flushPreviousSecondsOnly(activeTabState, true);
            await flushBrowserState(activeTabState, 'paused', false);
          } else if (!wasPlaying && isPlaying) {
            activeTabState.lastTickMs = Date.now();
            await flushBrowserState(activeTabState, 'watching', false);
          }
        } else if (winSnap.focused && typeof nextPayload.userIdleSec === 'number' && nextPayload.userIdleSec >= IDLE_THRESHOLD_SEC) {
          // Pure reading/coding/AI tab hit 120s idle -> stop study time immediately!
          await flushBrowserState(activeTabState, 'away', false);
        }
      })();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'VERIFY_AND_SAVE') {
    (async () => {
      const apiBaseUrl = normalizeBaseUrl(message.apiBaseUrl);
      const extToken = String(message.extToken || '').trim();
      if (!extToken.startsWith('mlh_ext_')) {
        sendResponse({ ok: false, error: 'Token must start with mlh_ext_' });
        return;
      }

      try {
        const identity = await detectBrowserIdentity();
        const res = await fetch(`${apiBaseUrl}/api/monitor?action=ext-verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Extension-Token': extToken,
          },
          body: JSON.stringify({
            clientId: identity.clientId,
            browserName: identity.browserName,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          sendResponse({
            ok: false,
            error: json?.error?.message || `Verification failed (HTTP ${res.status})`,
          });
          return;
        }

        await chrome.storage.local.set({
          apiBaseUrl,
          extToken,
          connectedHandle: json.handle || '',
          connectedName: json.displayName || '',
          lastError: '',
          lastSyncedAt: new Date().toISOString(),
        });
        await ensureAlarm();
        void syncCurrentActiveTab({ forceFlush: true });
        sendResponse({ ok: true, handle: json.handle, displayName: json.displayName });
      } catch {
        sendResponse({ ok: false, error: 'Unable to reach Study Monitor API.' });
      }
    })();
    return true;
  }

  if (message.type === 'DISCONNECT') {
    (async () => {
      tabYtVideoMap.clear();
      tabContextMetaMap.clear();
      tabIitmVideoMap.clear();
      tabMediaStateMap.clear();
      activeTabState = null;
      await chrome.storage.local.remove([
        'extToken',
        'connectedHandle',
        'connectedName',
        'lastSyncedAt',
        'lastTitle',
        'lastDomain',
        'lastBucket',
        'lastBucketLabel',
        'lastClassification',
        'lastCategoryName',
        'lastStatus',
        'lastError',
      ]);
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});

void detectBrowserIdentity();
void ensureAlarm();
void syncCurrentActiveTab();
