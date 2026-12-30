'use strict';

const DEFAULT_API_BASE = 'https://my-learning-hub-steel.vercel.app';

// Tracks the latest active YouTube video per browser tab so closing a tab flushes 'offline' cleanly
const tabVideoMap = new Map();

function normalizeBaseUrl(raw) {
  const cleaned = String(raw || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(cleaned) ? cleaned : DEFAULT_API_BASE;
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

async function sendHeartbeat(payload, tabId) {
  const cfg = await getConfig();
  if (!cfg.extToken) return;

  if (tabId !== undefined && tabId >= 0) {
    if (payload.liveStatus === 'offline') {
      tabVideoMap.delete(tabId);
    } else if (payload.videoId) {
      tabVideoMap.set(tabId, {
        videoId: payload.videoId,
        title: payload.title || 'YouTube Video',
        url: payload.url || null,
        isShort: Boolean(payload.isShort),
      });
    }
  }

  try {
    const res = await fetch(`${cfg.apiBaseUrl}/api/monitor?action=ext-heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Extension-Token': cfg.extToken,
      },
      body: JSON.stringify(payload),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.error?.message || `Sync failed (HTTP ${res.status})`;
      await chrome.storage.local.set({ lastError: msg });
      return;
    }

    await chrome.storage.local.set({
      lastSyncedAt: new Date().toISOString(),
      lastTitle: payload.title || 'YouTube Video',
      lastClassification: json.classification || (payload.isShort ? 'shorts' : 'entertainment'),
      lastCategoryName: json.youtubeCategoryName || null,
      lastStatus: payload.liveStatus || 'watching',
      lastError: '',
    });
  } catch {
    await chrome.storage.local.set({
      lastError: 'Network error reaching Study Monitor server.',
    });
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'EXT_HEARTBEAT' && message.payload) {
    void sendHeartbeat(message.payload, sender.tab?.id);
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
        sendResponse({ ok: true, handle: json.handle, displayName: json.displayName });
      } catch {
        sendResponse({ ok: false, error: 'Unable to reach Study Monitor API.' });
      }
    })();
    return true;
  }

  if (message.type === 'DISCONNECT') {
    (async () => {
      tabVideoMap.clear();
      await chrome.storage.local.remove([
        'extToken',
        'connectedHandle',
        'connectedName',
        'lastSyncedAt',
        'lastTitle',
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

chrome.tabs.onRemoved.addListener((tabId) => {
  const prev = tabVideoMap.get(tabId);
  if (!prev) return;
  tabVideoMap.delete(tabId);
  void sendHeartbeat({
    liveStatus: 'offline',
    videoId: prev.videoId,
    title: prev.title,
    url: prev.url,
    isShort: prev.isShort,
    secondsDelta: 0,
    ifVideoIdMatches: true,
  });
});
