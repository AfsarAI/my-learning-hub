'use strict';

const DEFAULT_API_BASE = 'https://my-learning-hub-steel.vercel.app';
const IDLE_THRESHOLD_SEC = 120; // 2 minutes with no activity & no playing video -> idle
const ALARM_NAME = 'mlh_browser_tick';
const FLUSH_MIN_INTERVAL_MS = 18_000;

const EXCLUDED_HOSTS = [
  'my-learning-hub-steel.vercel.app',
  'accounts.google.com',
  'myaccount.google.com',
  'mail.google.com',
  'passwords.google.com',
  'pay.google.com',
  'payments.google.com',
  'web.whatsapp.com',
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

// Runtime tracking state (persisted lightly in chrome.storage.session when available)
const tabYtVideoMap = new Map();
const tabContextMetaMap = new Map();
const tabIitmVideoMap = new Map();

let activeTabState = null; // { tabId, url, domain, title, sessionStartedAt, lastTickMs, lastFlushMs }
let currentIdleState = 'active';
let windowFocused = true;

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
  try {
    const res = await fetch(`${cfg.apiBaseUrl}/api/monitor?action=${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Extension-Token': cfg.extToken,
      },
      body: JSON.stringify(payload),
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

async function sendYouTubeHeartbeat(payload, tabId) {
  if (tabId !== undefined && tabId >= 0) {
    if (payload.liveStatus === 'offline') {
      tabYtVideoMap.delete(tabId);
    } else if (payload.videoId) {
      tabYtVideoMap.set(tabId, {
        videoId: payload.videoId,
        title: payload.title || 'YouTube Video',
        url: payload.url || null,
        isShort: Boolean(payload.isShort),
      });
    }
  }

  const res = await postJson('ext-heartbeat', payload);
  if (res.ok) {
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

function getIitmVideoMeta(tabId) {
  return tabIitmVideoMap.get(tabId) || null;
}

function isTabVideoPlaying(tabId) {
  const iitm = tabIitmVideoMap.get(tabId);
  return Boolean(iitm && iitm.isPlaying);
}

async function flushBrowserState(state, statusOverride, includeDelta = true) {
  if (!state) return;
  const now = Date.now();
  const iitmVid = getIitmVideoMeta(state.tabId);
  const canCountTime =
    includeDelta &&
    ((windowFocused && currentIdleState === 'active') || isTabVideoPlaying(state.tabId));
  const secondsDelta =
    canCountTime && state.lastTickMs
      ? Math.max(0, Math.min(45, Math.round((now - state.lastTickMs) / 1000)))
      : 0;
  state.lastTickMs = now;
  state.lastFlushMs = now;

  const extraMeta = {
    ...(tabContextMetaMap.get(state.tabId) || {}),
    ...(iitmVid || {}),
  };
  const liveStatus = statusOverride || (iitmVid ? (iitmVid.isPlaying ? 'watching' : 'paused') : 'active');

  const res = await postJson('ext-browser-heartbeat', {
    liveStatus,
    url: state.url,
    domain: state.domain,
    title: state.title,
    secondsDelta,
    studyDate: getLocalDateKey(),
    tzOffset: new Date().getTimezoneOffset(),
    sessionStartedAt: state.sessionStartedAt,
    contextMeta: extraMeta,
    ...(statusOverride === 'offline' || statusOverride === 'idle' ? { ifPageKeyMatches: true } : {}),
  });

  if (res.ok && !res.json.excluded && !res.json.skipped) {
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
  }
}

async function handleActiveTabChange(tab) {
  if (!tab || isPrivacyBlocked(tab) || isYouTubeVideoUrl(tab.url || '')) {
    if (activeTabState) {
      await flushBrowserState(activeTabState, 'offline', true);
      activeTabState = null;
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
    if (tab.title && tab.title !== activeTabState.title) {
      activeTabState.title = tab.title;
    }
    return;
  }

  if (activeTabState) {
    await flushBrowserState(activeTabState, 'offline', true);
  }

  activeTabState = {
    tabId: tab.id,
    url: tab.url,
    domain,
    title: tab.title || domain,
    sessionStartedAt: new Date().toISOString(),
    lastTickMs: Date.now(),
    lastFlushMs: 0,
  };

  if ((windowFocused && currentIdleState === 'active') || isTabVideoPlaying(tab.id)) {
    await flushBrowserState(activeTabState, undefined, false);
  }
}

async function syncCurrentActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await handleActiveTabChange(tab);
  } catch {
    // Ignore when no browser window is focused
  }
}

async function ensureAlarm() {
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  }
}

// Always-on lifecycle hooks: activates as soon as Brave/Chrome opens!
try {
  chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SEC);
} catch {
  // Ignore if unsupported
}

chrome.runtime.onInstalled.addListener(() => {
  void ensureAlarm();
  void syncCurrentActiveTab();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureAlarm();
  void syncCurrentActiveTab();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  if (!activeTabState) {
    void syncCurrentActiveTab();
    return;
  }
  const now = Date.now();
  if (now - activeTabState.lastFlushMs < FLUSH_MIN_INTERVAL_MS) return;
  if ((windowFocused && currentIdleState === 'active') || isTabVideoPlaying(activeTabState.tabId)) {
    void flushBrowserState(activeTabState, undefined, true);
  }
});

chrome.tabs.onActivated.addListener(() => {
  void syncCurrentActiveTab();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (!tab.active) return;
  if (changeInfo.url || changeInfo.status === 'complete' || changeInfo.title) {
    void handleActiveTabChange(tab);
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  windowFocused = windowId !== chrome.windows.WINDOW_ID_NONE;
  if (!windowFocused) {
    if (activeTabState && !isTabVideoPlaying(activeTabState.tabId)) {
      void flushBrowserState(activeTabState, 'idle', true);
    }
  } else {
    void syncCurrentActiveTab();
  }
});

chrome.idle.onStateChanged.addListener((nextState) => {
  currentIdleState = nextState;
  void chrome.storage.local.set({ idleState: nextState });
  if (nextState !== 'active') {
    if (activeTabState && !isTabVideoPlaying(activeTabState.tabId)) {
      void flushBrowserState(activeTabState, 'idle', true);
    }
  } else {
    if (activeTabState) {
      activeTabState.lastTickMs = Date.now();
      void flushBrowserState(activeTabState, 'active', false);
    } else {
      void syncCurrentActiveTab();
    }
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const prevYt = tabYtVideoMap.get(tabId);
  if (prevYt) {
    tabYtVideoMap.delete(tabId);
    void sendYouTubeHeartbeat({
      liveStatus: 'offline',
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
  if (activeTabState && activeTabState.tabId === tabId) {
    const closing = activeTabState;
    activeTabState = null;
    void flushBrowserState(closing, 'offline', true);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'EXT_HEARTBEAT' && message.payload) {
    void sendYouTubeHeartbeat(message.payload, sender.tab?.id);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'BROWSER_CONTEXT_META' && sender.tab?.id !== undefined) {
    tabContextMetaMap.set(sender.tab.id, message.contextMeta || {});
    if (activeTabState && activeTabState.tabId === sender.tab.id) {
      if (message.title) activeTabState.title = message.title;
      void flushBrowserState(activeTabState, undefined, true);
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'IITM_IFRAME_VIDEO_STATE' && sender.tab?.id !== undefined && message.payload) {
    tabIitmVideoMap.set(sender.tab.id, message.payload);
    if (activeTabState && activeTabState.tabId === sender.tab.id) {
      void flushBrowserState(activeTabState, message.payload.isPlaying ? 'watching' : 'paused', true);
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
        const res = await fetch(`${apiBaseUrl}/api/monitor?action=ext-verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Extension-Token': extToken,
          },
          body: '{}',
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
        void syncCurrentActiveTab();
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

void ensureAlarm();
