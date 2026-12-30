import type {
  ActiveSessionEntry,
  ActiveSessionsMap,
  CurrentlyWatchingPayload,
  LiveStatus,
  MobileLiveState,
  MonitoredProfileRow,
  OsVisibleWindow,
  WindowBounds,
} from './types.js';

export const DEVICE_ONLINE_STALE_MS = 120 * 1000; // Offline only when all sources silent > 120s
export const LIVE_ACTIVITY_STALE_MS = 95 * 1000; // Active/watching/paused session TTL
export const DESKTOP_LAYOUT_STALE_MS = 15 * 1000; // Trust OS visibleWindows strictly for 15s
export const MAX_VISIBLE_SESSIONS = 3;

function parseMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function normalizeBrowserKey(raw: string | null | undefined): string | null {
  const s = (raw ?? '').toLowerCase().trim();
  if (!s) return null;
  if (s.includes('brave')) return 'brave';
  if (s.includes('edg') || s.includes('microsoft-edge')) return 'edge';
  if (s.includes('chromium')) return 'chromium';
  if (s.includes('chrome')) return 'chrome';
  if (s.includes('librewolf')) return 'librewolf';
  if (s.includes('firefox')) return 'firefox';
  if (s.includes('vivaldi')) return 'vivaldi';
  if (s.includes('opera')) return 'opera';
  if (s.includes('thorium')) return 'thorium';
  if (/\bzen\b/.test(s)) return 'zen';
  return null;
}

export function sanitizeWindowBounds(raw: unknown): WindowBounds | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const left = Number(b.left);
  const top = Number(b.top);
  const width = Number(b.width);
  const height = Number(b.height);
  if (
    !Number.isFinite(left) ||
    !Number.isFinite(top) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  const st = b.state;
  const state: WindowBounds['state'] =
    st === 'maximized' || st === 'fullscreen' || st === 'minimized' || st === 'normal'
      ? st
      : 'normal';
  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(width),
    height: Math.round(height),
    state,
  };
}

export function sanitizeOsVisibleWindows(raw: unknown): OsVisibleWindow[] | null {
  if (!Array.isArray(raw)) return null;
  const out: OsVisibleWindow[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const w = item as Record<string, unknown>;
    const wmClass = typeof w.wmClass === 'string'
      ? w.wmClass.trim().slice(0, 80)
      : typeof w.wm_class === 'string'
        ? w.wm_class.trim().slice(0, 80)
        : '';
    if (!wmClass) continue;
    const rRaw = (w.rect && typeof w.rect === 'object' ? w.rect : {}) as Record<string, unknown>;
    const x = Number(rRaw.x ?? 0);
    const y = Number(rRaw.y ?? 0);
    const width = Number(rRaw.width ?? 0);
    const height = Number(rRaw.height ?? 0);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) continue;
    const browserKey =
      typeof w.browserKey === 'string' && w.browserKey.trim()
        ? normalizeBrowserKey(w.browserKey)
        : normalizeBrowserKey(wmClass);
    out.push({
      wmClass,
      title: typeof w.title === 'string' ? w.title.trim().slice(0, 120) : null,
      rect: {
        x: Math.round(Number.isFinite(x) ? x : 0),
        y: Math.round(Number.isFinite(y) ? y : 0),
        width: Math.round(width),
        height: Math.round(height),
      },
      maximized: Boolean(w.maximized),
      fullscreen: Boolean(w.fullscreen),
      focused: Boolean(w.focused),
      browserKey,
    });
  }
  return out;
}

export function computeBoundsOverlapRatio(
  a: Pick<WindowBounds, 'left' | 'top' | 'width' | 'height'>,
  b: Pick<WindowBounds, 'left' | 'top' | 'width' | 'height'>
): number {
  const xOverlap = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  const inter = xOverlap * yOverlap;
  if (inter <= 0) return 0;
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  if (minArea <= 0) return 0;
  return inter / minArea;
}

export function pruneStaleSessions(
  raw: ActiveSessionsMap | null | undefined,
  nowMs = Date.now()
): ActiveSessionsMap {
  if (!raw || typeof raw !== 'object') return {};
  const next: ActiveSessionsMap = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue;
    const updMs = parseMs(entry.updatedAt);
    // Keep desktop layout & recent sessions up to DEVICE_ONLINE_STALE_MS
    if (updMs > 0 && nowMs - updMs <= DEVICE_ONLINE_STALE_MS) {
      next[key] = entry;
    }
  }
  return next;
}

export function upsertActiveSession(
  currentMap: ActiveSessionsMap | null | undefined,
  incoming: ActiveSessionEntry,
  nowMs = Date.now()
): { map: ActiveSessionsMap; accepted: boolean } {
  const map = pruneStaleSessions(currentMap, nowMs);
  const existing = map[incoming.sessionKey];
  if (
    existing &&
    typeof incoming.seq === 'number' &&
    incoming.seq > 0 &&
    typeof existing.seq === 'number' &&
    existing.seq > 0 &&
    incoming.seq < existing.seq
  ) {
    // Reject strictly out-of-order stale event from the exact same sender
    return { map, accepted: false };
  }
  map[incoming.sessionKey] = incoming;
  return { map, accepted: true };
}

export interface ResolvedSessionsResult {
  primarySession: ActiveSessionEntry | null;
  visibleSessions: CurrentlyWatchingPayload[];
  backgroundMedia: CurrentlyWatchingPayload[];
  effectiveStatus: LiveStatus;
}

function isDisplayableSession(entry: ActiveSessionEntry | undefined, nowMs: number): boolean {
  if (!entry || !entry.payload) return false;
  if (entry.status !== 'watching' && entry.status !== 'active' && entry.status !== 'paused') {
    return false;
  }
  const updMs = parseMs(entry.updatedAt);
  return updMs > 0 && nowMs - updMs <= LIVE_ACTIVITY_STALE_MS;
}

function decoratePayload(
  entry: ActiveSessionEntry,
  opts: { isFocused: boolean; isSideBySide: boolean }
): CurrentlyWatchingPayload {
  const p = entry.payload!;
  return {
    ...p,
    clientId: entry.clientId,
    browserName: entry.browserName ?? p.browserName ?? null,
    browserKey: entry.browserKey ?? p.browserKey ?? null,
    isFocused: opts.isFocused,
    isSideBySide: opts.isSideBySide,
    isBackgroundMedia: Boolean(entry.isBackgroundMedia),
    sessionStatus: entry.status === 'active' ? 'watching' : entry.status,
  };
}

function sortByFocusRecency(a: ActiveSessionEntry, b: ActiveSessionEntry): number {
  const fa = a.windowFocused ? 1 : 0;
  const fb = b.windowFocused ? 1 : 0;
  if (fa !== fb) return fb - fa;
  const lfa = parseMs(a.lastFocusedAt);
  const lfb = parseMs(b.lastFocusedAt);
  if (lfa !== lfb) return lfb - lfa;
  return parseMs(b.updatedAt) - parseMs(a.updatedAt);
}

/**
 * Deterministic Multi-Client Focus & Split-Screen Session Arbitrator.
 *
 * Priority 1 (OS-Level Visibility): When Desktop Agent sends fresh `visibleWindows` (<15s),
 *   strictly hide occluded browsers/apps even if their alarms/iframes pinged recently!
 * Priority 2 (Browser-Only Fallback): When Desktop Agent isn't running, prefer focused
 *   sessions strictly over unfocused ones; only show a second window side-by-side when
 *   bounds are genuinely non-overlapping (<20% overlap) and neither is maximized/fullscreen.
 */
export function resolveVisibleSessions(
  rawSessions: ActiveSessionsMap | null | undefined,
  nowMs = Date.now()
): ResolvedSessionsResult {
  const sessions = pruneStaleSessions(rawSessions, nowMs);
  const entries = Object.values(sessions);
  const displayable = entries.filter((e) => isDisplayableSession(e, nowMs));

  const backgroundMedia: CurrentlyWatchingPayload[] = [];
  if (displayable.length === 0) {
    return {
      primarySession: null,
      visibleSessions: [],
      backgroundMedia: [],
      effectiveStatus: 'offline',
    };
  }

  const desktopEntry = sessions.desktop;
  const hasFreshOsLayout = Boolean(
    desktopEntry &&
      Array.isArray(desktopEntry.visibleWindows) &&
      desktopEntry.visibleWindows.length > 0 &&
      nowMs - parseMs(desktopEntry.updatedAt) <= DESKTOP_LAYOUT_STALE_MS
  );

  let chosen: ActiveSessionEntry[] = [];

  if (hasFreshOsLayout && desktopEntry && desktopEntry.visibleWindows) {
    const visWins = desktopEntry.visibleWindows;
    const osBrowserKeys = new Set(
      visWins
        .map((w) => w.browserKey || normalizeBrowserKey(w.wmClass))
        .filter((k): k is string => Boolean(k))
    );
    const focusedWin = visWins.find((w) => w.focused) ?? null;
    const focusedBrowserKey =
      desktopEntry.focusedBrowserKey ||
      (focusedWin ? focusedWin.browserKey || normalizeBrowserKey(focusedWin.wmClass) : null);
    const isDesktopNativeFocused = Boolean(focusedWin && !focusedBrowserKey);

    const osVisibleCandidates: ActiveSessionEntry[] = [];

    // 1. Keep browser extension sessions STRICTLY when their browser is in OS visibleWindows
    //    (Background media slots like ext:<clientId>:bg:<tabId> ALWAYS go to backgroundMedia!)
    for (const e of displayable) {
      if (e.isBackgroundMedia && e.payload?.isPlaying !== false) {
        backgroundMedia.push(decoratePayload(e, { isFocused: false, isSideBySide: false }));
        continue;
      }
      if (e.source === 'browser' || e.source === 'youtube_com') {
        const bKey = e.browserKey ?? normalizeBrowserKey(e.browserName);
        if (bKey && osBrowserKeys.has(bKey)) {
          osVisibleCandidates.push(e);
        } else if (e.payload?.isPlaying && e.status === 'watching' && (e.source === 'youtube_com' || Boolean(e.payload.videoId))) {
          backgroundMedia.push(decoratePayload(e, { isFocused: false, isSideBySide: false }));
        }
      } else if (e.source === 'learning_hub') {
        if (osBrowserKeys.size > 0) {
          osVisibleCandidates.push(e);
        } else if (e.isBackgroundMedia && e.payload?.isPlaying) {
          backgroundMedia.push(decoratePayload(e, { isFocused: false, isSideBySide: false }));
        }
      } else if (e.source === 'desktop') {
        // Keep desktop native app if focused OR still visibly tiled alongside a browser
        const nativeAppStillVisible = visWins.some(
          (w) =>
            !w.browserKey &&
            !normalizeBrowserKey(w.wmClass) &&
            (e.payload?.contextMeta?.appClass
              ? w.wmClass.toLowerCase() === e.payload.contextMeta.appClass.toLowerCase()
              : true)
        );
        if (isDesktopNativeFocused || nativeAppStillVisible) {
          osVisibleCandidates.push(e);
        }
      }
    }

    // Deduplicate same browserKey keeping the most focused/recent session per browser
    const byBrowserKey = new Map<string, ActiveSessionEntry>();
    const nonBrowserVis: ActiveSessionEntry[] = [];
    for (const c of osVisibleCandidates) {
      if (c.source === 'browser' || c.source === 'youtube_com') {
        const k = c.browserKey || c.clientId;
        const prev = byBrowserKey.get(k);
        if (!prev || sortByFocusRecency(c, prev) < 0) {
          byBrowserKey.set(k, c);
        }
      } else {
        nonBrowserVis.push(c);
      }
    }
    const deduped = [...byBrowserKey.values(), ...nonBrowserVis];

    // Put OS-focused window strictly first
    deduped.sort((a, b) => {
      const aMatchOsFocus = isDesktopNativeFocused
        ? a.source === 'desktop'
        : Boolean(
            focusedBrowserKey &&
              (a.browserKey === focusedBrowserKey ||
                (a.source === 'learning_hub' && a.windowFocused))
          );
      const bMatchOsFocus = isDesktopNativeFocused
        ? b.source === 'desktop'
        : Boolean(
            focusedBrowserKey &&
              (b.browserKey === focusedBrowserKey ||
                (b.source === 'learning_hub' && b.windowFocused))
          );
      if (aMatchOsFocus !== bMatchOsFocus) return aMatchOsFocus ? -1 : 1;
      return sortByFocusRecency(a, b);
    });

    chosen = deduped.slice(0, MAX_VISIBLE_SESSIONS);
  } else {
    // Priority 2: Browser-only fallback (no fresh desktop OS layout)
    // Never promote explicit background media slots (ext:<id>:bg:<tabId>) to hero cards!
    const foregroundCandidates = displayable.filter((e) => !e.isBackgroundMedia);
    const explicitBgCandidates = displayable.filter((e) => e.isBackgroundMedia && e.payload?.isPlaying !== false);
    for (const bg of explicitBgCandidates) {
      backgroundMedia.push(decoratePayload(bg, { isFocused: false, isSideBySide: false }));
    }
    const pool = foregroundCandidates.length > 0 ? foregroundCandidates : displayable;
    const sorted = [...pool].sort(sortByFocusRecency);
    const focused = sorted.filter((e) => e.windowFocused);
    const primary = focused[0] ?? sorted.find((e) => e.payload?.isPlaying && e.status === 'watching') ?? sorted[0];

    chosen = [primary];

    const primaryBounds = primary.windowBounds;
    const primaryIsFull =
      !primaryBounds ||
      primaryBounds.state === 'maximized' ||
      primaryBounds.state === 'fullscreen' ||
      primaryBounds.state === 'minimized';

    for (const cand of sorted) {
      if (cand.sessionKey === primary.sessionKey) continue;

      const candBounds = cand.windowBounds;
      const candIsNormal =
        Boolean(candBounds) &&
        candBounds!.state !== 'maximized' &&
        candBounds!.state !== 'fullscreen' &&
        candBounds!.state !== 'minimized';

      const genuinelySideBySide =
        !primaryIsFull &&
        candIsNormal &&
        primaryBounds &&
        candBounds &&
        computeBoundsOverlapRatio(primaryBounds, candBounds) < 0.2;

      if (genuinelySideBySide && chosen.length < MAX_VISIBLE_SESSIONS) {
        chosen.push(cand);
      } else if (cand.payload?.isPlaying && cand.status === 'watching' && (cand.isBackgroundMedia || cand.source === 'youtube_com' || Boolean(cand.payload.videoId))) {
        backgroundMedia.push(decoratePayload(cand, { isFocused: false, isSideBySide: false }));
      }
    }
  }

  const isSideBySide = chosen.length > 1;
  const visibleSessions = chosen.map((entry, idx) =>
    decoratePayload(entry, { isFocused: idx === 0, isSideBySide })
  );

  // Merge same-browser background media tabs (e.g., Brave Tab 1 playing YouTube song while Tab 2 on IITM!)
  // and deduplicate cleanly against visibleSessions and other background items.
  const seenBgKeys = new Set<string>();
  for (const vs of visibleSessions) {
    if (vs.videoId) seenBgKeys.add(`vid:${vs.videoId}`);
    if (vs.url) seenBgKeys.add(`url:${vs.url}`);
    if (vs.pageKey) seenBgKeys.add(`pk:${vs.pageKey}`);
  }
  const dedupedBg: CurrentlyWatchingPayload[] = [];
  const pushBg = (item: CurrentlyWatchingPayload) => {
    const vidKey = item.videoId ? `vid:${item.videoId}` : '';
    const urlKey = item.url ? `url:${item.url}` : '';
    const pkKey = item.pageKey ? `pk:${item.pageKey}` : '';
    if ((vidKey && seenBgKeys.has(vidKey)) || (urlKey && seenBgKeys.has(urlKey)) || (pkKey && seenBgKeys.has(pkKey))) {
      return;
    }
    if (vidKey) seenBgKeys.add(vidKey);
    if (urlKey) seenBgKeys.add(urlKey);
    if (pkKey) seenBgKeys.add(pkKey);
    dedupedBg.push({
      ...item,
      isFocused: false,
      isSideBySide: false,
      isBackgroundMedia: true,
    });
  };
  for (const item of backgroundMedia) pushBg(item);
  for (const e of entries) {
    if (Array.isArray(e.backgroundMedia) && nowMs - parseMs(e.updatedAt) <= LIVE_ACTIVITY_STALE_MS) {
      for (const bg of e.backgroundMedia) {
        if (bg && bg.isPlaying !== false) {
          pushBg({
            ...bg,
            browserName: bg.browserName ?? e.browserName ?? null,
            browserKey: bg.browserKey ?? e.browserKey ?? null,
            clientId: bg.clientId ?? e.clientId,
          });
        }
      }
    }
  }

  const primarySession = chosen[0] ?? null;
  const primaryStatus: LiveStatus = !primarySession
    ? 'offline'
    : primarySession.status === 'paused' || primarySession.payload?.isPlaying === false
      ? 'paused'
      : 'watching';

  return {
    primarySession,
    visibleSessions,
    backgroundMedia: dedupedBg.slice(0, 4),
    effectiveStatus: primaryStatus,
  };
}

export function computeEffectiveMobileState(
  profile: Pick<MonitoredProfileRow, 'mobile_state' | 'mobile_last_connected_at'>,
  nowMs = Date.now()
): MobileLiveState | null {
  const st = profile.mobile_state;
  const lastMs = Math.max(
    parseMs(st?.syncedAt),
    parseMs(profile.mobile_last_connected_at)
  );
  if (lastMs === 0) return null;
  if (nowMs - lastMs > DEVICE_ONLINE_STALE_MS) {
    return {
      status: 'offline',
      screenOn: false,
      appName: st?.appName ?? null,
      packageName: st?.packageName ?? null,
      batteryPercent: st?.batteryPercent ?? null,
      isCharging: st?.isCharging ?? null,
      syncedAt: st?.syncedAt ?? profile.mobile_last_connected_at ?? null,
    };
  }
  if (!st || !st.status) {
    return { status: 'idle', screenOn: true, syncedAt: profile.mobile_last_connected_at ?? null };
  }
  if (st.status === 'offline') {
    return { ...st, status: 'offline', screenOn: false };
  }
  if (!st.screenOn && st.status !== 'call' && st.status !== 'video_call' && st.status !== 'incoming_call') {
    return { ...st, status: 'screen_off', screenOn: false };
  }
  return st;
}

export function getLastDeviceSeenIso(
  profile: Pick<
    MonitoredProfileRow,
    'device_online_at' | 'last_active_at' | 'ext_last_connected_at' | 'desktop_last_connected_at' | 'mobile_last_connected_at'
  >
): string | null {
  const candidates = [
    profile.device_online_at,
    profile.last_active_at,
    profile.ext_last_connected_at,
    profile.desktop_last_connected_at,
    profile.mobile_last_connected_at,
  ].filter((v): v is string => Boolean(v));
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => parseMs(b) - parseMs(a));
  return candidates[0];
}

export function computeEffectiveLiveStatus(
  profile: Pick<
    MonitoredProfileRow,
    | 'live_status'
    | 'currently_watching'
    | 'active_sessions'
    | 'last_active_at'
    | 'device_online_at'
    | 'ext_last_connected_at'
    | 'desktop_last_connected_at'
  >,
  nowMs = Date.now()
): LiveStatus {
  const deviceMs = Math.max(
    parseMs(profile.device_online_at),
    parseMs(profile.ext_last_connected_at),
    parseMs(profile.desktop_last_connected_at)
  );
  const activeMs = parseMs(profile.last_active_at);
  const latestAnyMs = Math.max(deviceMs, activeMs);

  if (latestAnyMs === 0 || nowMs - latestAnyMs > DEVICE_ONLINE_STALE_MS) {
    return 'offline';
  }

  // Prefer active_sessions arbitration when present
  const resolved = resolveVisibleSessions(profile.active_sessions, nowMs);
  if (resolved.primarySession) {
    // Only return 'away' if ALL sessions are non-focused and profile explicitly says 'away'
    if (
      !resolved.primarySession.windowFocused &&
      (profile.live_status === 'away' || profile.live_status === 'idle') &&
      resolved.primarySession.payload?.isPlaying !== true
    ) {
      return 'away';
    }
    return resolved.effectiveStatus;
  }

  const isDeviceFresh = deviceMs > 0 && nowMs - deviceMs <= DEVICE_ONLINE_STALE_MS;
  const isActivityFresh = activeMs > 0 && nowMs - activeMs <= LIVE_ACTIVITY_STALE_MS;

  if (profile.live_status === 'offline') {
    if (isDeviceFresh && deviceMs > activeMs + 5_000) return 'online';
    return 'offline';
  }

  if (profile.live_status === 'away' || profile.live_status === 'idle') {
    return 'away';
  }

  if (profile.live_status === 'online') {
    return 'online';
  }

  if (profile.live_status === 'paused') {
    return isActivityFresh ? 'paused' : isDeviceFresh ? 'away' : 'offline';
  }

  if (isActivityFresh) {
    if (profile.currently_watching?.isPlaying === false) return 'paused';
    return 'watching';
  }

  return isDeviceFresh ? 'away' : 'offline';
}
