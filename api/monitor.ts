import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applyExtensionCors,
  clearPinAttempts,
  delayMs,
  extractExtensionToken,
  getClientIp,
  hashExtensionToken,
  hashPin,
  hasSigningSecret,
  isEmailAllowlisted,
  isExtensionOrigin,
  isPinRateLimited,
  readViewerSessionCookie,
  recordFailedPinAttempt,
  setViewerSessionCookie,
  verifyGoogleBearer,
  verifyPin,
} from './_lib/monitor/auth.js';
import { classifyDesktopApp } from './_lib/monitor/desktopClassifier.js';
import { fetchGitHubStats, fetchLeetCodeStats } from './_lib/monitor/externalPlatforms.js';
import { classifyCallState, classifyMobileApp, isSensitiveMobilePackage } from './_lib/monitor/mobileClassifier.js';
import {
  cleanChannelName,
  cleanMediaTitle,
  computeMobileVideoLookupKey,
  getBrowserDisplayName,
  isBrowserPackage,
  isHomeLauncherPackage,
  isYouTubePackage,
  resolveMobileYouTubeVideo,
  sanitizeIncognitoPackages,
  sanitizeMobileBackgroundMedia,
  sanitizeMobileBrowserUrl,
  shouldScrubBrowserForIncognito,
} from './_lib/monitor/mobileVideoResolver.js';
import { computeSafeStudySecondsDelta } from './_lib/monitor/playIntegrity.js';
import {
  computeEffectiveLiveStatus,
  computeEffectiveMobileState,
  getLastDeviceSeenIso,
  normalizeBrowserKey,
  pruneStaleSessions,
  resolveVisibleSessions,
  sanitizeOsVisibleWindows,
  sanitizeWindowBounds,
  upsertActiveSession,
} from './_lib/monitor/presence.js';
import { broadcastPresenceUpdate, getPublicRealtimeConfig } from './_lib/monitor/realtime.js';
import {
  isMonitorConfigured,
  SupabaseRequestError,
  supabaseRest,
} from './_lib/monitor/supabase.js';
import { classifyBrowserSite } from './_lib/monitor/siteClassifier.js';
import type {
  ActiveSessionEntry,
  AuthorizedViewerRow,
  BrowserActivityContextMeta,
  BrowserActivityLogRow,
  BrowserSourceBucket,
  CurrentlyWatchingPayload,
  DailyActivityLogRow,
  ExternalPlatformSnapshotRow,
  LectureLogRow,
  LiveStatus,
  MobileLiveState,
  MonitoredProfileRow,
  QuizLogRow,
  SourceBreakdownSeconds,
  VerifiedGoogleUser,
  YouTubeActivityLogRow,
} from './_lib/monitor/types.js';
import { classifyYouTubeVideo } from './_lib/monitor/videoClassifier.js';
import {
  getClientTodayKey,
  isValidDateKey,
  isValidPin,
  normalizeEmail,
  normalizeHandle,
  normalizePlatformUsername,
  sanitizeHttpUrl,
  sanitizeText,
  shiftDateKey,
} from './_lib/monitor/validation.js';
import { hasDisallowedExplicitOrigin, sendJsonError } from './_lib/security.js';

const AUTO_SYNC_STALE_MS = 15 * 60 * 1000; // 15m auto-sync threshold on profile open
const VIEWER_SYNC_COOLDOWN_MS = 5 * 60 * 1000; // 5m viewer manual sync cooldown
const OWNER_SYNC_COOLDOWN_MS = 2 * 60 * 1000; // 2m owner manual sync cooldown

function readQuery(req: VercelRequest, name: string): string {
  const raw = req.query[name];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return '';
}

function parseJsonBody(req: VercelRequest): Record<string, unknown> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof req.body === 'object' && !Array.isArray(req.body)
    ? (req.body as Record<string, unknown>)
    : {};
}

function getEffectiveLiveStatus(profile: MonitoredProfileRow): LiveStatus {
  return computeEffectiveLiveStatus(profile);
}

function sanitizeSingleSessionPayload(
  cw: CurrentlyWatchingPayload,
  effectiveStatus: LiveStatus,
  fallbackIso: string,
  showTitles: boolean
): CurrentlyWatchingPayload {
  const positionSeconds =
    typeof cw.positionSeconds === 'number' && Number.isFinite(cw.positionSeconds) && cw.positionSeconds >= 0
      ? cw.positionSeconds
      : 0;
  const durationSeconds =
    typeof cw.durationSeconds === 'number' && Number.isFinite(cw.durationSeconds) && cw.durationSeconds > 0
      ? cw.durationSeconds
      : null;
  const playbackRate =
    typeof cw.playbackRate === 'number' && Number.isFinite(cw.playbackRate) && cw.playbackRate >= 0.25 && cw.playbackRate <= 4
      ? cw.playbackRate
      : 1;
  const itemStatus = cw.sessionStatus ?? effectiveStatus;
  const isPlaying = itemStatus === 'watching' && cw.isPlaying !== false;
  const sessionStartedAt = cw.sessionStartedAt || cw.startedAt || fallbackIso;
  const syncedAt = cw.syncedAt || fallbackIso;

  const source =
    cw.source === 'youtube_com'
      ? 'youtube_com'
      : cw.source === 'browser'
        ? 'browser'
        : cw.source === 'desktop'
          ? 'desktop'
          : cw.source === 'mobile'
            ? 'mobile'
            : 'learning_hub';
  const classification =
    cw.classification === 'shorts' ||
    cw.classification === 'entertainment' ||
    cw.classification === 'study' ||
    cw.classification === 'distraction' ||
    cw.classification === 'other'
      ? cw.classification
      : cw.isShort
        ? 'shorts'
        : 'study';
  const isShort = Boolean(cw.isShort || classification === 'shorts');
  const sourceBucket =
    cw.sourceBucket ??
    (source === 'learning_hub'
      ? 'hub'
      : source === 'youtube_com'
        ? isShort
          ? 'yt_shorts'
          : classification === 'study'
            ? 'yt_study'
            : 'yt_entertainment'
        : source === 'desktop'
          ? 'desktop_other'
          : source === 'mobile'
            ? 'mobile_other'
            : 'other');

  if (!showTitles) {
    const maskedTitle =
      source === 'youtube_com'
        ? isShort
          ? 'YouTube Short'
          : 'YouTube Video'
        : source === 'desktop'
          ? cw.contextMeta?.appName || 'Desktop App'
          : source === 'mobile'
            ? 'Mobile Study'
            : source === 'browser'
              ? cw.sourceBucket === 'gemini'
                ? 'Working on Gemini'
                : cw.sourceBucket === 'chatgpt'
                  ? 'Working on ChatGPT'
                  : cw.domain || 'Browser Activity'
              : 'Study Session in Progress';
    return {
      source,
      sourceBucket,
      classification,
      isShort,
      youtubeCategoryName: cw.youtubeCategoryName ?? null,
      classificationReason: cw.classificationReason ?? null,
      domain: cw.domain ?? null,
      pageKey: null,
      contextMeta: cw.contextMeta
        ? {
            activityType: cw.contextMeta.activityType,
            difficulty: cw.contextMeta.difficulty,
            section: cw.contextMeta.section,
            appName: cw.contextMeta.appName,
            positionSeconds: cw.contextMeta.positionSeconds,
            durationSeconds: cw.contextMeta.durationSeconds,
            isPlaying: cw.contextMeta.isPlaying,
            playbackRate: cw.contextMeta.playbackRate,
          }
        : null,
      url: null,
      videoId: '',
      title: maskedTitle,
      channelName: null,
      subjectName: cw.subjectName ?? null,
      playlistTitle: null,
      thumbnailUrl: null,
      positionSeconds,
      durationSeconds,
      isPlaying,
      playbackRate,
      sessionStartedAt,
      startedAt: sessionStartedAt,
      syncedAt,
      clientId: cw.clientId ?? null,
      browserName: cw.browserName ?? null,
      browserKey: cw.browserKey ?? null,
      isFocused: cw.isFocused,
      isSideBySide: cw.isSideBySide,
      isBackgroundMedia: cw.isBackgroundMedia,
      sessionStatus: itemStatus,
    };
  }

  return {
    source,
    sourceBucket,
    classification,
    isShort,
    youtubeCategoryName: cw.youtubeCategoryName ?? null,
    classificationReason: cw.classificationReason ?? null,
    domain: cw.domain ?? null,
    pageKey: cw.pageKey ?? null,
    contextMeta: cw.contextMeta ?? null,
    url: cw.url ?? null,
    videoId: cw.videoId,
    title: cw.title,
    channelName: cw.channelName ?? null,
    subjectName: cw.subjectName ?? null,
    playlistTitle: cw.playlistTitle ?? null,
    thumbnailUrl:
      cw.thumbnailUrl ||
      (cw.videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(cw.videoId)}/hqdefault.jpg` : null),
    positionSeconds,
    durationSeconds,
    isPlaying,
    playbackRate,
    sessionStartedAt,
    startedAt: sessionStartedAt,
    syncedAt,
    clientId: cw.clientId ?? null,
    browserName: cw.browserName ?? null,
    browserKey: cw.browserKey ?? null,
    isFocused: cw.isFocused,
    isSideBySide: cw.isSideBySide,
    isBackgroundMedia: cw.isBackgroundMedia,
    sessionStatus: itemStatus,
  };
}

function buildResolvedLiveView(
  profile: MonitoredProfileRow,
  showTitles: boolean
): {
  effectiveStatus: LiveStatus;
  currentlyWatching: CurrentlyWatchingPayload | null;
  visibleSessions: CurrentlyWatchingPayload[];
  backgroundMedia: CurrentlyWatchingPayload[];
} {
  const effectiveStatus = getEffectiveLiveStatus(profile);
  const fallbackIso = profile.last_active_at || new Date().toISOString();
  const resolved = resolveVisibleSessions(profile.active_sessions);

  if (resolved.visibleSessions.length > 0) {
    const visibleSessions = resolved.visibleSessions.map((s) =>
      sanitizeSingleSessionPayload(s, effectiveStatus, fallbackIso, showTitles)
    );
    const backgroundMedia = resolved.backgroundMedia.map((s) =>
      sanitizeSingleSessionPayload(s, s.sessionStatus ?? 'watching', fallbackIso, showTitles)
    );
    return {
      effectiveStatus,
      currentlyWatching: visibleSessions[0] ?? null,
      visibleSessions,
      backgroundMedia,
    };
  }

  // Backward-compatible single currently_watching fallback (when active_sessions empty)
  const legacy =
    (effectiveStatus === 'watching' || effectiveStatus === 'paused') && profile.currently_watching
      ? sanitizeSingleSessionPayload(profile.currently_watching, effectiveStatus, fallbackIso, showTitles)
      : null;
  return {
    effectiveStatus,
    currentlyWatching: legacy,
    visibleSessions: legacy ? [legacy] : [],
    backgroundMedia: [],
  };
}

function buildSafeCurrentlyWatching(
  profile: MonitoredProfileRow,
  effectiveStatus: LiveStatus,
  showTitles: boolean
): CurrentlyWatchingPayload | null {
  const cw = profile.currently_watching;
  if ((effectiveStatus !== 'watching' && effectiveStatus !== 'paused') || !cw) {
    return null;
  }
  return sanitizeSingleSessionPayload(
    cw,
    effectiveStatus,
    profile.last_active_at || new Date().toISOString(),
    showTitles
  );
}

function secondsToDisplayMinutes(seconds: number, existingMinutes = 0): number {
  const fromSeconds = seconds >= 30 ? Math.max(1, Math.round(seconds / 60)) : 0;
  return Math.max(existingMinutes, fromSeconds);
}

function sanitizeIncomingBackgroundMedia(
  raw: unknown,
  clientId: string,
  browserName: string,
  browserKey: string | null,
  nowIso: string
): CurrentlyWatchingPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: CurrentlyWatchingPayload[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const url = sanitizeHttpUrl(m.url);
    const domain = sanitizeText(m.domain, 120) || 'youtube.com';
    const videoId = sanitizeText(m.videoId, 64) || '';
    const title = sanitizeText(m.title, 200) || (videoId ? 'Playing Video' : domain);
    const isShort = Boolean(m.isShort === true);
    const srcBucketRaw = typeof m.sourceBucket === 'string' ? m.sourceBucket : '';
    const sourceBucket =
      srcBucketRaw === 'yt_study' ||
      srcBucketRaw === 'yt_entertainment' ||
      srcBucketRaw === 'yt_shorts' ||
      srcBucketRaw === 'iitm' ||
      srcBucketRaw === 'distraction' ||
      srcBucketRaw === 'other'
        ? srcBucketRaw
        : videoId
          ? isShort
            ? 'yt_shorts'
            : 'yt_entertainment'
          : 'other';
    out.push({
      source: videoId ? 'youtube_com' : 'browser',
      sourceBucket,
      classification:
        m.classification === 'study' ||
        m.classification === 'entertainment' ||
        m.classification === 'shorts' ||
        m.classification === 'distraction' ||
        m.classification === 'other'
          ? m.classification
          : videoId
            ? isShort
              ? 'shorts'
              : 'entertainment'
            : 'other',
      isShort,
      domain,
      pageKey: sanitizeText(m.pageKey, 120) || (videoId ? `yt:${videoId}` : `bg:${domain}:${String(m.tabId ?? out.length)}`),
      url,
      videoId,
      title,
      channelName: sanitizeText(m.channelName, 120),
      thumbnailUrl:
        sanitizeHttpUrl(m.thumbnailUrl) ||
        (videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg` : null),
      positionSeconds:
        typeof m.positionSeconds === 'number' && Number.isFinite(m.positionSeconds) && m.positionSeconds >= 0
          ? Math.min(86_400, Math.round(m.positionSeconds * 10) / 10)
          : 0,
      durationSeconds:
        typeof m.durationSeconds === 'number' && Number.isFinite(m.durationSeconds) && m.durationSeconds > 0
          ? Math.min(86_400, Math.round(m.durationSeconds))
          : null,
      isPlaying: true,
      playbackRate:
        typeof m.playbackRate === 'number' && Number.isFinite(m.playbackRate) && m.playbackRate >= 0.25 && m.playbackRate <= 4
          ? m.playbackRate
          : 1,
      sessionStartedAt: nowIso,
      startedAt: nowIso,
      syncedAt: nowIso,
      clientId,
      browserName,
      browserKey,
      isFocused: false,
      isSideBySide: false,
      isBackgroundMedia: true,
      sessionStatus: 'watching',
    });
  }
  return out;
}

function maskMobileStateForViewer(
  mobileState: MobileLiveState | null | undefined,
  showTitles: boolean
): MobileLiveState | null {
  if (!mobileState) return null;
  if (showTitles) return mobileState;
  return {
    ...mobileState,
    title: mobileState.title ? (mobileState.classification === 'study' ? 'Study Video' : 'Watching Media') : null,
    channelName: null,
    activeMediaTitle: mobileState.activeMediaTitle ? 'Playing media' : null,
    browserUrl: null,
    videoId: null,
    thumbnailUrl: null,
    currentDomain: null,
    mobileBackgroundMedia: Array.isArray(mobileState.mobileBackgroundMedia)
      ? mobileState.mobileBackgroundMedia.map((m) => ({
          ...m,
          title: 'Playing media',
          channelName: null,
          videoId: null,
          thumbnailUrl: null,
        }))
      : undefined,
  };
}

function buildBroadcastSnapshot(
  profile: MonitoredProfileRow,
  nextSessions: MonitoredProfileRow['active_sessions'],
  nextMobileState: MobileLiveState | null | undefined,
  nowIso: string
) {
  const showTitles = profile.share_lecture_titles;
  const resolved = resolveVisibleSessions(nextSessions);
  const effectiveStatus = computeEffectiveLiveStatus({
    ...profile,
    active_sessions: nextSessions,
    device_online_at: profile.device_online_at ?? nowIso,
  });
  const visibleSessions = resolved.visibleSessions.map((s) =>
    sanitizeSingleSessionPayload(s, effectiveStatus, nowIso, showTitles)
  );
  const backgroundMedia = resolved.backgroundMedia.map((s) =>
    sanitizeSingleSessionPayload(s, 'watching', nowIso, showTitles)
  );
  return {
    effectiveStatus,
    currentlyWatching: visibleSessions[0] ?? null,
    visibleSessions,
    backgroundMedia,
    mobileState: maskMobileStateForViewer(nextMobileState, showTitles),
    extLastConnectedAt: profile.ext_last_connected_at ?? null,
    desktopLastConnectedAt: profile.desktop_last_connected_at ?? null,
    mobileLastConnectedAt: profile.mobile_last_connected_at ?? null,
    deviceOnlineAt: profile.device_online_at ?? null,
    lastActiveAt: profile.last_active_at ?? null,
    serverNow: nowIso,
  };
}

function sanitizeOwnerProfile(profile: MonitoredProfileRow) {
  return {
    id: profile.id,
    handle: profile.handle,
    displayName: profile.display_name,
    avatarUrl: profile.avatar_url,
    bio: profile.bio,
    monitoringEnabled: profile.monitoring_enabled,
    shareLectureTitles: profile.share_lecture_titles,
    dailyGoalMinutes: profile.daily_goal_minutes,
    pinEnabled: profile.pin_enabled,
    hasPin: Boolean(profile.pin_hash),
    pinVersion: profile.pin_version,
    extTokenConfigured: Boolean(profile.ext_token_hash),
    extTokenPrefix: profile.ext_token_prefix ?? null,
    extLastConnectedAt: profile.ext_last_connected_at ?? null,
    deviceOnlineAt: profile.device_online_at ?? null,
    desktopLastConnectedAt: profile.desktop_last_connected_at ?? null,
    mobileLastConnectedAt: profile.mobile_last_connected_at ?? null,
    mobileState: computeEffectiveMobileState(profile),
    activeDeviceSource: profile.active_device_source ?? null,
    lastSeenAt: getLastDeviceSeenIso(profile),
    leetcodeUsername: profile.leetcode_username,
    githubUsername: profile.github_username,
    codolioUsername: profile.codolio_username,
    liveStatus: getEffectiveLiveStatus(profile),
    currentlyWatching: profile.currently_watching,
    currentStreak: profile.current_streak,
    longestStreak: profile.longest_streak,
    lastActiveAt: profile.last_active_at,
    updatedAt: profile.updated_at,
  };
}

function sanitizeViewerRow(row: AuthorizedViewerRow) {
  return {
    id: row.id,
    email: row.viewer_email,
    label: row.label,
    createdAt: row.created_at,
  };
}

async function getProfileByEmailOrSub(user: VerifiedGoogleUser): Promise<MonitoredProfileRow | null> {
  const filter = `or=(user_sub.eq.${encodeURIComponent(user.sub)},email.eq.${encodeURIComponent(user.email)})`;
  const rows = await supabaseRest<MonitoredProfileRow[]>(
    `monitored_profiles?${filter}&select=*&limit=1`
  );
  return rows[0] ?? null;
}

async function getProfileByExtensionToken(rawToken: string): Promise<MonitoredProfileRow | null> {
  const hash = hashExtensionToken(rawToken);
  const rows = await supabaseRest<MonitoredProfileRow[]>(
    `monitored_profiles?ext_token_hash=eq.${encodeURIComponent(hash)}&select=*&limit=1`
  );
  return rows[0] ?? null;
}

async function getProfileByHandle(handle: string): Promise<MonitoredProfileRow | null> {
  const rows = await supabaseRest<MonitoredProfileRow[]>(
    `monitored_profiles?handle=eq.${encodeURIComponent(handle)}&select=*&limit=1`
  );
  return rows[0] ?? null;
}

async function isEmailAuthorizedViewer(profileId: string, email: string): Promise<boolean> {
  const rows = await supabaseRest<Array<{ id: string }>>(
    `authorized_viewers?profile_id=eq.${encodeURIComponent(profileId)}&viewer_email=eq.${encodeURIComponent(email.toLowerCase())}&select=id&limit=1`
  );
  return Boolean(rows[0]);
}

async function listSharedWithMe(email: string, tzOffsetMinutes = -330) {
  const invites = await supabaseRest<
    Array<{
      profile_id: string;
      label: string | null;
      created_at: string;
    }>
  >(
    `authorized_viewers?viewer_email=eq.${encodeURIComponent(email.toLowerCase())}&select=profile_id,label,created_at&order=created_at.desc`
  );

  if (invites.length === 0) return [];

  const profileIds = Array.from(new Set(invites.map((inv) => inv.profile_id)));
  const idList = profileIds.map((id) => encodeURIComponent(id)).join(',');
  const todayKey = getClientTodayKey(tzOffsetMinutes);
  const yesterdayKey = shiftDateKey(todayKey, -1);

  const [profiles, recentLogs] = await Promise.all([
    supabaseRest<MonitoredProfileRow[]>(
      `monitored_profiles?id=in.(${idList})&select=id,handle,display_name,avatar_url,live_status,currently_watching,daily_goal_minutes,current_streak,longest_streak,last_active_at,device_online_at,ext_last_connected_at,desktop_last_connected_at,active_device_source,share_lecture_titles,leetcode_username,github_username`
    ),
    supabaseRest<
      Array<{ profile_id: string; study_date: string; minutes_watched: number }>
    >(
      `lecture_logs?profile_id=in.(${idList})&study_date=gte.${yesterdayKey}&select=profile_id,study_date,minutes_watched`
    ),
  ]);

  const minsByProfile = new Map<string, number>();
  for (const log of recentLogs) {
    if (log.study_date === todayKey) {
      minsByProfile.set(log.profile_id, (minsByProfile.get(log.profile_id) ?? 0) + log.minutes_watched);
    }
  }

  const labelByProfile = new Map<string, string | null>();
  for (const inv of invites) {
    labelByProfile.set(inv.profile_id, inv.label);
  }

  return profiles.map((p) => {
    const liveStatus = getEffectiveLiveStatus(p);
    return {
      handle: p.handle,
      displayName: p.display_name,
      avatarUrl: p.avatar_url,
      label: labelByProfile.get(p.id) ?? null,
      liveStatus,
      currentlyWatchingTitle:
        liveStatus === 'watching' && p.currently_watching
          ? p.share_lecture_titles
            ? p.currently_watching.title
            : 'Studying now'
          : null,
      todayMinutes: minsByProfile.get(p.id) ?? 0,
      dailyGoalMinutes: p.daily_goal_minutes,
      currentStreak: p.current_streak,
      lastActiveAt: p.last_active_at,
      hasCoding: Boolean(p.leetcode_username || p.github_username),
    };
  });
}

async function resolveViewerAccess(
  req: VercelRequest,
  profile: MonitoredProfileRow
): Promise<{
  authorized: boolean;
  isOwner: boolean;
  grantType: 'owner' | 'email' | 'pin' | null;
  googleUser: VerifiedGoogleUser | null;
}> {
  const googleUser = await verifyGoogleBearer(req);
  if (googleUser) {
    if (googleUser.sub === profile.user_sub || googleUser.email === profile.email) {
      return { authorized: true, isOwner: true, grantType: 'owner', googleUser };
    }
    const invited = await isEmailAuthorizedViewer(profile.id, googleUser.email);
    if (invited) {
      return { authorized: true, isOwner: false, grantType: 'email', googleUser };
    }
  }

  const session = readViewerSessionCookie(req, profile.handle);
  if (!session || session.profileId !== profile.id) {
    return { authorized: false, isOwner: false, grantType: null, googleUser };
  }

  if (session.grantType === 'pin') {
    if (profile.pin_enabled && profile.pin_hash && session.pinVersion === profile.pin_version) {
      return { authorized: true, isOwner: false, grantType: 'pin', googleUser };
    }
    return { authorized: false, isOwner: false, grantType: null, googleUser };
  }

  if (session.grantType === 'email' && session.viewerEmail) {
    if (session.viewerEmail === profile.email) {
      return { authorized: true, isOwner: true, grantType: 'owner', googleUser };
    }
    const stillInvited = await isEmailAuthorizedViewer(profile.id, session.viewerEmail);
    if (stillInvited) {
      return { authorized: true, isOwner: false, grantType: 'email', googleUser };
    }
  }

  return { authorized: false, isOwner: false, grantType: null, googleUser };
}

function resolveDateWindow(
  rangeRaw: string,
  dateRaw: string,
  tzOffsetRaw: string
): { range: string; startDate: string; endDate: string; trendStart: string; todayKey: string } {
  const tzOffset = Number(tzOffsetRaw);
  const todayKey = getClientTodayKey(Number.isFinite(tzOffset) ? tzOffset : 0);
  const range = rangeRaw || 'today';

  if (range === 'yesterday') {
    const y = shiftDateKey(todayKey, -1);
    return { range, startDate: y, endDate: y, trendStart: shiftDateKey(y, -6), todayKey };
  }
  if (range === '7d') {
    const start = shiftDateKey(todayKey, -6);
    return { range, startDate: start, endDate: todayKey, trendStart: start, todayKey };
  }
  if (range === '30d') {
    const start = shiftDateKey(todayKey, -29);
    return { range, startDate: start, endDate: todayKey, trendStart: start, todayKey };
  }
  if (range === 'date' && isValidDateKey(dateRaw)) {
    return {
      range,
      startDate: dateRaw,
      endDate: dateRaw,
      trendStart: shiftDateKey(dateRaw, -6),
      todayKey,
    };
  }
  return {
    range: 'today',
    startDate: todayKey,
    endDate: todayKey,
    trendStart: shiftDateKey(todayKey, -6),
    todayKey,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Vary', 'Origin, Cookie, Authorization');

  const action = readQuery(req, 'action');
  const method = (req.method ?? 'GET').toUpperCase();
  const isExtAction =
    action === 'ext-heartbeat' ||
    action === 'ext-browser-heartbeat' ||
    action === 'desktop-heartbeat' ||
    action === 'mobile-heartbeat' ||
    action === 'ext-verify';

  if (isExtAction && (method === 'OPTIONS' || isExtensionOrigin(req))) {
    applyExtensionCors(req, res);
    if (method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  } else if (hasDisallowedExplicitOrigin(req)) {
    sendJsonError(res, 403, 'FORBIDDEN_ORIGIN', 'Origin is not permitted.');
    return;
  }

  if (!isMonitorConfigured()) {
    sendJsonError(
      res,
      503,
      'MONITOR_NOT_CONFIGURED',
      'Study Monitor backend is not configured yet (Supabase environment variables missing).'
    );
    return;
  }

  try {
    // ── GET ?action=me ────────────────────────────────────────────────────────
    if (action === 'me') {
      if (method !== 'GET') {
        res.setHeader('Allow', 'GET');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for action=me.');
        return;
      }

      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }

      const isAllowed = isEmailAllowlisted(googleUser.email);
      const tzRaw = Number(readQuery(req, 'tzOffset'));
      const tzOffset = Number.isFinite(tzRaw) ? tzRaw : -330;

      // Parallelize owner profile + its viewers with sharedWithMe lookup for fast boot
      const [profileWithViewers, sharedWithMe] = await Promise.all([
        isAllowed
          ? getProfileByEmailOrSub(googleUser).then(async (prof) => {
              if (!prof) return { profile: null as MonitoredProfileRow | null, viewers: [] as AuthorizedViewerRow[] };
              const viewers = await supabaseRest<AuthorizedViewerRow[]>(
                `authorized_viewers?profile_id=eq.${encodeURIComponent(prof.id)}&select=*&order=created_at.desc`
              );
              return { profile: prof, viewers };
            })
          : Promise.resolve({ profile: null as MonitoredProfileRow | null, viewers: [] as AuthorizedViewerRow[] }),
        listSharedWithMe(googleUser.email, tzOffset),
      ]);

      res.status(200).json({
        isAllowed,
        githubTokenEnabled: Boolean(process.env.GITHUB_TOKEN?.trim()),
        profile: profileWithViewers.profile ? sanitizeOwnerProfile(profileWithViewers.profile) : null,
        viewers: profileWithViewers.viewers.map(sanitizeViewerRow),
        sharedWithMe,
      });
      return;
    }

    // ── GET ?action=shared-with-me ────────────────────────────────────────────
    if (action === 'shared-with-me') {
      if (method !== 'GET') {
        res.setHeader('Allow', 'GET');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for action=shared-with-me.');
        return;
      }
      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }
      const tzRaw = Number(readQuery(req, 'tzOffset'));
      const tzOffset = Number.isFinite(tzRaw) ? tzRaw : -330;
      const sharedWithMe = await listSharedWithMe(googleUser.email, tzOffset);
      res.status(200).json({ sharedWithMe });
      return;
    }

    // ── POST ?action=setup-profile ────────────────────────────────────────────
    if (action === 'setup-profile') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=setup-profile.');
        return;
      }
      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }
      if (!isEmailAllowlisted(googleUser.email)) {
        sendJsonError(res, 403, 'FORBIDDEN', 'This account is not enabled for Study Monitor.');
        return;
      }

      const body = parseJsonBody(req);
      const handle = normalizeHandle(body.handle);
      if (!handle) {
        sendJsonError(
          res,
          400,
          'INVALID_HANDLE',
          'Handle must be 2–40 lowercase letters, numbers, dashes, or underscores (and not a reserved route).'
        );
        return;
      }

      const existing = await getProfileByEmailOrSub(googleUser);
      const displayName = sanitizeText(body.displayName, 80) || existing?.display_name || googleUser.name;
      const bio = body.bio === null ? null : sanitizeText(body.bio, 240);
      const rawGoal = Number(body.dailyGoalMinutes ?? existing?.daily_goal_minutes ?? 120);
      const dailyGoalMinutes = Number.isFinite(rawGoal)
        ? Math.max(10, Math.min(960, Math.round(rawGoal)))
        : 120;
      const monitoringEnabled =
        typeof body.monitoringEnabled === 'boolean'
          ? body.monitoringEnabled
          : (existing?.monitoring_enabled ?? true);
      const shareLectureTitles =
        typeof body.shareLectureTitles === 'boolean'
          ? body.shareLectureTitles
          : (existing?.share_lecture_titles ?? true);
      const pinEnabled =
        typeof body.pinEnabled === 'boolean' ? body.pinEnabled : (existing?.pin_enabled ?? true);

      let pinHash = existing?.pin_hash ?? null;
      let pinVersion = existing?.pin_version ?? 1;

      if (typeof body.newPin === 'string' && body.newPin.trim().length > 0) {
        if (!isValidPin(body.newPin)) {
          sendJsonError(res, 400, 'INVALID_PIN', 'PIN must be 4 to 6 digits (numbers only).');
          return;
        }
        pinHash = hashPin(body.newPin.trim());
        pinVersion = existing ? existing.pin_version + 1 : 1;
      } else if (existing && existing.pin_enabled && !pinEnabled) {
        // Disabling PIN invalidates all prior PIN cookies
        pinVersion = existing.pin_version + 1;
      }

      const leetcodeUsername =
        body.leetcodeUsername !== undefined
          ? normalizePlatformUsername(body.leetcodeUsername)
          : (existing?.leetcode_username ?? null);
      const githubUsername =
        body.githubUsername !== undefined
          ? normalizePlatformUsername(body.githubUsername)
          : (existing?.github_username ?? null);
      const codolioUsername =
        body.codolioUsername !== undefined
          ? normalizePlatformUsername(body.codolioUsername)
          : (existing?.codolio_username ?? null);

      const fields = {
        handle,
        display_name: displayName,
        avatar_url: sanitizeHttpUrl(googleUser.picture) ?? existing?.avatar_url ?? null,
        bio: body.bio !== undefined ? bio : (existing?.bio ?? null),
        monitoring_enabled: monitoringEnabled,
        share_lecture_titles: shareLectureTitles,
        daily_goal_minutes: dailyGoalMinutes,
        pin_enabled: pinEnabled,
        pin_hash: pinHash,
        pin_version: pinVersion,
        leetcode_username: leetcodeUsername,
        github_username: githubUsername,
        codolio_username: codolioUsername,
      };

      let saved: MonitoredProfileRow;
      try {
        if (existing) {
          const updated = await supabaseRest<MonitoredProfileRow[]>(
            `monitored_profiles?id=eq.${encodeURIComponent(existing.id)}`,
            {
              method: 'PATCH',
              prefer: 'return=representation',
              body: fields,
            }
          );
          saved = updated[0] ?? { ...existing, ...fields };

          // Clear stale snapshots if usernames were removed or changed
          if (existing.leetcode_username && existing.leetcode_username !== leetcodeUsername) {
            await supabaseRest(
              `external_platform_snapshots?profile_id=eq.${encodeURIComponent(existing.id)}&platform=eq.leetcode`,
              { method: 'DELETE' }
            );
          }
          if (existing.github_username && existing.github_username !== githubUsername) {
            await supabaseRest(
              `external_platform_snapshots?profile_id=eq.${encodeURIComponent(existing.id)}&platform=eq.github`,
              { method: 'DELETE' }
            );
          }
        } else {
          const created = await supabaseRest<MonitoredProfileRow[]>('monitored_profiles', {
            method: 'POST',
            prefer: 'return=representation',
            body: {
              ...fields,
              user_sub: googleUser.sub,
              email: googleUser.email,
            },
          });
          if (!created[0]) {
            sendJsonError(res, 500, 'PROFILE_CREATE_FAILED', 'Could not create profile.');
            return;
          }
          saved = created[0];
        }
      } catch (err) {
        if (err instanceof SupabaseRequestError && err.code === '23505') {
          sendJsonError(res, 409, 'HANDLE_TAKEN', `Handle "@${handle}" is already taken.`);
          return;
        }
        throw err;
      }

      const viewers = await supabaseRest<AuthorizedViewerRow[]>(
        `authorized_viewers?profile_id=eq.${encodeURIComponent(saved.id)}&select=*&order=created_at.desc`
      );

      res.status(200).json({
        profile: sanitizeOwnerProfile(saved),
        viewers: viewers.map(sanitizeViewerRow),
      });
      return;
    }

    // ── POST ?action=manage-viewers ───────────────────────────────────────────
    if (action === 'manage-viewers') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=manage-viewers.');
        return;
      }
      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }
      if (!isEmailAllowlisted(googleUser.email)) {
        sendJsonError(res, 403, 'FORBIDDEN', 'This account is not enabled for Study Monitor.');
        return;
      }

      const profile = await getProfileByEmailOrSub(googleUser);
      if (!profile) {
        sendJsonError(res, 404, 'PROFILE_REQUIRED', 'Create your monitor profile first.');
        return;
      }

      const body = parseJsonBody(req);
      const operation = typeof body.operation === 'string' ? body.operation : '';

      if (operation === 'add') {
        const viewerEmail = normalizeEmail(body.email);
        if (!viewerEmail) {
          sendJsonError(res, 400, 'INVALID_EMAIL', 'Please enter a valid Google email address.');
          return;
        }
        if (viewerEmail === profile.email) {
          sendJsonError(res, 400, 'SELF_INVITE', 'You already own this profile.');
          return;
        }
        const label = sanitizeText(body.label, 40);
        await supabaseRest(
          'authorized_viewers?on_conflict=profile_id,viewer_email',
          {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=minimal',
            body: {
              profile_id: profile.id,
              viewer_email: viewerEmail,
              label,
            },
          }
        );
      } else if (operation === 'remove') {
        const viewerId = typeof body.viewerId === 'string' ? body.viewerId.trim() : '';
        const viewerEmail = normalizeEmail(body.email);
        if (viewerId) {
          await supabaseRest(
            `authorized_viewers?id=eq.${encodeURIComponent(viewerId)}&profile_id=eq.${encodeURIComponent(profile.id)}`,
            { method: 'DELETE' }
          );
        } else if (viewerEmail) {
          await supabaseRest(
            `authorized_viewers?profile_id=eq.${encodeURIComponent(profile.id)}&viewer_email=eq.${encodeURIComponent(viewerEmail)}`,
            { method: 'DELETE' }
          );
        } else {
          sendJsonError(res, 400, 'INVALID_REQUEST', 'Provide viewerId or email to remove.');
          return;
        }
      } else {
        sendJsonError(res, 400, 'INVALID_OPERATION', 'Operation must be "add" or "remove".');
        return;
      }

      const viewers = await supabaseRest<AuthorizedViewerRow[]>(
        `authorized_viewers?profile_id=eq.${encodeURIComponent(profile.id)}&select=*&order=created_at.desc`
      );
      res.status(200).json({ viewers: viewers.map(sanitizeViewerRow) });
      return;
    }

    // ── POST ?action=heartbeat ────────────────────────────────────────────────
    if (action === 'heartbeat') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=heartbeat.');
        return;
      }
      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }
      if (!isEmailAllowlisted(googleUser.email)) {
        sendJsonError(res, 403, 'FORBIDDEN', 'This account is not enabled for Study Monitor.');
        return;
      }

      const profile = await getProfileByEmailOrSub(googleUser);
      if (!profile || !profile.monitoring_enabled) {
        res.status(200).json({ ok: true, skipped: true });
        return;
      }

      const body = parseJsonBody(req);
      const rawStatus = body.liveStatus;
      const liveStatus: LiveStatus =
        rawStatus === 'watching' ||
        rawStatus === 'paused' ||
        rawStatus === 'idle' ||
        rawStatus === 'offline'
          ? rawStatus
          : 'watching';
      const isFlushOnlyHub = body.flushOnly === true;

      const nowIso = new Date().toISOString();
      const nowMs = Date.parse(nowIso);
      const videoId = sanitizeText(body.videoId, 64);
      const title = sanitizeText(body.title, 240);
      const hubBodyIsPlaying =
        typeof body.isPlaying === 'boolean'
          ? body.isPlaying
          : body.currentlyWatching && typeof body.currentlyWatching === 'object'
            ? (body.currentlyWatching as Record<string, unknown>).isPlaying !== false
            : liveStatus === 'watching';
      const hubMediaState = typeof body.mediaState === 'string' ? body.mediaState : null;

      // Guard against stale unmount/offline requests from a previously opened video or different source!
      const isDifferentSource =
        profile.currently_watching?.source === 'youtube_com' ||
        profile.currently_watching?.source === 'browser' ||
        profile.currently_watching?.source === 'desktop';
      if (isFlushOnlyHub) {
        // Pure pre-pause / pre-close playing-seconds flush: NEVER overwrites live_status or active_sessions!
      } else if (
        (liveStatus === 'offline' || liveStatus === 'idle') &&
        ((body.ifVideoIdMatches === true &&
          videoId &&
          profile.currently_watching?.videoId &&
          profile.currently_watching.videoId !== videoId) ||
          isDifferentSource)
      ) {
        // Still allow lecture_logs accumulation below without wiping active browser/desktop live_status
      } else {
        let currentlyWatching: CurrentlyWatchingPayload | null = null;
        if (
          (liveStatus === 'watching' || liveStatus === 'paused') &&
          body.currentlyWatching &&
          typeof body.currentlyWatching === 'object'
        ) {
          const cw = body.currentlyWatching as Record<string, unknown>;
          const cwVid = sanitizeText(cw.videoId, 64);
          const cwTitle = sanitizeText(cw.title, 240);
          if (cwVid && cwTitle) {
            const rawPos = Number(cw.positionSeconds ?? 0);
            const rawDur = Number(cw.durationSeconds);
            const rawRate = Number(cw.playbackRate ?? 1);
            const sessionStarted =
              typeof cw.sessionStartedAt === 'string' && !Number.isNaN(Date.parse(cw.sessionStartedAt))
                ? cw.sessionStartedAt
                : typeof cw.startedAt === 'string' && !Number.isNaN(Date.parse(cw.startedAt))
                  ? cw.startedAt
                  : nowIso;
            const thumbFallback = `https://i.ytimg.com/vi/${encodeURIComponent(cwVid)}/hqdefault.jpg`;

            currentlyWatching = {
              source: 'learning_hub',
              sourceBucket: 'hub',
              classification: 'study',
              isShort: false,
              youtubeCategoryName: null,
              classificationReason: 'My Learning Hub',
              url: `https://www.youtube.com/watch?v=${encodeURIComponent(cwVid)}`,
              videoId: cwVid,
              title: cwTitle,
              channelName: sanitizeText(cw.channelName, 120),
              subjectName: sanitizeText(cw.subjectName, 80),
              playlistTitle: sanitizeText(cw.playlistTitle, 160),
              thumbnailUrl: sanitizeHttpUrl(cw.thumbnailUrl) || thumbFallback,
              positionSeconds:
                Number.isFinite(rawPos) && rawPos >= 0 ? Math.min(86_400, Math.round(rawPos * 10) / 10) : 0,
              durationSeconds:
                Number.isFinite(rawDur) && rawDur > 0 ? Math.min(86_400, Math.round(rawDur)) : null,
              isPlaying: liveStatus === 'watching' && cw.isPlaying !== false,
              playbackRate:
                Number.isFinite(rawRate) && rawRate >= 0.25 && rawRate <= 4 ? rawRate : 1,
              sessionStartedAt: sessionStarted,
              startedAt: sessionStarted,
              syncedAt: nowIso,
            };
          }
        }

        const rawCurStreak = Number(body.currentStreak);
        const rawMaxStreak = Number(body.longestStreak);
        const hubWindowFocused = body.windowFocused === true;
        const hubSeq = Number.isFinite(Number(body.seq)) ? Number(body.seq) : Date.now();
        const prevMap = pruneStaleSessions(profile.active_sessions);
        const prevHub = prevMap.hub;

        let nextMap = prevMap;
        if (liveStatus === 'watching' || liveStatus === 'paused') {
          if (currentlyWatching) {
            const hubEntry: ActiveSessionEntry = {
              sessionKey: 'hub',
              clientId: 'hub',
              source: 'learning_hub',
              browserName: 'My Learning Hub',
              browserKey: null,
              status: liveStatus,
              windowFocused: hubWindowFocused,
              isBackgroundMedia: !hubWindowFocused && currentlyWatching.isPlaying,
              seq: hubSeq,
              lastFocusedAt: hubWindowFocused ? nowIso : prevHub?.lastFocusedAt ?? null,
              updatedAt: nowIso,
              payload: {
                ...currentlyWatching,
                clientId: 'hub',
                browserName: 'My Learning Hub',
              },
            };
            nextMap = upsertActiveSession(prevMap, hubEntry).map;
          }
        } else if (liveStatus === 'offline') {
          delete nextMap.hub;
        }

        const resolvedHub = resolveVisibleSessions(nextMap);
        const profilePatch: Record<string, unknown> = {
          active_sessions: nextMap,
          live_status: resolvedHub.primarySession ? resolvedHub.effectiveStatus : liveStatus,
          currently_watching: resolvedHub.visibleSessions[0] ?? null,
          last_active_at: nowIso,
          device_online_at: nowIso,
          active_device_source: resolvedHub.primarySession?.source === 'desktop'
            ? 'desktop'
            : resolvedHub.primarySession?.source === 'browser' || resolvedHub.primarySession?.source === 'youtube_com'
              ? 'browser'
              : 'hub',
        };
        if (Number.isFinite(rawCurStreak) && rawCurStreak >= 0) {
          profilePatch.current_streak = Math.min(3650, Math.floor(rawCurStreak));
        }
        if (Number.isFinite(rawMaxStreak) && rawMaxStreak >= 0) {
          profilePatch.longest_streak = Math.max(
            profile.longest_streak,
            Math.min(3650, Math.floor(rawMaxStreak))
          );
        }

        await Promise.all([
          supabaseRest(
            `monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`,
            {
              method: 'PATCH',
              prefer: 'return=minimal',
              body: profilePatch,
            }
          ),
          broadcastPresenceUpdate(
            profile.id,
            buildBroadcastSnapshot(
              { ...profile, device_online_at: nowIso, last_active_at: nowIso },
              nextMap,
              computeEffectiveMobileState(profile),
              nowIso
            )
          ),
        ]);
      }

      // Optional lecture_logs upsert with strict play-only second-level integrity enforcement
      const studyDate = isValidDateKey(body.studyDate)
        ? body.studyDate
        : getClientTodayKey(Number(body.tzOffset) || 0);

      if (videoId && title) {
        const rawSecDelta =
          body.secondsDelta !== undefined && body.secondsDelta !== null
            ? Number(body.secondsDelta)
            : Number(body.minutesDelta ?? 0) * 60;
        const rawDur = Number(body.durationSeconds);
        const durationSeconds =
          Number.isFinite(rawDur) && rawDur > 0 ? Math.min(86_400, Math.round(rawDur)) : null;

        const existingRows = await supabaseRest<LectureLogRow[]>(
          `lecture_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&video_id=eq.${encodeURIComponent(videoId)}&select=id,minutes_watched,seconds_watched,completed,duration_seconds,last_watched_at&limit=1`
        );
        const existingLog = existingRows[0];
        const secondsDelta = computeSafeStudySecondsDelta({
          rawDelta: rawSecDelta,
          liveStatus: isFlushOnlyHub ? 'watching' : liveStatus,
          isVideoOrMedia: true,
          isPlaying: hubBodyIsPlaying,
          mediaState: hubMediaState,
          lastWatchedAt: existingLog?.last_watched_at ?? null,
          nowMs,
        });
        const thumbFallback = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;

        if (existingLog) {
          const prevSeconds = Math.max(existingLog.seconds_watched ?? 0, (existingLog.minutes_watched ?? 0) * 60);
          const nextSeconds = prevSeconds + secondsDelta;
          const nextMinutes = secondsToDisplayMinutes(nextSeconds, existingLog.minutes_watched ?? 0);
          const nextCompleted =
            body.explicitCompleted === true && typeof body.completed === 'boolean'
              ? body.completed
              : existingLog.completed || body.completed === true;

          await supabaseRest(
            `lecture_logs?id=eq.${encodeURIComponent(existingLog.id)}`,
            {
              method: 'PATCH',
              prefer: 'return=minimal',
              body: {
                title,
                channel_name: sanitizeText(body.channelName, 120),
                subject_name: sanitizeText(body.subjectName, 80),
                playlist_title: sanitizeText(body.playlistTitle, 160),
                thumbnail_url: sanitizeHttpUrl(body.thumbnailUrl) || thumbFallback,
                seconds_watched: nextSeconds,
                minutes_watched: nextMinutes,
                duration_seconds: durationSeconds ?? existingLog.duration_seconds,
                completed: nextCompleted,
                ...(secondsDelta > 0 ? { last_watched_at: nowIso } : {}),
              },
            }
          );
        } else {
          const nextMinutes = secondsToDisplayMinutes(secondsDelta, 0);
          await supabaseRest('lecture_logs', {
            method: 'POST',
            prefer: 'return=minimal',
            body: {
              profile_id: profile.id,
              study_date: studyDate,
              video_id: videoId,
              title,
              channel_name: sanitizeText(body.channelName, 120),
              subject_name: sanitizeText(body.subjectName, 80),
              playlist_title: sanitizeText(body.playlistTitle, 160),
              thumbnail_url: sanitizeHttpUrl(body.thumbnailUrl) || thumbFallback,
              seconds_watched: secondsDelta,
              minutes_watched: nextMinutes,
              duration_seconds: durationSeconds,
              completed: body.completed === true,
              started_at: nowIso,
              last_watched_at: nowIso,
            },
          });
        }
      }

      res.status(200).json({ ok: true, serverNow: nowIso });
      return;
    }

    // ── POST ?action=backfill-history (Idempotent Drive/IDB -> Supabase Sync) ─
    if (action === 'backfill-history') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=backfill-history.');
        return;
      }

      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }
      if (!isEmailAllowlisted(googleUser.email)) {
        sendJsonError(res, 403, 'FORBIDDEN', 'This account is not enabled for Study Monitor.');
        return;
      }

      const profile = await getProfileByEmailOrSub(googleUser);
      if (!profile) {
        sendJsonError(res, 404, 'PROFILE_REQUIRED', 'Create your monitor profile first.');
        return;
      }

      const body = parseJsonBody(req);
      const rawActivity = Array.isArray(body.activityLog) ? body.activityLog.slice(0, 730) : [];
      const rawLectures = Array.isArray(body.recentLectures) ? body.recentLectures.slice(0, 300) : [];

      // Deduplicate & sanitize incoming daily activity rows
      const incomingDays = new Map<string, { minutesWatched: number; lessonsCompleted: number }>();
      for (const item of rawActivity) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        if (!isValidDateKey(rec.date)) continue;
        const rawMins = Number(rec.minutesWatched ?? 0);
        const rawDone = Number(rec.lessonsCompleted ?? 0);
        const minutesWatched = Number.isFinite(rawMins) && rawMins > 0
          ? Math.min(1440, Math.round(rawMins))
          : 0;
        const lessonsCompleted = Number.isFinite(rawDone) && rawDone > 0
          ? Math.min(500, Math.round(rawDone))
          : 0;
        if (minutesWatched === 0 && lessonsCompleted === 0) continue;

        const prev = incomingDays.get(rec.date);
        if (prev) {
          incomingDays.set(rec.date, {
            minutesWatched: Math.max(prev.minutesWatched, minutesWatched),
            lessonsCompleted: Math.max(prev.lessonsCompleted, lessonsCompleted),
          });
        } else {
          incomingDays.set(rec.date, { minutesWatched, lessonsCompleted });
        }
      }

      // Deduplicate & sanitize incoming historical lectures
      interface SanitizedBackfillLecture {
        studyDate: string;
        videoId: string;
        title: string;
        channelName: string | null;
        subjectName: string | null;
        playlistTitle: string | null;
        thumbnailUrl: string;
        secondsWatched: number;
        minutesWatched: number;
        durationSeconds: number | null;
        completed: boolean;
        watchedAt: string;
      }

      const nowIso = new Date().toISOString();
      const fallbackDate = getClientTodayKey(Number(body.tzOffset) || -330);
      const incomingLectures = new Map<string, SanitizedBackfillLecture>();

      for (const item of rawLectures) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const videoId = sanitizeText(rec.videoId, 64);
        const title = sanitizeText(rec.title, 240);
        if (!videoId || !title) continue;
        const studyDate = isValidDateKey(rec.studyDate) ? rec.studyDate : fallbackDate;
        const rawMins = Number(rec.minutesWatched ?? 0);
        const minutesWatched = Number.isFinite(rawMins) && rawMins > 0
          ? Math.min(1440, Math.round(rawMins))
          : 0;
        const secondsWatched = minutesWatched * 60;
        const rawDur = Number(rec.durationSeconds);
        const durationSeconds =
          Number.isFinite(rawDur) && rawDur > 0 ? Math.min(86_400, Math.round(rawDur)) : null;
        const watchedAt =
          typeof rec.watchedAt === 'string' && !Number.isNaN(Date.parse(rec.watchedAt))
            ? rec.watchedAt
            : `${studyDate}T12:00:00.000Z`;
        const thumbFallback = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;

        const key = `${studyDate}::${videoId}`;
        const nextRow: SanitizedBackfillLecture = {
          studyDate,
          videoId,
          title,
          channelName: sanitizeText(rec.channelName, 120),
          subjectName: sanitizeText(rec.subjectName, 80),
          playlistTitle: sanitizeText(rec.playlistTitle, 160),
          thumbnailUrl: sanitizeHttpUrl(rec.thumbnailUrl) || thumbFallback,
          secondsWatched,
          minutesWatched: secondsToDisplayMinutes(secondsWatched, minutesWatched),
          durationSeconds,
          completed: rec.completed === true,
          watchedAt,
        };

        const prev = incomingLectures.get(key);
        if (prev) {
          incomingLectures.set(key, {
            ...prev,
            secondsWatched: Math.max(prev.secondsWatched, nextRow.secondsWatched),
            minutesWatched: Math.max(prev.minutesWatched, nextRow.minutesWatched),
            durationSeconds: prev.durationSeconds ?? nextRow.durationSeconds,
            completed: prev.completed || nextRow.completed,
            watchedAt: prev.watchedAt > nextRow.watchedAt ? prev.watchedAt : nextRow.watchedAt,
          });
        } else {
          incomingLectures.set(key, nextRow);
        }
      }

      // 1) Upsert daily_activity_logs keeping GREATEST(existing, incoming)
      let updatedDays = 0;
      if (incomingDays.size > 0) {
        const existingDays = await supabaseRest<
          Array<Pick<DailyActivityLogRow, 'study_date' | 'minutes_watched' | 'lessons_completed'>>
        >(
          `daily_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&select=study_date,minutes_watched,lessons_completed`
        );
        const existingDayMap = new Map<string, { minutesWatched: number; lessonsCompleted: number }>();
        for (const row of existingDays) {
          existingDayMap.set(row.study_date, {
            minutesWatched: row.minutes_watched ?? 0,
            lessonsCompleted: row.lessons_completed ?? 0,
          });
        }

        const upserts: Array<{
          profile_id: string;
          study_date: string;
          minutes_watched: number;
          lessons_completed: number;
          source: string;
          updated_at: string;
        }> = [];

        for (const [studyDate, val] of incomingDays.entries()) {
          const prev = existingDayMap.get(studyDate);
          const nextMins = Math.max(prev?.minutesWatched ?? 0, val.minutesWatched);
          const nextDone = Math.max(prev?.lessonsCompleted ?? 0, val.lessonsCompleted);
          if (
            !prev ||
            nextMins > prev.minutesWatched ||
            nextDone > prev.lessonsCompleted
          ) {
            upserts.push({
              profile_id: profile.id,
              study_date: studyDate,
              minutes_watched: nextMins,
              lessons_completed: nextDone,
              source: 'backfill',
              updated_at: nowIso,
            });
          }
        }

        for (let i = 0; i < upserts.length; i += 100) {
          const chunk = upserts.slice(i, i + 100);
          await supabaseRest('daily_activity_logs?on_conflict=profile_id,study_date', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=minimal',
            body: chunk,
          });
        }
        updatedDays = upserts.length;
      }

      // 2) Upsert historical lecture_logs WITHOUT overwriting richer live rows
      let updatedLectures = 0;
      if (incomingLectures.size > 0) {
        const lectureDates = Array.from(incomingLectures.values()).map((l) => l.studyDate).sort();
        const minDate = lectureDates[0];
        const maxDate = lectureDates[lectureDates.length - 1];
        const existingLectures = await supabaseRest<
          Array<
            Pick<
              LectureLogRow,
              'id' | 'study_date' | 'video_id' | 'seconds_watched' | 'minutes_watched' | 'completed' | 'duration_seconds'
            >
          >
        >(
          `lecture_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=gte.${minDate}&study_date=lte.${maxDate}&select=id,study_date,video_id,seconds_watched,minutes_watched,completed,duration_seconds`
        );
        const existingLecMap = new Map<string, typeof existingLectures[number]>();
        for (const row of existingLectures) {
          existingLecMap.set(`${row.study_date}::${row.video_id}`, row);
        }

        const inserts: Array<Record<string, unknown>> = [];
        const upgrades: Array<{ id: string; patch: Record<string, unknown> }> = [];

        for (const [key, lec] of incomingLectures.entries()) {
          const existing = existingLecMap.get(key);
          if (!existing) {
            inserts.push({
              profile_id: profile.id,
              study_date: lec.studyDate,
              video_id: lec.videoId,
              title: lec.title,
              channel_name: lec.channelName,
              subject_name: lec.subjectName,
              playlist_title: lec.playlistTitle,
              thumbnail_url: lec.thumbnailUrl,
              seconds_watched: lec.secondsWatched,
              minutes_watched: lec.minutesWatched,
              duration_seconds: lec.durationSeconds,
              completed: lec.completed,
              started_at: lec.watchedAt,
              last_watched_at: lec.watchedAt,
            });
          } else {
            const existingSecs = Math.max(existing.seconds_watched ?? 0, (existing.minutes_watched ?? 0) * 60);
            const hasMoreWatchTime = lec.secondsWatched > existingSecs;
            const needsCompleteFlip = lec.completed && !existing.completed;
            const needsDuration = !existing.duration_seconds && lec.durationSeconds !== null;
            if (hasMoreWatchTime || needsCompleteFlip || needsDuration) {
              const patch: Record<string, unknown> = {};
              if (hasMoreWatchTime) {
                patch.seconds_watched = lec.secondsWatched;
                patch.minutes_watched = secondsToDisplayMinutes(
                  lec.secondsWatched,
                  Math.max(existing.minutes_watched ?? 0, lec.minutesWatched)
                );
              }
              if (needsCompleteFlip) {
                patch.completed = true;
              }
              if (needsDuration) {
                patch.duration_seconds = lec.durationSeconds;
              }
              upgrades.push({ id: existing.id, patch });
            }
          }
        }

        for (let i = 0; i < inserts.length; i += 50) {
          const chunk = inserts.slice(i, i + 50);
          await supabaseRest('lecture_logs?on_conflict=profile_id,study_date,video_id', {
            method: 'POST',
            prefer: 'resolution=ignore-duplicates,return=minimal',
            body: chunk,
          });
        }

        for (let i = 0; i < upgrades.length; i += 10) {
          const batch = upgrades.slice(i, i + 10);
          await Promise.all(
            batch.map((u) =>
              supabaseRest(`lecture_logs?id=eq.${encodeURIComponent(u.id)}`, {
                method: 'PATCH',
                prefer: 'return=minimal',
                body: u.patch,
              })
            )
          );
        }
        updatedLectures = inserts.length + upgrades.length;
      }

      // 3) Sync streaks using GREATEST so historical streaks populate without dropping live progress
      const rawCurStreak = Number(body.currentStreak);
      const rawMaxStreak = Number(body.longestStreak);
      const streakPatch: Record<string, unknown> = {};
      let nextCurrentStreak = profile.current_streak;
      if (Number.isFinite(rawCurStreak) && rawCurStreak >= 0) {
        const incomingCur = Math.min(3650, Math.floor(rawCurStreak));
        if (incomingCur > profile.current_streak) {
          nextCurrentStreak = incomingCur;
          streakPatch.current_streak = incomingCur;
        }
      }
      if (Number.isFinite(rawMaxStreak) && rawMaxStreak >= 0) {
        const incomingMax = Math.min(3650, Math.floor(rawMaxStreak));
        const nextMax = Math.max(profile.longest_streak, incomingMax, nextCurrentStreak);
        if (nextMax > profile.longest_streak) {
          streakPatch.longest_streak = nextMax;
        }
      }
      if (Object.keys(streakPatch).length > 0) {
        await supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: streakPatch,
        });
      }

      res.status(200).json({
        ok: true,
        syncedDays: incomingDays.size,
        updatedDays,
        syncedLectures: incomingLectures.size,
        updatedLectures,
      });
      return;
    }

    // ── POST ?action=generate-ext-token (Allowlisted Owner via Google Bearer) ─
    if (action === 'generate-ext-token') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=generate-ext-token.');
        return;
      }
      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }
      if (!isEmailAllowlisted(googleUser.email)) {
        sendJsonError(res, 403, 'FORBIDDEN', 'This account is not enabled for Study Monitor.');
        return;
      }
      const profile = await getProfileByEmailOrSub(googleUser);
      if (!profile) {
        sendJsonError(res, 404, 'PROFILE_REQUIRED', 'Create your monitor profile first.');
        return;
      }

      const rawToken = `mlh_ext_${crypto.randomBytes(24).toString('hex')}`;
      const tokenHash = hashExtensionToken(rawToken);
      const tokenPrefix = `${rawToken.slice(0, 14)}...`;

      await supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          ext_token_hash: tokenHash,
          ext_token_prefix: tokenPrefix,
        },
      });

      res.status(200).json({
        token: rawToken,
        extTokenConfigured: true,
        extTokenPrefix: tokenPrefix,
        extLastConnectedAt: profile.ext_last_connected_at ?? null,
      });
      return;
    }

    // ── POST ?action=revoke-ext-token (Allowlisted Owner via Google Bearer) ───
    if (action === 'revoke-ext-token') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=revoke-ext-token.');
        return;
      }
      const googleUser = await verifyGoogleBearer(req);
      if (!googleUser) {
        sendJsonError(res, 401, 'UNAUTHORIZED', 'Valid Google sign-in token required.');
        return;
      }
      if (!isEmailAllowlisted(googleUser.email)) {
        sendJsonError(res, 403, 'FORBIDDEN', 'This account is not enabled for Study Monitor.');
        return;
      }
      const profile = await getProfileByEmailOrSub(googleUser);
      if (!profile) {
        sendJsonError(res, 404, 'PROFILE_REQUIRED', 'Create your monitor profile first.');
        return;
      }

      await supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          ext_token_hash: null,
          ext_token_prefix: null,
        },
      });

      res.status(200).json({
        ok: true,
        extTokenConfigured: false,
        extTokenPrefix: null,
      });
      return;
    }

    // ── POST ?action=ext-verify (Chrome/Brave Extension Pairing Check) ────────
    if (action === 'ext-verify') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=ext-verify.');
        return;
      }
      const rawToken = extractExtensionToken(req);
      if (!rawToken) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Valid extension sync token required.');
        return;
      }
      const profile = await getProfileByExtensionToken(rawToken);
      if (!profile) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Sync token is invalid or has been revoked.');
        return;
      }

      const nowIso = new Date().toISOString();
      const verifyBody = parseJsonBody(req);
      const isMobileVerify = verifyBody.clientType === 'mobile';
      await supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: isMobileVerify
          ? { mobile_last_connected_at: nowIso }
          : { ext_last_connected_at: nowIso },
      });

      res.status(200).json({
        ok: true,
        handle: profile.handle,
        displayName: profile.display_name,
        monitoringEnabled: profile.monitoring_enabled,
        serverNow: nowIso,
      });
      return;
    }

    // ── POST ?action=ext-heartbeat (Direct YouTube.com MV3 Extension Sync) ────
    if (action === 'ext-heartbeat') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=ext-heartbeat.');
        return;
      }
      const rawToken = extractExtensionToken(req);
      if (!rawToken) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Valid extension sync token required.');
        return;
      }
      const profile = await getProfileByExtensionToken(rawToken);
      if (!profile) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Sync token is invalid or has been revoked.');
        return;
      }

      const nowIso = new Date().toISOString();
      if (!profile.monitoring_enabled) {
        await supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { ext_last_connected_at: nowIso, device_online_at: nowIso },
        });
        res.status(200).json({ ok: true, skipped: true, serverNow: nowIso });
        return;
      }

      const body = parseJsonBody(req);
      const rawStatus = body.liveStatus;
      const liveStatus: LiveStatus =
        rawStatus === 'watching' ||
        rawStatus === 'paused' ||
        rawStatus === 'offline'
          ? rawStatus
          : 'watching';
      const isFlushOnlyYt = body.flushOnly === true;
      const ytIsPlaying =
        typeof body.isPlaying === 'boolean'
          ? body.isPlaying
          : liveStatus === 'watching';
      const ytMediaState = typeof body.mediaState === 'string' ? body.mediaState : null;
      const nowMs = Date.parse(nowIso);

      const videoId = sanitizeText(body.videoId, 64);
      const rawTitle = sanitizeText(body.title, 240);
      const channelName = sanitizeText(body.channelName, 120);
      const rawUrl = sanitizeHttpUrl(body.url);
      const isShort = Boolean(body.isShort === true || (rawUrl && /\/shorts\//i.test(rawUrl)));
      const safeUrl =
        rawUrl ||
        (videoId
          ? isShort
            ? `https://www.youtube.com/shorts/${encodeURIComponent(videoId)}`
            : `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
          : null);

      const cls =
        videoId && (rawTitle || isShort)
          ? await classifyYouTubeVideo({
              videoId,
              title: rawTitle || (isShort ? 'YouTube Short' : 'YouTube Video'),
              channelName,
              url: safeUrl,
              isShort,
            })
          : null;

      const effectiveTitle = cls?.resolvedTitle || rawTitle || (isShort ? 'YouTube Short' : 'YouTube Video');
      const effectiveChannel = cls?.channelTitle || channelName;
      const effectiveClassification = cls?.classification ?? (isShort ? 'shorts' : 'entertainment');
      const effectiveCategoryName = cls?.youtubeCategoryName ?? (isShort ? 'Shorts' : null);
      const effectiveReason = cls?.reason ?? (isShort ? 'YouTube Short' : 'Entertainment');
      const thumbFallback = videoId
        ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`
        : null;

      // Multi-client session isolation for direct youtube.com (distinct clientId per browser!)
      // Background playing tabs get distinct ext:<clientId>:bg:<tabId|videoId> slots so they NEVER overwrite active tab!
      const clientId = sanitizeText(body.clientId, 64) || 'legacy-yt';
      const rawTabId =
        typeof body.tabId === 'number' && Number.isFinite(body.tabId) && body.tabId >= 0
          ? String(Math.floor(body.tabId))
          : null;
      const browserName = sanitizeText(body.browserName, 40) || 'Browser';
      const browserKey = normalizeBrowserKey(typeof body.browserKey === 'string' ? body.browserKey : browserName);
      const windowFocused = body.windowFocused === true;
      const isBackgroundMedia = Boolean(body.isBackgroundMedia === true || (!windowFocused && liveStatus === 'watching'));
      const sessionKey =
        body.isBackgroundMedia === true
          ? `ext:${clientId}:bg:${rawTabId || videoId || 'media'}`
          : `ext:${clientId}`;
      const windowBounds = sanitizeWindowBounds(body.windowBounds);
      const seq = Number.isFinite(Number(body.seq)) ? Number(body.seq) : Date.now();

      const prevSessions = pruneStaleSessions(profile.active_sessions);
      const prevExt = prevSessions[sessionKey];
      let nextSessions = prevSessions;

      if (liveStatus === 'offline') {
        const shouldDelete =
          !body.ifVideoIdMatches ||
          !videoId ||
          !prevExt?.payload?.videoId ||
          prevExt.payload.videoId === videoId;
        if (shouldDelete) {
          delete nextSessions[sessionKey];
        }
        // Also clear any bg slot matching this tabId or videoId
        if (rawTabId) delete nextSessions[`ext:${clientId}:bg:${rawTabId}`];
        if (videoId) delete nextSessions[`ext:${clientId}:bg:${videoId}`];
      } else if ((liveStatus === 'watching' || liveStatus === 'paused') && videoId) {
        // When a video tab comes into foreground, remove any stale background slot for it!
        if (!isBackgroundMedia && rawTabId) {
          delete nextSessions[`ext:${clientId}:bg:${rawTabId}`];
        }
        if (!isBackgroundMedia && videoId) {
          delete nextSessions[`ext:${clientId}:bg:${videoId}`];
        }
        // If background media pauses, delete its bg slot cleanly!
        if (body.isBackgroundMedia === true && (liveStatus === 'paused' || body.isPlaying === false)) {
          delete nextSessions[sessionKey];
        } else {
        const rawPos = Number(body.positionSeconds ?? 0);
        const rawDur = Number(body.durationSeconds);
        const rawRate = Number(body.playbackRate ?? 1);
        const sessionStarted =
          typeof body.sessionStartedAt === 'string' && !Number.isNaN(Date.parse(body.sessionStartedAt))
            ? body.sessionStartedAt
            : nowIso;

        const ytPayload: CurrentlyWatchingPayload = {
          source: 'youtube_com',
          sourceBucket:
            effectiveClassification === 'study'
              ? 'yt_study'
              : effectiveClassification === 'shorts' || isShort
                ? 'yt_shorts'
                : 'yt_entertainment',
          classification: effectiveClassification,
          isShort,
          youtubeCategoryName: effectiveCategoryName,
          classificationReason: effectiveReason,
          domain: 'youtube.com',
          pageKey: `yt:${videoId}`,
          url: safeUrl,
          videoId,
          title: effectiveTitle,
          channelName: effectiveChannel,
          subjectName: effectiveCategoryName || (isShort ? 'Shorts' : 'YouTube'),
          playlistTitle: null,
          thumbnailUrl: thumbFallback,
          positionSeconds:
            Number.isFinite(rawPos) && rawPos >= 0 ? Math.min(86_400, Math.round(rawPos * 10) / 10) : 0,
          durationSeconds:
            Number.isFinite(rawDur) && rawDur > 0 ? Math.min(86_400, Math.round(rawDur)) : null,
          isPlaying: liveStatus === 'watching' && body.isPlaying !== false,
          playbackRate:
            Number.isFinite(rawRate) && rawRate >= 0.25 && rawRate <= 4 ? rawRate : 1,
          sessionStartedAt: sessionStarted,
          startedAt: sessionStarted,
          syncedAt: nowIso,
          clientId,
          browserName,
          browserKey,
        };

        const entry: ActiveSessionEntry = {
          sessionKey,
          clientId,
          source: 'youtube_com',
          browserName,
          browserKey,
          status: liveStatus,
          windowFocused: body.isBackgroundMedia === true ? false : windowFocused,
          isBackgroundMedia,
          windowBounds,
          backgroundMedia:
            body.isBackgroundMedia === true
              ? null
              : sanitizeIncomingBackgroundMedia(
                  body.backgroundMedia,
                  clientId,
                  browserName,
                  browserKey,
                  nowIso
                ),
          seq,
          lastFocusedAt: windowFocused && body.isBackgroundMedia !== true ? nowIso : prevExt?.lastFocusedAt ?? null,
          updatedAt: nowIso,
          payload: ytPayload,
        };
        nextSessions = upsertActiveSession(prevSessions, entry).map;
        }
      }

      if (!isFlushOnlyYt) {
        const resolvedYt = resolveVisibleSessions(nextSessions);
        const nextPrimary = resolvedYt.visibleSessions[0] ?? null;
        await Promise.all([
          supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              active_sessions: nextSessions,
              live_status: resolvedYt.primarySession ? resolvedYt.effectiveStatus : profile.live_status === 'offline' ? 'offline' : 'online',
              currently_watching: nextPrimary,
              device_online_at: nowIso,
              ext_last_connected_at: nowIso,
              ...(windowFocused || (liveStatus === 'watching' && ytIsPlaying)
                ? { last_active_at: nowIso, active_device_source: 'browser' }
                : {}),
            },
          }),
          broadcastPresenceUpdate(
            profile.id,
            buildBroadcastSnapshot(
              { ...profile, ext_last_connected_at: nowIso, device_online_at: nowIso, last_active_at: nowIso },
              nextSessions,
              computeEffectiveMobileState(profile),
              nowIso
            )
          ),
        ]);
      }

      // Accumulate 100% of direct youtube.com watch history with strict play-only integrity!
      if (videoId) {
        const studyDate = isValidDateKey(body.studyDate)
          ? body.studyDate
          : getClientTodayKey(Number(body.tzOffset) || -330);
        const rawDur = Number(body.durationSeconds);
        const durationSeconds =
          Number.isFinite(rawDur) && rawDur > 0 ? Math.min(86_400, Math.round(rawDur)) : null;

        const existingRows = await supabaseRest<YouTubeActivityLogRow[]>(
          `youtube_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&video_id=eq.${encodeURIComponent(videoId)}&select=id,seconds_watched,minutes_watched,duration_seconds,last_watched_at&limit=1`
        );
        const existingLog = existingRows[0];
        const secondsDelta = computeSafeStudySecondsDelta({
          rawDelta: body.secondsDelta,
          liveStatus: isFlushOnlyYt ? 'watching' : liveStatus,
          isVideoOrMedia: true,
          isPlaying: ytIsPlaying,
          mediaState: ytMediaState,
          lastWatchedAt: existingLog?.last_watched_at ?? null,
          nowMs,
        });

        if (existingLog) {
          const prevSecs = Math.max(existingLog.seconds_watched ?? 0, (existingLog.minutes_watched ?? 0) * 60);
          const nextSecs = prevSecs + secondsDelta;
          const nextMins = secondsToDisplayMinutes(nextSecs, existingLog.minutes_watched ?? 0);

          await supabaseRest(`youtube_activity_logs?id=eq.${encodeURIComponent(existingLog.id)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              title: effectiveTitle,
              channel_name: effectiveChannel,
              thumbnail_url: thumbFallback,
              url: safeUrl,
              is_short: isShort,
              classification: effectiveClassification,
              youtube_category_id: cls?.youtubeCategoryId ?? null,
              youtube_category_name: effectiveCategoryName,
              classification_reason: effectiveReason,
              seconds_watched: nextSecs,
              minutes_watched: nextMins,
              duration_seconds: durationSeconds ?? existingLog.duration_seconds,
              ...(secondsDelta > 0 || !isFlushOnlyYt ? { last_watched_at: nowIso } : {}),
            },
          });
        } else {
          const nextMins = secondsToDisplayMinutes(secondsDelta, 0);
          await supabaseRest('youtube_activity_logs', {
            method: 'POST',
            prefer: 'return=minimal',
            body: {
              profile_id: profile.id,
              study_date: studyDate,
              video_id: videoId,
              title: effectiveTitle,
              channel_name: effectiveChannel,
              thumbnail_url: thumbFallback,
              url: safeUrl,
              is_short: isShort,
              classification: effectiveClassification,
              youtube_category_id: cls?.youtubeCategoryId ?? null,
              youtube_category_name: effectiveCategoryName,
              classification_reason: effectiveReason,
              seconds_watched: secondsDelta,
              minutes_watched: nextMins,
              duration_seconds: durationSeconds,
              started_at: nowIso,
              last_watched_at: nowIso,
            },
          });
        }
      }

      res.status(200).json({
        ok: true,
        serverNow: nowIso,
        classification: effectiveClassification,
        youtubeCategoryName: effectiveCategoryName,
        classificationReason: effectiveReason,
      });
      return;
    }

    // ── POST ?action=ext-browser-heartbeat (Generalized MV3 Browser Monitor) ──
    if (action === 'ext-browser-heartbeat') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=ext-browser-heartbeat.');
        return;
      }
      const rawToken = extractExtensionToken(req);
      if (!rawToken) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Valid extension sync token required.');
        return;
      }
      const profile = await getProfileByExtensionToken(rawToken);
      if (!profile) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Sync token is invalid or has been revoked.');
        return;
      }

      const nowIso = new Date().toISOString();
      const body = parseJsonBody(req);
      const eventType = typeof body.eventType === 'string' ? body.eventType : 'page';
      const clientId = sanitizeText(body.clientId, 64) || 'legacy-br';
      const sessionKey = `ext:${clientId}`;
      const browserName = sanitizeText(body.browserName, 40) || 'Browser';
      const browserKey = normalizeBrowserKey(typeof body.browserKey === 'string' ? body.browserKey : browserName);
      const windowFocused = body.windowFocused !== undefined ? body.windowFocused === true : true;
      const windowBounds = sanitizeWindowBounds(body.windowBounds);
      const seq = Number.isFinite(Number(body.seq)) ? Number(body.seq) : Date.now();

      // Lightweight keep-alive ping (updates device reachability & drops focus cleanly if unfocused!)
      if (!profile.monitoring_enabled || eventType === 'keep_alive') {
        const prevMap = pruneStaleSessions(profile.active_sessions);
        const bgUpdate = Array.isArray(body.backgroundMedia)
          ? sanitizeIncomingBackgroundMedia(body.backgroundMedia, clientId, browserName, browserKey, nowIso)
          : null;
        if (eventType === 'keep_alive' && prevMap[sessionKey]) {
          prevMap[sessionKey] = {
            ...prevMap[sessionKey],
            ...(body.windowFocused === false ? { windowFocused: false } : {}),
            ...(bgUpdate !== null ? { backgroundMedia: bgUpdate } : {}),
          };
        }
        const resolvedKeep = resolveVisibleSessions(prevMap);
        const needsPatchSessions = eventType === 'keep_alive' && (body.windowFocused === false || bgUpdate !== null) && Boolean(prevMap[sessionKey]);
        await Promise.all([
          supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              ext_last_connected_at: nowIso,
              device_online_at: nowIso,
              ...(needsPatchSessions ? { active_sessions: prevMap } : {}),
              ...(!resolvedKeep.primarySession && profile.live_status === 'offline' ? { live_status: 'online' } : {}),
            },
          }),
          ...(needsPatchSessions
            ? [
                broadcastPresenceUpdate(
                  profile.id,
                  buildBroadcastSnapshot(
                    { ...profile, ext_last_connected_at: nowIso, device_online_at: nowIso },
                    prevMap,
                    computeEffectiveMobileState(profile),
                    nowIso
                  )
                ),
              ]
            : []),
        ]);
        res.status(200).json({
          ok: true,
          skipped: !profile.monitoring_enabled,
          keepAlive: eventType === 'keep_alive',
          serverNow: nowIso,
        });
        return;
      }

      // Fast non-flicker secondsDelta flush for a previous tab without wiping active_sessions
      if (body.flushOnly === true) {
        const rawUrlFlush = typeof body.url === 'string' ? body.url : '';
        const rawTitleFlush = sanitizeText(body.title, 200) ?? '';
        const flushMeta =
          body.contextMeta && typeof body.contextMeta === 'object'
            ? (body.contextMeta as Partial<BrowserActivityContextMeta>)
            : undefined;
        const clsFlush = classifyBrowserSite({
          url: rawUrlFlush,
          title: rawTitleFlush,
          contextMeta: flushMeta,
        });
        const nowFlushMs = Date.parse(nowIso);
        const flushHasVideo = Boolean(
          body.hasVideoElement === true ||
            flushMeta?.hasVideoElement === true ||
            clsFlush.contextMeta.videoId
        );
        const flushIsPlaying =
          typeof body.isPlaying === 'boolean'
            ? body.isPlaying
            : typeof flushMeta?.isPlaying === 'boolean'
              ? flushMeta.isPlaying
              : undefined;
        const flushMediaState =
          typeof body.mediaState === 'string'
            ? body.mediaState
            : typeof flushMeta?.mediaState === 'string'
              ? flushMeta.mediaState
              : null;
        if (!clsFlush.excluded) {
          const studyDate = isValidDateKey(body.studyDate)
            ? body.studyDate
            : getClientTodayKey(Number(body.tzOffset) || -330);
          const existingRows = await supabaseRest<BrowserActivityLogRow[]>(
            `browser_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&page_key=eq.${encodeURIComponent(clsFlush.pageKey)}&select=id,seconds_watched,minutes_watched,context_meta,last_watched_at&limit=1`
          );
          const existingLog = existingRows[0];
          const secondsDelta = computeSafeStudySecondsDelta({
            rawDelta: body.secondsDelta,
            liveStatus: 'watching',
            hasVideoElement: flushHasVideo,
            isVideoOrMedia: flushHasVideo,
            isPlaying: flushIsPlaying,
            mediaState: flushMediaState,
            isIdle: body.isIdle === true,
            lastWatchedAt: existingLog?.last_watched_at ?? null,
            nowMs: nowFlushMs,
          });
          if (secondsDelta > 0) {
            if (existingLog) {
              const prevSecs = Math.max(existingLog.seconds_watched ?? 0, (existingLog.minutes_watched ?? 0) * 60);
              const nextSecs = prevSecs + secondsDelta;
              await supabaseRest(`browser_activity_logs?id=eq.${encodeURIComponent(existingLog.id)}`, {
                method: 'PATCH',
                prefer: 'return=minimal',
                body: {
                  seconds_watched: nextSecs,
                  minutes_watched: secondsToDisplayMinutes(nextSecs, existingLog.minutes_watched ?? 0),
                  last_watched_at: nowIso,
                },
              });
            } else {
              await supabaseRest('browser_activity_logs', {
                method: 'POST',
                prefer: 'return=minimal',
                body: {
                  profile_id: profile.id,
                  study_date: studyDate,
                  page_key: clsFlush.pageKey,
                  domain: clsFlush.domain,
                  source_bucket: clsFlush.sourceBucket,
                  classification: clsFlush.classification,
                  title: clsFlush.safeTitle,
                  url: clsFlush.sanitizedUrl,
                  context_meta: clsFlush.contextMeta,
                  seconds_watched: secondsDelta,
                  minutes_watched: secondsToDisplayMinutes(secondsDelta, 0),
                  started_at: nowIso,
                  last_watched_at: nowIso,
                },
              });
            }
          }
        }
        res.status(200).json({ ok: true, flushedOnly: true, serverNow: nowIso });
        return;
      }

      const rawStatus = typeof body.liveStatus === 'string' ? body.liveStatus : 'active';
      const liveStatus: LiveStatus =
        rawStatus === 'offline'
          ? 'offline'
          : rawStatus === 'away' || rawStatus === 'idle'
            ? 'away'
            : rawStatus === 'online'
              ? 'online'
              : rawStatus === 'paused'
                ? 'paused'
                : 'watching';

      const rawUrl = typeof body.url === 'string' ? body.url : '';
      const rawTitle = sanitizeText(body.title, 200) ?? '';
      const incomingMeta =
        body.contextMeta && typeof body.contextMeta === 'object'
          ? (body.contextMeta as Partial<BrowserActivityContextMeta>)
          : undefined;

      const cls = classifyBrowserSite({
        url: rawUrl,
        title: rawTitle,
        contextMeta: incomingMeta,
      });

      // Server-side privacy/self-exclusion double check — still keep device_online_at fresh!
      if (cls.excluded) {
        const prevMap = pruneStaleSessions(profile.active_sessions);
        if (prevMap[sessionKey] && windowFocused) {
          // User switched THIS browser to an excluded tab (Gmail / Hub), so clear this browser's stale card!
          delete prevMap[sessionKey];
        } else if (prevMap[sessionKey]) {
          prevMap[sessionKey] = { ...prevMap[sessionKey], windowFocused: false };
        }
        const resolvedEx = resolveVisibleSessions(prevMap);
        await Promise.all([
          supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              active_sessions: prevMap,
              currently_watching: resolvedEx.visibleSessions[0] ?? null,
              live_status: resolvedEx.primarySession ? resolvedEx.effectiveStatus : 'online',
              ext_last_connected_at: nowIso,
              device_online_at: nowIso,
            },
          }),
          broadcastPresenceUpdate(
            profile.id,
            buildBroadcastSnapshot(
              {
                ...profile,
                live_status: resolvedEx.primarySession ? resolvedEx.effectiveStatus : 'online',
                ext_last_connected_at: nowIso,
                device_online_at: nowIso,
              },
              prevMap,
              computeEffectiveMobileState(profile),
              nowIso
            )
          ),
        ]);
        res.status(200).json({
          ok: true,
          excluded: true,
          reason: cls.excludeReason,
          serverNow: nowIso,
        });
        return;
      }

      const prevSessions = pruneStaleSessions(profile.active_sessions);
      const prevExt = prevSessions[sessionKey];
      let nextSessions = prevSessions;

      if (liveStatus === 'offline' || liveStatus === 'online') {
        const matchesPage =
          body.ifPageKeyMatches !== true ||
          !prevExt?.payload?.pageKey ||
          prevExt.payload.pageKey === cls.pageKey;
        if (matchesPage) {
          delete nextSessions[sessionKey];
        }
      } else if (liveStatus === 'away') {
        if (prevExt) {
          nextSessions[sessionKey] = {
            ...prevExt,
            windowFocused: false,
            windowBounds: windowBounds ?? prevExt.windowBounds,
            status: prevExt.payload?.isPlaying && prevExt.isBackgroundMedia ? prevExt.status : 'away',
            updatedAt: nowIso,
          };
        }
      } else {
        const sessionStarted =
          typeof body.sessionStartedAt === 'string' && !Number.isNaN(Date.parse(body.sessionStartedAt))
            ? body.sessionStartedAt
            : nowIso;
        const pos = cls.contextMeta.positionSeconds ?? 0;
        const dur = cls.contextMeta.durationSeconds ?? null;
        const rate = cls.contextMeta.playbackRate ?? 1;
        const isPlaying =
          cls.contextMeta.videoId
            ? liveStatus === 'watching' && cls.contextMeta.isPlaying !== false
            : liveStatus === 'watching';
        const isBackgroundMedia = Boolean(
          body.isBackgroundMedia === true ||
            (Boolean(cls.contextMeta.videoId) && !windowFocused && isPlaying)
        );

        const brPayload: CurrentlyWatchingPayload = {
          source: 'browser',
          sourceBucket: cls.sourceBucket,
          classification: cls.classification,
          isShort: false,
          youtubeCategoryName: null,
          classificationReason: cls.contextMeta.section || cls.sourceBucket,
          domain: cls.domain,
          pageKey: cls.pageKey,
          contextMeta: cls.contextMeta,
          url: cls.sanitizedUrl,
          videoId: cls.contextMeta.videoId ?? '',
          title: cls.safeTitle,
          channelName: cls.contextMeta.courseName || cls.contextMeta.repo || cls.domain,
          subjectName: cls.contextMeta.section || cls.domain,
          playlistTitle: null,
          thumbnailUrl: cls.contextMeta.thumbnailUrl ?? null,
          positionSeconds: pos,
          durationSeconds: dur,
          isPlaying,
          playbackRate: rate,
          sessionStartedAt: sessionStarted,
          startedAt: sessionStarted,
          syncedAt: nowIso,
          clientId,
          browserName,
          browserKey,
        };

        const entry: ActiveSessionEntry = {
          sessionKey,
          clientId,
          source: 'browser',
          browserName,
          browserKey,
          status: liveStatus,
          windowFocused,
          isBackgroundMedia,
          windowBounds: windowBounds ?? prevExt?.windowBounds ?? null,
          backgroundMedia: sanitizeIncomingBackgroundMedia(
            body.backgroundMedia,
            clientId,
            browserName,
            browserKey,
            nowIso
          ),
          seq,
          lastFocusedAt: windowFocused ? nowIso : prevExt?.lastFocusedAt ?? null,
          updatedAt: nowIso,
          payload: brPayload,
        };
        nextSessions = upsertActiveSession(prevSessions, entry).map;
      }

      const resolvedBr = resolveVisibleSessions(nextSessions);
      const nextPrimary = resolvedBr.visibleSessions[0] ?? null;
      const nextStatus: LiveStatus = resolvedBr.primarySession
        ? resolvedBr.effectiveStatus
        : liveStatus === 'away'
          ? 'away'
          : 'online';

      await Promise.all([
        supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            active_sessions: nextSessions,
            live_status: nextStatus,
            currently_watching: nextPrimary,
            device_online_at: nowIso,
            ext_last_connected_at: nowIso,
            ...(windowFocused && (liveStatus === 'watching' || liveStatus === 'paused')
              ? { last_active_at: nowIso, active_device_source: 'browser' }
              : {}),
          },
        }),
        broadcastPresenceUpdate(
          profile.id,
          buildBroadcastSnapshot(
            { ...profile, ext_last_connected_at: nowIso, device_online_at: nowIso, last_active_at: windowFocused ? nowIso : profile.last_active_at },
            nextSessions,
            computeEffectiveMobileState(profile),
            nowIso
          )
        ),
      ]);

      // Accumulate active watch time in browser_activity_logs with strict play-only integrity!
      const studyDate = isValidDateKey(body.studyDate)
        ? body.studyDate
        : getClientTodayKey(Number(body.tzOffset) || -330);
      const brHasVideo = Boolean(
        body.hasVideoElement === true ||
          cls.contextMeta.hasVideoElement === true ||
          cls.contextMeta.videoId
      );
      const brIsPlaying =
        typeof body.isPlaying === 'boolean'
          ? body.isPlaying
          : typeof cls.contextMeta.isPlaying === 'boolean'
            ? cls.contextMeta.isPlaying
            : liveStatus === 'watching';
      const brMediaState =
        typeof body.mediaState === 'string'
          ? body.mediaState
          : typeof cls.contextMeta.mediaState === 'string'
            ? cls.contextMeta.mediaState
            : null;
      const nowBrMs = Date.parse(nowIso);

      const existingRows = await supabaseRest<BrowserActivityLogRow[]>(
        `browser_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&page_key=eq.${encodeURIComponent(cls.pageKey)}&select=id,seconds_watched,minutes_watched,context_meta,last_watched_at&limit=1`
      );
      const existingLog = existingRows[0];
      const secondsDelta = computeSafeStudySecondsDelta({
        rawDelta: body.secondsDelta,
        liveStatus,
        hasVideoElement: brHasVideo,
        isVideoOrMedia: brHasVideo,
        isPlaying: brIsPlaying,
        mediaState: brMediaState,
        isIdle: body.isIdle === true,
        lastWatchedAt: existingLog?.last_watched_at ?? null,
        nowMs: nowBrMs,
      });

      if (existingLog) {
        const prevSecs = Math.max(existingLog.seconds_watched ?? 0, (existingLog.minutes_watched ?? 0) * 60);
        const nextSecs = prevSecs + secondsDelta;
        const nextMins = secondsToDisplayMinutes(nextSecs, existingLog.minutes_watched ?? 0);

        await supabaseRest(`browser_activity_logs?id=eq.${encodeURIComponent(existingLog.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            domain: cls.domain,
            source_bucket: cls.sourceBucket,
            classification: cls.classification,
            title: cls.safeTitle,
            url: cls.sanitizedUrl,
            context_meta: { ...(existingLog.context_meta ?? {}), ...cls.contextMeta },
            seconds_watched: nextSecs,
            minutes_watched: nextMins,
            ...(secondsDelta > 0 ? { last_watched_at: nowIso } : {}),
          },
        });
      } else {
        const nextMins = secondsToDisplayMinutes(secondsDelta, 0);
        await supabaseRest('browser_activity_logs', {
          method: 'POST',
          prefer: 'return=minimal',
          body: {
            profile_id: profile.id,
            study_date: studyDate,
            page_key: cls.pageKey,
            domain: cls.domain,
            source_bucket: cls.sourceBucket,
            classification: cls.classification,
            title: cls.safeTitle,
            url: cls.sanitizedUrl,
            context_meta: cls.contextMeta,
            seconds_watched: secondsDelta,
            minutes_watched: nextMins,
            started_at: nowIso,
            last_watched_at: nowIso,
          },
        });
      }

      res.status(200).json({
        ok: true,
        serverNow: nowIso,
        sourceBucket: cls.sourceBucket,
        classification: cls.classification,
        pageKey: cls.pageKey,
        title: cls.safeTitle,
      });
      return;
    }

    // ── POST ?action=desktop-heartbeat (Ubuntu Desktop Companion Agent) ──────
    if (action === 'desktop-heartbeat') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=desktop-heartbeat.');
        return;
      }
      const rawToken = extractExtensionToken(req);
      if (!rawToken) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Valid sync token required.');
        return;
      }
      const profile = await getProfileByExtensionToken(rawToken);
      if (!profile) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Sync token is invalid or has been revoked.');
        return;
      }

      const nowIso = new Date().toISOString();
      const body = parseJsonBody(req);
      const eventType = typeof body.eventType === 'string' ? body.eventType : 'window';
      const rawStatus = typeof body.liveStatus === 'string' ? body.liveStatus : 'active';
      const visibleWindows = sanitizeOsVisibleWindows(body.visibleWindows);
      const focusedWin = visibleWindows?.find((w) => w.focused) ?? null;
      const focusedBrowserKey = focusedWin
        ? focusedWin.browserKey || normalizeBrowserKey(focusedWin.wmClass)
        : normalizeBrowserKey(typeof body.appClass === 'string' ? body.appClass : null);
      const desktopSeq = Number.isFinite(Number(body.seq)) ? Number(body.seq) : Date.now();
      const prevSessions = pruneStaleSessions(profile.active_sessions);
      const prevDesktop = prevSessions.desktop;

      if (!profile.monitoring_enabled) {
        await supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { desktop_last_connected_at: nowIso, device_online_at: nowIso },
        });
        res.status(200).json({ ok: true, skipped: true, serverNow: nowIso });
        return;
      }

      if (eventType === 'offline' || rawStatus === 'offline') {
        delete prevSessions.desktop;
        const resolvedOff = resolveVisibleSessions(prevSessions);
        const extMs = profile.ext_last_connected_at ? Date.parse(profile.ext_last_connected_at) : 0;
        const extRecentlyAlive = extMs > 0 && Date.now() - extMs <= 45_000;
        await Promise.all([
          supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              active_sessions: prevSessions,
              desktop_last_connected_at: nowIso,
              currently_watching: resolvedOff.visibleSessions[0] ?? null,
              live_status: resolvedOff.primarySession
                ? resolvedOff.effectiveStatus
                : extRecentlyAlive
                  ? 'online'
                  : 'offline',
              ...(!resolvedOff.primarySession && !extRecentlyAlive ? { last_active_at: nowIso } : {}),
            },
          }),
          broadcastPresenceUpdate(
            profile.id,
            buildBroadcastSnapshot(
              { ...profile, desktop_last_connected_at: nowIso },
              prevSessions,
              computeEffectiveMobileState(profile),
              nowIso
            )
          ),
        ]);
        res.status(200).json({ ok: true, offline: true, serverNow: nowIso });
        return;
      }

      if (body.flushOnly === true) {
        const clsFlush = classifyDesktopApp({
          appClass: typeof body.appClass === 'string' ? body.appClass : null,
          appName: typeof body.appName === 'string' ? body.appName : null,
          windowTitle: typeof body.windowTitle === 'string' ? body.windowTitle : null,
        });
        const nowDeskMs = Date.parse(nowIso);
        if (clsFlush.action === 'track') {
          const studyDate = isValidDateKey(body.studyDate)
            ? body.studyDate
            : getClientTodayKey(Number(body.tzOffset) || -330);
          const existingRows = await supabaseRest<BrowserActivityLogRow[]>(
            `browser_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&page_key=eq.${encodeURIComponent(clsFlush.pageKey)}&select=id,seconds_watched,minutes_watched,last_watched_at&limit=1`
          );
          const existingLog = existingRows[0];
          const secondsDelta = computeSafeStudySecondsDelta({
            rawDelta: body.secondsDelta,
            liveStatus: rawStatus,
            isIdle: body.isIdle === true,
            lastWatchedAt: existingLog?.last_watched_at ?? null,
            nowMs: nowDeskMs,
          });
          if (secondsDelta > 0) {
            if (existingLog) {
              const prevSecs = Math.max(existingLog.seconds_watched ?? 0, (existingLog.minutes_watched ?? 0) * 60);
              const nextSecs = prevSecs + secondsDelta;
              await supabaseRest(`browser_activity_logs?id=eq.${encodeURIComponent(existingLog.id)}`, {
                method: 'PATCH',
                prefer: 'return=minimal',
                body: {
                  seconds_watched: nextSecs,
                  minutes_watched: secondsToDisplayMinutes(nextSecs, existingLog.minutes_watched ?? 0),
                  last_watched_at: nowIso,
                },
              });
            } else {
              await supabaseRest('browser_activity_logs', {
                method: 'POST',
                prefer: 'return=minimal',
                body: {
                  profile_id: profile.id,
                  study_date: studyDate,
                  page_key: clsFlush.pageKey,
                  domain: clsFlush.appKey,
                  source_bucket: clsFlush.sourceBucket,
                  classification: clsFlush.classification,
                  title: clsFlush.safeTitle,
                  url: null,
                  context_meta: clsFlush.contextMeta,
                  seconds_watched: secondsDelta,
                  minutes_watched: secondsToDisplayMinutes(secondsDelta, 0),
                  started_at: nowIso,
                  last_watched_at: nowIso,
                },
              });
            }
          }
        }
        res.status(200).json({ ok: true, flushedOnly: true, serverNow: nowIso });
        return;
      }

      if (eventType === 'keep_alive' || eventType === 'away' || rawStatus === 'away' || rawStatus === 'idle') {
        const isAway = eventType === 'away' || rawStatus === 'away' || rawStatus === 'idle';
        // Keep previous native desktop payload ONLY if that native window is STILL visibly tiled on screen!
        const prevAppClass = prevDesktop?.payload?.contextMeta?.appClass ?? '';
        const prevDesktopStillVisible = Boolean(
          prevDesktop?.payload &&
            visibleWindows &&
            visibleWindows.some(
              (w) =>
                !w.browserKey &&
                !normalizeBrowserKey(w.wmClass) &&
                (!prevAppClass || w.wmClass.toLowerCase() === prevAppClass.toLowerCase())
            )
        );
        prevSessions.desktop = {
          sessionKey: 'desktop',
          clientId: 'desktop',
          source: 'desktop',
          browserName: prevDesktop?.browserName ?? null,
          browserKey: null,
          status: isAway ? 'away' : prevDesktopStillVisible ? 'watching' : 'online',
          windowFocused: false,
          visibleWindows: visibleWindows ?? prevDesktop?.visibleWindows ?? null,
          focusedAppClass: focusedWin?.wmClass ?? null,
          focusedBrowserKey,
          seq: desktopSeq,
          lastFocusedAt: prevDesktop?.lastFocusedAt ?? null,
          updatedAt: nowIso,
          payload: prevDesktopStillVisible ? prevDesktop!.payload : null,
        };
        const resolvedKeep = resolveVisibleSessions(prevSessions);
        // Desktop keep_alive / browser-owned arbitration broadcast: pass explicit live_status so
        // empty visibleSessions honestly reports 'online' / 'away', NOT 'offline'!
        const effectiveArbStatus = resolvedKeep.primarySession
          ? resolvedKeep.effectiveStatus
          : isAway
            ? 'away'
            : 'online';
        await Promise.all([
          supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              active_sessions: prevSessions,
              desktop_last_connected_at: nowIso,
              device_online_at: nowIso,
              currently_watching: resolvedKeep.visibleSessions[0] ?? null,
              live_status: effectiveArbStatus,
            },
          }),
          broadcastPresenceUpdate(
            profile.id,
            buildBroadcastSnapshot(
              { ...profile, live_status: effectiveArbStatus, desktop_last_connected_at: nowIso, device_online_at: nowIso },
              prevSessions,
              computeEffectiveMobileState(profile),
              nowIso
            )
          ),
        ]);
        res.status(200).json({
          ok: true,
          keepAlive: true,
          status: isAway ? 'away' : 'online',
          serverNow: nowIso,
        });
        return;
      }

      const cls = classifyDesktopApp({
        appClass: typeof body.appClass === 'string' ? body.appClass : null,
        appName: typeof body.appName === 'string' ? body.appName : null,
        windowTitle: typeof body.windowTitle === 'string' ? body.windowTitle : null,
      });

      if (cls.action === 'keep_alive' || cls.action === 'skip') {
        const prevAppClass = prevDesktop?.payload?.contextMeta?.appClass ?? '';
        const prevDesktopStillVisible = Boolean(
          prevDesktop?.payload &&
            visibleWindows &&
            visibleWindows.some(
              (w) =>
                !w.browserKey &&
                !normalizeBrowserKey(w.wmClass) &&
                (!prevAppClass || w.wmClass.toLowerCase() === prevAppClass.toLowerCase())
            )
        );
        prevSessions.desktop = {
          sessionKey: 'desktop',
          clientId: 'desktop',
          source: 'desktop',
          browserName: prevDesktop?.browserName ?? null,
          browserKey: null,
          status: prevDesktopStillVisible ? 'watching' : 'online',
          windowFocused: false,
          visibleWindows: visibleWindows ?? prevDesktop?.visibleWindows ?? null,
          focusedAppClass: focusedWin?.wmClass ?? (typeof body.appClass === 'string' ? body.appClass : null),
          focusedBrowserKey,
          seq: desktopSeq,
          lastFocusedAt: prevDesktop?.lastFocusedAt ?? null,
          updatedAt: nowIso,
          payload: prevDesktopStillVisible ? prevDesktop!.payload : null,
        };
        const resolvedArb = resolveVisibleSessions(prevSessions);
        const resolvedArbStatus = resolvedArb.primarySession ? resolvedArb.effectiveStatus : 'online';
        await Promise.all([
          supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              active_sessions: prevSessions,
              desktop_last_connected_at: nowIso,
              device_online_at: nowIso,
              currently_watching: resolvedArb.visibleSessions[0] ?? null,
              live_status: resolvedArbStatus,
            },
          }),
          broadcastPresenceUpdate(
            profile.id,
            buildBroadcastSnapshot(
              { ...profile, live_status: resolvedArbStatus, desktop_last_connected_at: nowIso, device_online_at: nowIso },
              prevSessions,
              computeEffectiveMobileState(profile),
              nowIso
            )
          ),
        ]);
        res.status(200).json({
          ok: true,
          arbitrated: cls.action,
          reason: cls.reason,
          serverNow: nowIso,
        });
        return;
      }

      const sessionStarted =
        typeof body.sessionStartedAt === 'string' && !Number.isNaN(Date.parse(body.sessionStartedAt))
          ? body.sessionStartedAt
          : nowIso;
      const currentlyWatching: CurrentlyWatchingPayload = {
        source: 'desktop',
        sourceBucket: cls.sourceBucket,
        classification: cls.classification,
        isShort: false,
        youtubeCategoryName: null,
        classificationReason: cls.contextMeta.section || cls.appLabel,
        domain: cls.appKey,
        pageKey: cls.pageKey,
        contextMeta: cls.contextMeta,
        url: null,
        videoId: '',
        title: cls.safeTitle,
        channelName: cls.appLabel,
        subjectName: cls.contextMeta.section || cls.appLabel,
        playlistTitle: null,
        thumbnailUrl: null,
        positionSeconds: 0,
        durationSeconds: null,
        isPlaying: true,
        playbackRate: 1,
        sessionStartedAt: sessionStarted,
        startedAt: sessionStarted,
        syncedAt: nowIso,
        clientId: 'desktop',
        browserName: cls.appLabel,
      };

      const desktopEntry: ActiveSessionEntry = {
        sessionKey: 'desktop',
        clientId: 'desktop',
        source: 'desktop',
        browserName: cls.appLabel,
        browserKey: null,
        status: 'watching',
        windowFocused: true,
        visibleWindows: visibleWindows ?? prevDesktop?.visibleWindows ?? null,
        focusedAppClass: cls.contextMeta.appClass ?? focusedWin?.wmClass ?? null,
        focusedBrowserKey: null,
        seq: desktopSeq,
        lastFocusedAt: nowIso,
        updatedAt: nowIso,
        payload: currentlyWatching,
      };
      const nextSessions = upsertActiveSession(prevSessions, desktopEntry).map;
      const resolvedDesk = resolveVisibleSessions(nextSessions);

      await Promise.all([
        supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            active_sessions: nextSessions,
            live_status: resolvedDesk.primarySession ? resolvedDesk.effectiveStatus : 'watching',
            currently_watching: resolvedDesk.visibleSessions[0] ?? currentlyWatching,
            active_device_source: 'desktop',
            last_active_at: nowIso,
            device_online_at: nowIso,
            desktop_last_connected_at: nowIso,
          },
        }),
        broadcastPresenceUpdate(
          profile.id,
          buildBroadcastSnapshot(
            { ...profile, desktop_last_connected_at: nowIso, device_online_at: nowIso, last_active_at: nowIso },
            nextSessions,
            computeEffectiveMobileState(profile),
            nowIso
          )
        ),
      ]);

      const studyDate = isValidDateKey(body.studyDate)
        ? body.studyDate
        : getClientTodayKey(Number(body.tzOffset) || -330);
      const nowDeskMainMs = Date.parse(nowIso);

      const existingRows = await supabaseRest<BrowserActivityLogRow[]>(
        `browser_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&page_key=eq.${encodeURIComponent(cls.pageKey)}&select=id,seconds_watched,minutes_watched,context_meta,last_watched_at&limit=1`
      );
      const existingLog = existingRows[0];
      const secondsDelta = computeSafeStudySecondsDelta({
        rawDelta: body.secondsDelta,
        liveStatus: rawStatus,
        isIdle: body.isIdle === true,
        lastWatchedAt: existingLog?.last_watched_at ?? null,
        nowMs: nowDeskMainMs,
      });

      if (existingLog) {
        const prevSecs = Math.max(existingLog.seconds_watched ?? 0, (existingLog.minutes_watched ?? 0) * 60);
        const nextSecs = prevSecs + secondsDelta;
        const nextMins = secondsToDisplayMinutes(nextSecs, existingLog.minutes_watched ?? 0);

        await supabaseRest(`browser_activity_logs?id=eq.${encodeURIComponent(existingLog.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            domain: cls.appKey,
            source_bucket: cls.sourceBucket,
            classification: cls.classification,
            title: cls.safeTitle,
            url: null,
            context_meta: { ...(existingLog.context_meta ?? {}), ...cls.contextMeta },
            seconds_watched: nextSecs,
            minutes_watched: nextMins,
            ...(secondsDelta > 0 ? { last_watched_at: nowIso } : {}),
          },
        });
      } else {
        const nextMins = secondsToDisplayMinutes(secondsDelta, 0);
        await supabaseRest('browser_activity_logs', {
          method: 'POST',
          prefer: 'return=minimal',
          body: {
            profile_id: profile.id,
            study_date: studyDate,
            page_key: cls.pageKey,
            domain: cls.appKey,
            source_bucket: cls.sourceBucket,
            classification: cls.classification,
            title: cls.safeTitle,
            url: null,
            context_meta: cls.contextMeta,
            seconds_watched: secondsDelta,
            minutes_watched: nextMins,
            started_at: nowIso,
            last_watched_at: nowIso,
          },
        });
      }

      res.status(200).json({
        ok: true,
        serverNow: nowIso,
        sourceBucket: cls.sourceBucket,
        classification: cls.classification,
        appLabel: cls.appLabel,
        pageKey: cls.pageKey,
        title: cls.safeTitle,
      });
      return;
    }

    // ── POST ?action=mobile-heartbeat (Native Android Kotlin Companion APK) ───
    if (action === 'mobile-heartbeat') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=mobile-heartbeat.');
        return;
      }
      const rawToken = extractExtensionToken(req);
      if (!rawToken) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Valid sync token required.');
        return;
      }
      const profile = await getProfileByExtensionToken(rawToken);
      if (!profile) {
        sendJsonError(res, 401, 'INVALID_EXT_TOKEN', 'Sync token is invalid or has been revoked.');
        return;
      }

      const nowIso = new Date().toISOString();
      const body = parseJsonBody(req);
      if (!profile.monitoring_enabled) {
        await supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { mobile_last_connected_at: nowIso },
        });
        res.status(200).json({ ok: true, skipped: true, serverNow: nowIso });
        return;
      }

      const screenOn = body.screenOn !== false;
      const rawPackageName = sanitizeText(body.packageName, 120);
      const isSensitivePkg = isSensitiveMobilePackage(rawPackageName);
      const packageName = isSensitivePkg ? null : rawPackageName;
      const rawAppName = isSensitivePkg ? 'Private App' : sanitizeText(body.appName, 80);
      const isLauncher = !isSensitivePkg && isHomeLauncherPackage(packageName, rawAppName);
      const appCls = isSensitivePkg
        ? { sourceBucket: 'mobile_other' as const, classification: 'other' as const, appCategory: 'Private', safeLabel: 'Private App' }
        : isLauncher
          ? { sourceBucket: 'mobile_other' as const, classification: 'other' as const, appCategory: 'Idle', safeLabel: 'Home Screen' }
          : classifyMobileApp({
              packageName,
              appName: rawAppName,
            });

      const callObj =
        body.callState && typeof body.callState === 'object'
          ? (body.callState as Record<string, unknown>)
          : null;
      const parsedCall =
        callObj && callObj.active === true
          ? classifyCallState({
              packageName: typeof callObj.packageName === 'string' ? callObj.packageName : packageName,
              textHint: typeof callObj.textHint === 'string' ? callObj.textHint : null,
              explicitType: typeof callObj.type === 'string' ? callObj.type : null,
              explicitApp: typeof callObj.app === 'string' ? callObj.app : null,
            })
          : null;

      const rawIncognitoOpen = body.incognitoOpen === true;
      const incognitoPackages = sanitizeIncognitoPackages(body.incognitoPackages);
      const isPrivateWindowRaw = body.isPrivateWindow === true;
      if (isPrivateWindowRaw && packageName && isBrowserPackage(packageName)) {
        const lowPkg = packageName.toLowerCase();
        if (!incognitoPackages.includes(lowPkg)) incognitoPackages.push(lowPkg);
      }
      const fgIsIncognitoScrubbed =
        !isSensitivePkg &&
        !isLauncher &&
        (isPrivateWindowRaw ||
          shouldScrubBrowserForIncognito(packageName, rawIncognitoOpen, incognitoPackages, isPrivateWindowRaw));
      const incognitoOpen = rawIncognitoOpen || incognitoPackages.length > 0 || fgIsIncognitoScrubbed;

      const mediaObj =
        !fgIsIncognitoScrubbed && body.media && typeof body.media === 'object'
          ? (body.media as Record<string, unknown>)
          : null;
      const activeMediaTitle = mediaObj ? cleanMediaTitle(typeof mediaObj.title === 'string' ? mediaObj.title : null) : '';
      const activeMediaApp = mediaObj ? sanitizeText(mediaObj.app, 60) : null;
      const activeMediaChannel = mediaObj ? cleanChannelName(typeof mediaObj.channelName === 'string' ? mediaObj.channelName : null) : null;
      const activeMediaVideoId =
        mediaObj && typeof mediaObj.videoId === 'string' && /^[a-zA-Z0-9_-]{6,20}$/.test(mediaObj.videoId.trim())
          ? mediaObj.videoId.trim()
          : null;
      const activeMediaIsShort = Boolean(mediaObj && mediaObj.isShort === true);
      const activeMediaIsPlaying = mediaObj && typeof mediaObj.isPlaying === 'boolean' ? mediaObj.isPlaying : true;
      const rawPos = mediaObj ? Number(mediaObj.positionSeconds) : NaN;
      const activeMediaPos = Number.isFinite(rawPos) && rawPos >= 0 ? Math.min(86_400, Math.round(rawPos)) : null;
      const rawDur = mediaObj ? Number(mediaObj.durationSeconds) : NaN;
      const activeMediaDur = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(86_400, Math.round(rawDur)) : null;
      const rawRate = mediaObj ? Number(mediaObj.playbackRate) : NaN;
      const activeMediaRate =
        Number.isFinite(rawRate) && rawRate >= 0.25 && rawRate <= 4 ? rawRate : 1;
      const nowEpochMs = Date.now();
      const rawSampledMs = mediaObj ? Number(mediaObj.positionSampledAtMs) : NaN;
      const positionUpdatedAt =
        Number.isFinite(rawSampledMs) && Math.abs(nowEpochMs - rawSampledMs) <= 10 * 60 * 1000
          ? Math.round(rawSampledMs)
          : nowEpochMs;

      // STRICT FAIL-CLOSED: scrub browserDomain & browserUrl BEFORE classifier/resolver/DB/broadcast!
      const rawBrowserDomain = fgIsIncognitoScrubbed ? '' : sanitizeText(body.browserDomain, 120);
      const rawBrowserUrl = fgIsIncognitoScrubbed ? '' : sanitizeText(body.browserUrl, 400);
      const sanitizedBrowser =
        !isSensitivePkg && !isLauncher && !fgIsIncognitoScrubbed
          ? sanitizeMobileBrowserUrl(rawBrowserUrl, rawBrowserDomain)
          : { excluded: false, domain: null, url: null, videoId: null, isShort: false, leetcodeSlug: null };

      const mobileBgMedia = sanitizeMobileBackgroundMedia(
        body.mobileBackgroundMedia,
        true,
        incognitoPackages,
        rawIncognitoOpen
      );

      const batteryRaw = Number(body.batteryPercent);
      const batteryPercent =
        Number.isFinite(batteryRaw) && batteryRaw >= 0 && batteryRaw <= 100
          ? Math.round(batteryRaw)
          : null;
      const isCharging = typeof body.isCharging === 'boolean' ? body.isCharging : null;
      const rawStatus = typeof body.liveStatus === 'string' ? body.liveStatus : '';

      const mobileStatus: MobileLiveState['status'] =
        rawStatus === 'offline'
          ? 'offline'
          : parsedCall
            ? parsedCall.type === 'incoming'
              ? 'incoming_call'
              : parsedCall.type === 'video'
                ? 'video_call'
                : 'call'
            : !screenOn
              ? 'screen_off'
              : isLauncher
                ? 'idle'
                : packageName || rawAppName || activeMediaIsShort || rawStatus === 'watching'
                  ? 'active'
                  : 'idle';

      // Resolve foreground YouTube video (native YouTube app OR normal-mode Brave/Chrome youtube.com)
      const isFgYouTube =
        !isSensitivePkg &&
        !isLauncher &&
        !fgIsIncognitoScrubbed &&
        !parsedCall &&
        screenOn &&
        (isYouTubePackage(packageName) ||
          activeMediaIsShort ||
          Boolean(sanitizedBrowser.videoId) ||
          Boolean(sanitizedBrowser.domain === 'youtube.com' && (activeMediaTitle || sanitizedBrowser.isShort)));

      const resolvedFgYt = isFgYouTube
        ? await resolveMobileYouTubeVideo({
            videoId: sanitizedBrowser.videoId || activeMediaVideoId,
            title: activeMediaTitle || sanitizedBrowser.safeTitle || (activeMediaIsShort ? 'YouTube Short' : ''),
            channelName: activeMediaChannel,
            durationSeconds: activeMediaDur,
            isShort: sanitizedBrowser.isShort || activeMediaIsShort,
            url: sanitizedBrowser.url,
          })
        : null;

      const isFgBrowserSite =
        !isSensitivePkg &&
        !isLauncher &&
        !fgIsIncognitoScrubbed &&
        !parsedCall &&
        !isFgYouTube &&
        screenOn &&
        isBrowserPackage(packageName) &&
        Boolean(sanitizedBrowser.domain) &&
        !sanitizedBrowser.excluded;

      const effectiveSourceBucket: 'mobile_study' | 'mobile_other' = fgIsIncognitoScrubbed
        ? 'mobile_other'
        : resolvedFgYt
          ? resolvedFgYt.classification === 'study'
            ? 'mobile_study'
            : 'mobile_other'
          : isFgBrowserSite
            ? sanitizedBrowser.classification === 'study'
              ? 'mobile_study'
              : 'mobile_other'
            : (appCls.sourceBucket as 'mobile_study' | 'mobile_other');

      const effectiveClassification: MobileLiveState['classification'] = fgIsIncognitoScrubbed
        ? 'other'
        : resolvedFgYt
          ? resolvedFgYt.classification
          : isFgBrowserSite
            ? sanitizedBrowser.classification ?? 'other'
            : !screenOn && !parsedCall
              ? 'other'
              : appCls.classification;

      const prevMob = profile.mobile_state;
      const sameSession =
        prevMob &&
        prevMob.status === mobileStatus &&
        prevMob.packageName === packageName &&
        prevMob.isPrivateWindow === fgIsIncognitoScrubbed &&
        prevMob.isShort === Boolean(resolvedFgYt?.classification === 'shorts' || activeMediaIsShort || sanitizedBrowser.isShort) &&
        prevMob.callType === (parsedCall?.type ?? null) &&
        prevMob.videoId === (fgIsIncognitoScrubbed ? null : (resolvedFgYt?.videoId ?? null)) &&
        prevMob.title === (fgIsIncognitoScrubbed ? null : (resolvedFgYt?.resolvedTitle ?? (activeMediaTitle || null))) &&
        prevMob.currentDomain === (fgIsIncognitoScrubbed ? null : (sanitizedBrowser.domain ?? null));

      const usageAccessGranted =
        typeof body.usageAccessGranted === 'boolean' ? body.usageAccessGranted : null;
      const notificationAccessGranted =
        typeof body.notificationAccessGranted === 'boolean' ? body.notificationAccessGranted : null;

      const browserDisplayName = isBrowserPackage(packageName) ? getBrowserDisplayName(packageName) : null;
      const effectiveIsShort = !fgIsIncognitoScrubbed && Boolean(resolvedFgYt?.classification === 'shorts' || activeMediaIsShort || sanitizedBrowser.isShort);

      const mobileState: MobileLiveState = {
        status: mobileStatus,
        appName: parsedCall
          ? parsedCall.label
          : !screenOn
            ? 'Screen locked'
            : isLauncher
              ? 'Home Screen'
              : mobileStatus === 'idle'
                ? null
                : browserDisplayName || appCls.safeLabel,
        packageName: packageName ?? null,
        category: parsedCall
          ? 'Calls'
          : !screenOn || mobileStatus === 'idle'
            ? 'Idle'
            : fgIsIncognitoScrubbed
              ? 'Private'
              : resolvedFgYt
                ? resolvedFgYt.classification === 'shorts'
                  ? 'Shorts'
                  : resolvedFgYt.classification === 'study'
                    ? 'Study Video'
                    : 'Entertainment'
                : isFgBrowserSite
                  ? sanitizedBrowser.section || 'Browser'
                  : appCls.appCategory,
        sourceBucket: effectiveSourceBucket,
        classification: effectiveClassification,
        callType: parsedCall?.type ?? null,
        callApp: parsedCall?.app ?? null,
        callLabel: parsedCall?.label ?? null,
        incognitoOpen,
        incognitoPackages,
        isPrivateWindow: fgIsIncognitoScrubbed,
        activeMediaTitle: fgIsIncognitoScrubbed ? null : (activeMediaTitle || null),
        activeMediaApp: fgIsIncognitoScrubbed ? null : activeMediaApp,
        currentDomain: fgIsIncognitoScrubbed || isSensitivePkg || sanitizedBrowser.excluded ? null : sanitizedBrowser.domain,
        browserUrl: fgIsIncognitoScrubbed || isSensitivePkg || sanitizedBrowser.excluded ? null : sanitizedBrowser.url,
        videoId: fgIsIncognitoScrubbed ? null : (resolvedFgYt?.videoId ?? null),
        thumbnailUrl: fgIsIncognitoScrubbed ? null : (resolvedFgYt?.thumbnailUrl ?? null),
        title: fgIsIncognitoScrubbed
          ? null
          : resolvedFgYt?.resolvedTitle ??
            (effectiveIsShort ? 'YouTube Short' : activeMediaTitle || (isFgBrowserSite ? sanitizedBrowser.safeTitle : null) || null),
        channelName: fgIsIncognitoScrubbed ? null : (resolvedFgYt?.channelTitle ?? activeMediaChannel ?? null),
        isShort: effectiveIsShort,
        youtubeCategoryName: fgIsIncognitoScrubbed ? null : (resolvedFgYt?.youtubeCategoryName ?? null),
        classificationReason: fgIsIncognitoScrubbed ? null : (resolvedFgYt?.classificationReason ?? null),
        isPlaying: fgIsIncognitoScrubbed ? null : (resolvedFgYt || activeMediaTitle || effectiveIsShort ? activeMediaIsPlaying : null),
        // Preserve exact forward OR backward playhead timestamp — NEVER Math.max(prevPos, newPos)!
        positionSeconds: fgIsIncognitoScrubbed || effectiveIsShort ? null : (resolvedFgYt || activeMediaTitle ? activeMediaPos : null),
        durationSeconds: fgIsIncognitoScrubbed || effectiveIsShort ? null : (resolvedFgYt?.durationSeconds ?? activeMediaDur ?? null),
        playbackRate: fgIsIncognitoScrubbed || effectiveIsShort ? null : (resolvedFgYt || activeMediaTitle ? activeMediaRate : null),
        positionUpdatedAt: fgIsIncognitoScrubbed || effectiveIsShort ? null : (resolvedFgYt || activeMediaTitle ? positionUpdatedAt : null),
        mobileBackgroundMedia: mobileBgMedia,
        screenOn,
        usageAccessGranted,
        notificationAccessGranted,
        batteryPercent,
        isCharging,
        sessionStartedAt: sameSession && prevMob?.sessionStartedAt ? prevMob.sessionStartedAt : nowIso,
        syncedAt: nowIso,
      };

      const studyDate = isValidDateKey(body.studyDate)
        ? body.studyDate
        : getClientTodayKey(Number(body.tzOffset) || -330);

      // Process batched screen-time deltas cleanly into browser_activity_logs:
      // - Home Screen launcher excluded from TOTAL SCREEN TIME
      // - Incognito browsers logged strictly as generic "<Browser> (Incognito)" with zero URL/domain/title!
      // - Mobile YouTube videos stored per video (`mobile:yt:<id|hash>`) or `mobile:yt:shorts`
      // - Normal-mode mobile browser domains stored per site (`mobile:web:<domain>`)
      // - Other Android apps stored per package (`mobile:<pkg>`)
      const rawDeltas = Array.isArray(body.appUsageDeltas) ? body.appUsageDeltas.slice(0, 25) : [];
      const upsertDeltas = async () => {
        for (const d of rawDeltas) {
          if (!d || typeof d !== 'object') continue;
          const item = d as Record<string, unknown>;
          const dPkg = sanitizeText(item.packageName, 120);
          const dRawName = sanitizeText(item.appName, 80);
          if (!dPkg || isSensitiveMobilePackage(dPkg) || isHomeLauncherPackage(dPkg, dRawName)) continue;
          const rawMobDelta = Number(item.secondsDelta ?? 0);
          if (!Number.isFinite(rawMobDelta) || rawMobDelta <= 0) continue;

          const dIsIncognito = shouldScrubBrowserForIncognito(
            dPkg,
            rawIncognitoOpen,
            incognitoPackages,
            item.isPrivateWindow === true || (isPrivateWindowRaw && dPkg.toLowerCase() === (packageName ?? '').toLowerCase())
          );

          let pKey: string;
          let domainVal: string;
          let sourceBucketVal: 'mobile_study' | 'mobile_other';
          let classificationVal: 'study' | 'distraction' | 'other';
          let titleVal: string;
          let urlVal: string | null = null;
          let ctxMeta: BrowserActivityContextMeta;
          let dIsMediaRow = false;
          let dIsPlaying: boolean | undefined;
          let dMediaState: string | null = null;

          if (dIsIncognito) {
            const bName = getBrowserDisplayName(dPkg) || 'Browser';
            pKey = `mobile:${dPkg.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 80)}:incognito`;
            domainVal = 'incognito';
            sourceBucketVal = 'mobile_other';
            classificationVal = 'other';
            titleVal = `${bName} (Incognito)`;
            urlVal = null;
            ctxMeta = {
              activityType: 'app',
              device: 'mobile',
              packageName: dPkg,
              appName: `${bName} (Incognito)`,
              browserName: bName,
              appCategory: 'Private',
              section: 'Private',
              incognitoOpen: true,
            };
          } else {
            const dSanBrowser = sanitizeMobileBrowserUrl(
              sanitizeText(item.browserUrl, 400),
              sanitizeText(item.browserDomain, 120)
            );
            if (dSanBrowser.excluded) continue;

            const dVideoId =
              (typeof item.videoId === 'string' && /^[a-zA-Z0-9_-]{6,20}$/.test(item.videoId.trim())
                ? item.videoId.trim()
                : null) || dSanBrowser.videoId;
            const dTitle = cleanMediaTitle(typeof item.title === 'string' ? item.title : null);
            const dChannel = cleanChannelName(typeof item.channelName === 'string' ? item.channelName : null);
            const dIsShort = Boolean(item.isShort === true || dSanBrowser.isShort);
            const dDurRaw = Number(item.durationSeconds);
            const dDur = Number.isFinite(dDurRaw) && dDurRaw > 0 ? Math.min(86_400, Math.round(dDurRaw)) : null;

            const isDeltaYt =
              isYouTubePackage(dPkg) ||
              Boolean(dVideoId) ||
              Boolean(dIsShort) ||
              Boolean(dSanBrowser.domain === 'youtube.com' && (dTitle || dIsShort));
            const isDeltaBrowserSite =
              !isDeltaYt && isBrowserPackage(dPkg) && Boolean(dSanBrowser.domain);

            if (isDeltaYt && dIsShort) {
              dIsMediaRow = true;
              dIsPlaying = typeof item.isPlaying === 'boolean' ? item.isPlaying : undefined;
              dMediaState = typeof item.mediaState === 'string' ? item.mediaState : null;
              pKey = 'mobile:yt:shorts';
              domainVal = 'youtube.com';
              sourceBucketVal = 'mobile_other';
              classificationVal = 'distraction';
              titleVal = 'YouTube Shorts';
              urlVal = null;
              ctxMeta = {
                activityType: 'app',
                device: 'mobile',
                packageName: dPkg,
                appName: isBrowserPackage(dPkg) ? `${getBrowserDisplayName(dPkg) || 'Browser'} • Shorts` : 'YouTube Shorts',
                appCategory: 'Shorts',
                section: 'Shorts',
                browserName: getBrowserDisplayName(dPkg),
                browserDomain: 'youtube.com',
                isShort: true,
                classificationReason: 'YouTube Short',
              };
            } else if (isDeltaYt && (dVideoId || dTitle)) {
              dIsMediaRow = true;
              dIsPlaying =
                typeof item.isPlaying === 'boolean'
                  ? item.isPlaying
                  : dPkg.toLowerCase() === (packageName ?? '').toLowerCase() && mediaObj && typeof mediaObj.isPlaying === 'boolean'
                    ? mediaObj.isPlaying
                    : undefined;
              dMediaState = typeof item.mediaState === 'string' ? item.mediaState : null;
              const reuseFg =
                resolvedFgYt &&
                ((dVideoId && resolvedFgYt.videoId === dVideoId) ||
                  (!dVideoId && dTitle && activeMediaTitle && dTitle.toLowerCase() === activeMediaTitle.toLowerCase()));
              const dYt = reuseFg
                ? resolvedFgYt!
                : await resolveMobileYouTubeVideo({
                    videoId: dVideoId,
                    title: dTitle || 'YouTube Video',
                    channelName: dChannel,
                    durationSeconds: dDur,
                    isShort: false,
                    url: dSanBrowser.url,
                  });
              const ytKeySuffix = dYt.videoId
                ? dYt.videoId
                : `t-${computeMobileVideoLookupKey(dYt.resolvedTitle || dTitle || 'yt', dYt.channelTitle || dChannel).slice(0, 16)}`;
              pKey = `mobile:yt:${ytKeySuffix}`.slice(0, 120);
              domainVal = 'youtube.com';
              const isStudyYt = dYt.classification === 'study';
              sourceBucketVal = isStudyYt ? 'mobile_study' : 'mobile_other';
              classificationVal = isStudyYt ? 'study' : 'distraction';
              titleVal = dYt.resolvedTitle || dTitle || 'YouTube';
              urlVal = dYt.videoId
                ? `https://www.youtube.com/watch?v=${dYt.videoId}`
                : dSanBrowser.url || 'https://www.youtube.com';
              ctxMeta = {
                activityType: 'app',
                device: 'mobile',
                packageName: dPkg,
                appName: isBrowserPackage(dPkg) ? `${getBrowserDisplayName(dPkg) || 'Browser'} • YouTube` : 'YouTube',
                appCategory: isStudyYt ? 'Study Video' : 'Entertainment',
                section: isStudyYt ? 'Study Video' : 'Entertainment',
                browserName: getBrowserDisplayName(dPkg),
                browserDomain: 'youtube.com',
                isShort: false,
                videoId: dYt.videoId,
                thumbnailUrl: dYt.thumbnailUrl,
                channelName: dYt.channelTitle,
                youtubeCategoryName: dYt.youtubeCategoryName,
                classificationReason: dYt.classificationReason,
                durationSeconds: dYt.durationSeconds ?? dDur,
              };
            } else if (isDeltaBrowserSite && dSanBrowser.domain) {
              const bName = getBrowserDisplayName(dPkg) || dRawName || 'Browser';
              pKey = `mobile:web:${dSanBrowser.domain.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 80)}`;
              domainVal = dSanBrowser.domain;
              const bCls = dSanBrowser.classification ?? 'other';
              sourceBucketVal = bCls === 'study' ? 'mobile_study' : 'mobile_other';
              classificationVal = bCls;
              titleVal = dSanBrowser.safeTitle || dSanBrowser.domain;
              urlVal = dSanBrowser.url;
              ctxMeta = {
                activityType: 'page',
                device: 'mobile',
                packageName: dPkg,
                appName: bName,
                browserName: bName,
                browserDomain: dSanBrowser.domain,
                appCategory: dSanBrowser.section || 'Browser',
                section: dSanBrowser.section || 'Browser',
              };
            } else {
              const dCls = classifyMobileApp({
                packageName: dPkg,
                appName: dRawName,
                category: sanitizeText(item.category, 32),
              });
              pKey = `mobile:${dPkg.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 96)}`;
              domainVal = dCls.safeLabel.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 64) || 'mobile-app';
              sourceBucketVal = dCls.sourceBucket as 'mobile_study' | 'mobile_other';
              classificationVal = dCls.classification;
              titleVal = dCls.safeLabel;
              ctxMeta = {
                activityType: dCls.appCategory === 'Calls' ? 'call' : 'app',
                device: 'mobile',
                packageName: dPkg,
                appName: dCls.safeLabel,
                appCategory: dCls.appCategory,
                section: dCls.appCategory,
                isShort: false,
              };
            }
          }

          const existingRows = await supabaseRest<BrowserActivityLogRow[]>(
            `browser_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&page_key=eq.${encodeURIComponent(pKey)}&select=id,seconds_watched,minutes_watched,context_meta,last_watched_at&limit=1`
          );
          const existing = existingRows[0];
          const secsDelta = computeSafeStudySecondsDelta({
            rawDelta: rawMobDelta,
            liveStatus: mobileStatus === 'screen_off' ? 'offline' : 'watching',
            isVideoOrMedia: dIsMediaRow,
            hasVideoElement: item.hasVideoElement === true || dIsMediaRow,
            isPlaying: dIsPlaying,
            mediaState: dMediaState,
            lastWatchedAt: existing?.last_watched_at ?? null,
            nowMs: Date.parse(nowIso),
          });
          if (secsDelta <= 0) continue;

          if (existing) {
            const prevSecs = Math.max(existing.seconds_watched ?? 0, (existing.minutes_watched ?? 0) * 60);
            const nextSecs = prevSecs + secsDelta;
            const nextMins = secondsToDisplayMinutes(nextSecs, existing.minutes_watched ?? 0);
            await supabaseRest(`browser_activity_logs?id=eq.${encodeURIComponent(existing.id)}`, {
              method: 'PATCH',
              prefer: 'return=minimal',
              body: {
                domain: domainVal,
                source_bucket: sourceBucketVal,
                classification: classificationVal,
                title: titleVal,
                url: urlVal,
                context_meta: { ...(existing.context_meta ?? {}), ...ctxMeta },
                seconds_watched: nextSecs,
                minutes_watched: nextMins,
                last_watched_at: nowIso,
              },
            });
          } else {
            const nextMins = secondsToDisplayMinutes(secsDelta, 0);
            await supabaseRest('browser_activity_logs', {
              method: 'POST',
              prefer: 'return=minimal',
              body: {
                profile_id: profile.id,
                study_date: studyDate,
                page_key: pKey,
                domain: domainVal,
                source_bucket: sourceBucketVal,
                classification: classificationVal,
                title: titleVal,
                url: urlVal,
                context_meta: ctxMeta,
                seconds_watched: secsDelta,
                minutes_watched: nextMins,
                started_at: nowIso,
                last_watched_at: nowIso,
              },
            });
          }
        }
      };

      await Promise.all([
        supabaseRest(`monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            mobile_state: mobileState,
            mobile_last_connected_at: nowIso,
          },
        }),
        upsertDeltas(),
        broadcastPresenceUpdate(
          profile.id,
          buildBroadcastSnapshot(
            { ...profile, mobile_last_connected_at: nowIso, mobile_state: mobileState },
            profile.active_sessions,
            mobileState,
            nowIso
          )
        ),
      ]);

      res.status(200).json({
        ok: true,
        serverNow: nowIso,
        mobileStatus: mobileState.status,
        appName: mobileState.appName,
        classification: mobileState.classification,
      });
      return;
    }

    // ── POST ?action=unlock ───────────────────────────────────────────────────
    if (action === 'unlock') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=unlock.');
        return;
      }

      if (!hasSigningSecret()) {
        sendJsonError(
          res,
          503,
          'SIGNING_NOT_CONFIGURED',
          'Server session signing key is not configured yet (MONITOR_SIGNING_SECRET).'
        );
        return;
      }

      const body = parseJsonBody(req);
      const handle = normalizeHandle(body.handle);
      if (!handle) {
        sendJsonError(res, 400, 'INVALID_HANDLE', 'Invalid profile handle.');
        return;
      }

      const profile = await getProfileByHandle(handle);
      if (!profile) {
        sendJsonError(res, 404, 'PROFILE_NOT_FOUND', 'Study profile not found.');
        return;
      }

      const unlockMethod = body.method === 'google' ? 'google' : 'pin';
      const googleUser = await verifyGoogleBearer(req);

      if (unlockMethod === 'google' || (!body.pin && googleUser)) {
        if (!googleUser) {
          sendJsonError(res, 401, 'UNAUTHORIZED', 'Please sign in with Google to verify access.');
          return;
        }
        const isOwner =
          googleUser.sub === profile.user_sub || googleUser.email === profile.email;
        const isInvited = isOwner || (await isEmailAuthorizedViewer(profile.id, googleUser.email));
        if (!isInvited) {
          sendJsonError(
            res,
            403,
            'NOT_INVITED',
            `The account "${googleUser.email}" is not on the invited viewer list for @${profile.handle}.`
          );
          return;
        }

        const okCookie = setViewerSessionCookie(req, res, profile, {
          grantType: 'email',
          viewerEmail: googleUser.email,
        });
        if (!okCookie) {
          sendJsonError(res, 503, 'SIGNING_NOT_CONFIGURED', 'Could not create viewer session.');
          return;
        }

        res.status(200).json({ unlocked: true, grantType: isOwner ? 'owner' : 'email' });
        return;
      }

      // PIN unlock path
      if (!profile.pin_enabled || !profile.pin_hash) {
        sendJsonError(
          res,
          403,
          'PIN_DISABLED',
          'PIN unlock is turned off for this profile. Please sign in with an invited Google email.'
        );
        return;
      }

      const ip = getClientIp(req);
      if (isPinRateLimited(profile.handle, ip)) {
        sendJsonError(
          res,
          429,
          'TOO_MANY_ATTEMPTS',
          'Too many incorrect PIN attempts. Please wait 10 minutes and try again.'
        );
        return;
      }

      const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
      if (!isValidPin(pin) || !verifyPin(pin, profile.pin_hash)) {
        recordFailedPinAttempt(profile.handle, ip);
        await delayMs(250);
        sendJsonError(res, 401, 'INVALID_PIN', 'Incorrect PIN. Please check with the profile owner.');
        return;
      }

      clearPinAttempts(profile.handle, ip);
      const okCookie = setViewerSessionCookie(req, res, profile, { grantType: 'pin' });
      if (!okCookie) {
        sendJsonError(res, 503, 'SIGNING_NOT_CONFIGURED', 'Could not create viewer session.');
        return;
      }

      res.status(200).json({ unlocked: true, grantType: 'pin' });
      return;
    }

    // ── GET ?action=live&handle=... (Ultra-Light Polling Endpoint) ────────────
    if (action === 'live') {
      if (method !== 'GET') {
        res.setHeader('Allow', 'GET');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for action=live.');
        return;
      }

      const handle = normalizeHandle(readQuery(req, 'handle'));
      if (!handle) {
        sendJsonError(res, 400, 'INVALID_HANDLE', 'Invalid profile handle.');
        return;
      }

      const profile = await getProfileByHandle(handle);
      if (!profile) {
        sendJsonError(res, 404, 'PROFILE_NOT_FOUND', 'Study profile not found.');
        return;
      }

      const access = await resolveViewerAccess(req, profile);
      if (!access.authorized) {
        res.status(401).json({
          error: {
            code: 'LOCKED',
            message: 'This study profile is private.',
          },
          profileMeta: {
            handle: profile.handle,
            pinEnabled: profile.pin_enabled && Boolean(profile.pin_hash),
          },
        });
        return;
      }

      const tzRaw = Number(readQuery(req, 'tzOffset'));
      const todayKey = getClientTodayKey(Number.isFinite(tzRaw) ? tzRaw : -330);
      const [todayLogs, todayActivity, todayYtLogs, todayBrowserLogs] = await Promise.all([
        supabaseRest<
          Array<{
            id: string;
            seconds_watched: number;
            minutes_watched: number;
            completed: boolean;
            last_watched_at: string;
          }>
        >(
          `lecture_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${todayKey}&select=id,seconds_watched,minutes_watched,completed,last_watched_at`
        ),
        supabaseRest<Array<Pick<DailyActivityLogRow, 'minutes_watched' | 'lessons_completed' | 'source_breakdown'>>>(
          `daily_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${todayKey}&select=minutes_watched,lessons_completed,source_breakdown&limit=1`
        ),
        supabaseRest<
          Array<Pick<YouTubeActivityLogRow, 'classification' | 'seconds_watched' | 'minutes_watched' | 'is_short' | 'last_watched_at'>>
        >(
          `youtube_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${todayKey}&select=classification,seconds_watched,minutes_watched,is_short,last_watched_at`
        ),
        supabaseRest<
          Array<Pick<BrowserActivityLogRow, 'source_bucket' | 'classification' | 'seconds_watched' | 'minutes_watched' | 'last_watched_at' | 'title' | 'context_meta'>>
        >(
          `browser_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${todayKey}&select=source_bucket,classification,seconds_watched,minutes_watched,last_watched_at,title,context_meta`
        ),
      ]);

      let hubSecondsToday = 0;
      let lecMinutesToday = 0;
      let lecCompletedToday = 0;
      let latestLogUpdatedAt: string | null = null;
      for (const row of todayLogs) {
        const secs = Math.max(row.seconds_watched ?? 0, (row.minutes_watched ?? 0) * 60);
        hubSecondsToday += secs;
        lecMinutesToday += row.minutes_watched ?? 0;
        if (row.completed) lecCompletedToday += 1;
        if (!latestLogUpdatedAt || row.last_watched_at > latestLogUpdatedAt) {
          latestLogUpdatedAt = row.last_watched_at;
        }
      }

      let ytStudySecondsToday = 0;
      let ytEntertainmentSecondsToday = 0;
      let ytShortsSecondsToday = 0;
      let ytShortsCountToday = 0;
      for (const ytRow of todayYtLogs) {
        const secs = Math.max(ytRow.seconds_watched ?? 0, (ytRow.minutes_watched ?? 0) * 60);
        if (ytRow.classification === 'study') {
          ytStudySecondsToday += secs;
        } else if (ytRow.is_short || ytRow.classification === 'shorts') {
          ytShortsSecondsToday += secs;
          ytShortsCountToday += 1;
        } else {
          ytEntertainmentSecondsToday += secs;
        }
        if (!latestLogUpdatedAt || ytRow.last_watched_at > latestLogUpdatedAt) {
          latestLogUpdatedAt = ytRow.last_watched_at;
        }
      }

      const bToday: Record<BrowserSourceBucket, number> = {
        iitm: 0,
        leetcode: 0,
        github: 0,
        chatgpt: 0,
        gemini: 0,
        other_ai: 0,
        coding_other: 0,
        docs_research: 0,
        desktop_ide: 0,
        desktop_dev: 0,
        desktop_docs: 0,
        desktop_other: 0,
        mobile_study: 0,
        mobile_other: 0,
        distraction: 0,
        other: 0,
      };
      for (const bRow of todayBrowserLogs) {
        const ctx = bRow.context_meta ?? {};
        if (isHomeLauncherPackage(ctx.packageName, ctx.appName || bRow.title)) continue;
        const secs = Math.max(bRow.seconds_watched ?? 0, (bRow.minutes_watched ?? 0) * 60);
        if (bRow.source_bucket in bToday) {
          bToday[bRow.source_bucket] += secs;
        }
        if (!latestLogUpdatedAt || bRow.last_watched_at > latestLogUpdatedAt) {
          latestLogUpdatedAt = bRow.last_watched_at;
        }
      }

      const browserStudyToday =
        bToday.iitm +
        bToday.leetcode +
        bToday.github +
        bToday.chatgpt +
        bToday.gemini +
        bToday.other_ai +
        bToday.coding_other +
        bToday.docs_research +
        bToday.desktop_ide +
        bToday.desktop_dev +
        bToday.desktop_docs +
        bToday.mobile_study;
      const ytDistractionSecondsToday = ytEntertainmentSecondsToday + ytShortsSecondsToday;
      const laptopStudySecondsToday =
        browserStudyToday - bToday.mobile_study + ytStudySecondsToday;
      const backToday = todayActivity[0];
      const totalStudySecondsToday = Math.max(
        hubSecondsToday + ytStudySecondsToday + browserStudyToday,
        (backToday?.minutes_watched ?? 0) * 60
      );
      const totalTrackedSecondsToday =
        totalStudySecondsToday +
        ytDistractionSecondsToday +
        bToday.distraction +
        bToday.desktop_other +
        bToday.mobile_other +
        bToday.other;
      const totalMinutesToday = secondsToDisplayMinutes(
        totalStudySecondsToday,
        backToday?.minutes_watched ?? 0
      );
      const completedCountToday = Math.max(lecCompletedToday, backToday?.lessons_completed ?? 0);
      const lecturesCountToday = Math.max(todayLogs.length, completedCountToday);

      const showTitles = access.isOwner || profile.share_lecture_titles;
      const resolvedLive = buildResolvedLiveView(profile, showTitles);

      res.status(200).json({
        effectiveStatus: resolvedLive.effectiveStatus,
        currentlyWatching: resolvedLive.currentlyWatching,
        visibleSessions: resolvedLive.visibleSessions,
        backgroundMedia: resolvedLive.backgroundMedia,
        mobileState: maskMobileStateForViewer(computeEffectiveMobileState(profile), showTitles),
        mobileLastConnectedAt: profile.mobile_last_connected_at ?? null,
        lastActiveAt: profile.last_active_at,
        deviceOnlineAt: profile.device_online_at ?? null,
        extLastConnectedAt: profile.ext_last_connected_at ?? null,
        desktopLastConnectedAt: profile.desktop_last_connected_at ?? null,
        activeDeviceSource: profile.active_device_source ?? null,
        lastSeenAt: getLastDeviceSeenIso(profile),
        currentStreak: profile.current_streak,
        longestStreak: profile.longest_streak,
        totalSecondsToday: totalStudySecondsToday,
        totalStudySecondsToday,
        hubSecondsToday,
        laptopStudySecondsToday,
        mobileStudySecondsToday: bToday.mobile_study,
        ytStudySecondsToday,
        ytDistractionSecondsToday,
        ytShortsCountToday,
        browserDistractionSecondsToday: bToday.distraction,
        sourceBreakdownToday: {
          hubSeconds: Math.max(hubSecondsToday, (backToday?.minutes_watched ?? 0) * 60),
          iitmSeconds: bToday.iitm,
          leetcodeSeconds: bToday.leetcode,
          githubSeconds: bToday.github,
          chatgptSeconds: bToday.chatgpt,
          geminiSeconds: bToday.gemini,
          otherAiSeconds: bToday.other_ai,
          codingOtherSeconds: bToday.coding_other,
          docsResearchSeconds: bToday.docs_research,
          desktopIdeSeconds: bToday.desktop_ide,
          desktopDevSeconds: bToday.desktop_dev,
          desktopDocsSeconds: bToday.desktop_docs,
          desktopOtherSeconds: bToday.desktop_other,
          mobileStudySeconds: bToday.mobile_study,
          mobileOtherSeconds: bToday.mobile_other,
          ytStudySeconds: ytStudySecondsToday,
          ytEntertainmentSeconds: ytEntertainmentSecondsToday,
          ytShortsSeconds: ytShortsSecondsToday,
          distractionSeconds: bToday.distraction,
          otherSeconds: bToday.other + bToday.desktop_other + bToday.mobile_other,
          totalStudySeconds: totalStudySecondsToday,
          totalTrackedSeconds: totalTrackedSecondsToday,
        },
        totalMinutesToday,
        lecturesCountToday,
        completedCountToday,
        latestLogUpdatedAt,
        serverNow: new Date().toISOString(),
      });
      return;
    }

    // ── GET ?action=view&handle=... ───────────────────────────────────────────
    if (action === 'view') {
      if (method !== 'GET') {
        res.setHeader('Allow', 'GET');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for action=view.');
        return;
      }

      const handle = normalizeHandle(readQuery(req, 'handle'));
      if (!handle) {
        sendJsonError(res, 400, 'INVALID_HANDLE', 'Invalid profile handle.');
        return;
      }

      const profile = await getProfileByHandle(handle);
      if (!profile) {
        sendJsonError(res, 404, 'PROFILE_NOT_FOUND', 'Study profile not found.');
        return;
      }

      const access = await resolveViewerAccess(req, profile);
      if (!access.authorized) {
        res.status(401).json({
          error: {
            code: 'LOCKED',
            message: 'This study profile is private. Enter the PIN or sign in with an invited Google account.',
          },
          profileMeta: {
            handle: profile.handle,
            pinEnabled: profile.pin_enabled && Boolean(profile.pin_hash),
          },
        });
        return;
      }

      // Refresh persistent cookie automatically when authenticated via Google Bearer token
      if (access.googleUser && hasSigningSecret() && !readViewerSessionCookie(req, profile.handle)) {
        setViewerSessionCookie(req, res, profile, {
          grantType: 'email',
          viewerEmail: access.googleUser.email,
        });
      }

      const windowInfo = resolveDateWindow(
        readQuery(req, 'range'),
        readQuery(req, 'date'),
        readQuery(req, 'tzOffset')
      );
      const heatmapStart = shiftDateKey(windowInfo.todayKey, -139);
      const queryStart = heatmapStart < windowInfo.trendStart ? heatmapStart : windowInfo.trendStart;

      const [allLogs, allDailyActivity, allYtLogs, allBrowserLogs, allQuizzes, snapshots] = await Promise.all([
        supabaseRest<LectureLogRow[]>(
          `lecture_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=gte.${queryStart}&select=*&order=last_watched_at.desc`
        ),
        supabaseRest<
          Array<Pick<DailyActivityLogRow, 'study_date' | 'minutes_watched' | 'lessons_completed' | 'source_breakdown'>>
        >(
          `daily_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=gte.${queryStart}&select=study_date,minutes_watched,lessons_completed,source_breakdown`
        ),
        supabaseRest<YouTubeActivityLogRow[]>(
          `youtube_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=gte.${queryStart}&select=*&order=last_watched_at.desc`
        ),
        supabaseRest<BrowserActivityLogRow[]>(
          `browser_activity_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=gte.${queryStart}&select=*&order=last_watched_at.desc`
        ),
        supabaseRest<QuizLogRow[]>(
          `quiz_logs?profile_id=eq.${encodeURIComponent(profile.id)}&select=*&order=study_date.desc,created_at.desc&limit=100`
        ),
        supabaseRest<ExternalPlatformSnapshotRow[]>(
          `external_platform_snapshots?profile_id=eq.${encodeURIComponent(profile.id)}&select=*`
        ),
      ]);

      const showTitles = access.isOwner || profile.share_lecture_titles;
      const effectiveLiveStatus = getEffectiveLiveStatus(profile);

      // Aggregate lecture_logs, youtube_activity_logs, browser_activity_logs, and permanent daily_activity_logs.source_breakdown
      const heatmap: Record<string, { minutes: number; lectures: number; completed: number }> = {};
      const lectureAggByDate = new Map<
        string,
        { seconds: number; minutes: number; lectures: number; completed: number }
      >();
      const ytStudySecondsByDate = new Map<string, number>();
      const ytDailyMap = new Map<
        string,
        { studySeconds: number; entertainmentSeconds: number; shortsSeconds: number }
      >();
      const browserStudySecondsByDate = new Map<string, number>();
      const browserDailyMap = new Map<
        string,
        { studySeconds: number; distractionSeconds: number; otherSeconds: number }
      >();
      const dailyBreakdownByDate = new Map<string, SourceBreakdownSeconds>();
      const dailyBackfillByDate = new Map<
        string,
        { minutes: number; completed: number; sourceBreakdown: SourceBreakdownSeconds }
      >();
      const subjectMap = new Map<string, { minutes: number; lectures: number; completed: number }>();

      const addDayBucket = (dateKey: string, bucket: keyof SourceBreakdownSeconds, secs: number) => {
        if (secs <= 0) return;
        const b = dailyBreakdownByDate.get(dateKey) ?? {};
        b[bucket] = (b[bucket] ?? 0) + secs;
        dailyBreakdownByDate.set(dateKey, b);
      };

      const filteredLogs: Array<{
        id: string;
        studyDate: string;
        videoId: string | null;
        title: string;
        channelName: string | null;
        subjectName: string;
        playlistTitle: string | null;
        thumbnailUrl: string | null;
        minutesWatched: number;
        secondsWatched: number;
        durationSeconds: number | null;
        completed: boolean;
        startedAt: string;
        lastWatchedAt: string;
      }> = [];

      for (const row of allLogs) {
        const rowSecs = Math.max(row.seconds_watched ?? 0, (row.minutes_watched ?? 0) * 60);
        const rowMins = secondsToDisplayMinutes(rowSecs, row.minutes_watched ?? 0);
        addDayBucket(row.study_date, 'hub', rowSecs);
        const agg = lectureAggByDate.get(row.study_date) ?? {
          seconds: 0,
          minutes: 0,
          lectures: 0,
          completed: 0,
        };
        agg.seconds += rowSecs;
        agg.minutes += rowMins;
        agg.lectures += 1;
        if (row.completed) agg.completed += 1;
        lectureAggByDate.set(row.study_date, agg);

        if (row.study_date >= windowInfo.startDate && row.study_date <= windowInfo.endDate) {
          const subj = row.subject_name?.trim() || 'General';
          const prevSubj = subjectMap.get(subj) ?? { minutes: 0, lectures: 0, completed: 0 };
          prevSubj.minutes += rowMins;
          prevSubj.lectures += 1;
          if (row.completed) prevSubj.completed += 1;
          subjectMap.set(subj, prevSubj);

          filteredLogs.push({
            id: row.id,
            studyDate: row.study_date,
            videoId: showTitles ? row.video_id : null,
            title: showTitles ? row.title : 'Study Lecture',
            channelName: showTitles ? row.channel_name : null,
            subjectName: subj,
            playlistTitle: showTitles ? row.playlist_title : null,
            thumbnailUrl: showTitles ? row.thumbnail_url : null,
            minutesWatched: rowMins,
            secondsWatched: rowSecs,
            durationSeconds: row.duration_seconds,
            completed: row.completed,
            startedAt: row.started_at,
            lastWatchedAt: row.last_watched_at,
          });
        }
      }

      // Dedicated YouTube.com activity aggregation (ZERO filtering — 100% logged!)
      let ytTotalSeconds = 0;
      let ytStudySeconds = 0;
      let ytEntertainmentSeconds = 0;
      let ytShortsSeconds = 0;
      let ytTotalVideos = 0;
      let ytStudyVideos = 0;
      let ytEntertainmentVideos = 0;
      let ytShortsCount = 0;

      const filteredYtLogs: Array<{
        id: string;
        studyDate: string;
        videoId: string | null;
        title: string;
        channelName: string | null;
        thumbnailUrl: string | null;
        url: string | null;
        isShort: boolean;
        classification: 'study' | 'entertainment' | 'shorts';
        youtubeCategoryName: string | null;
        classificationReason: string | null;
        secondsWatched: number;
        minutesWatched: number;
        durationSeconds: number | null;
        startedAt: string;
        lastWatchedAt: string;
      }> = [];

      interface UnifiedBrowserFeedItem {
        id: string;
        studyDate: string;
        sourceKind: 'youtube_com' | 'browser' | 'desktop' | 'mobile';
        sourceBucket: BrowserSourceBucket | 'yt_study' | 'yt_entertainment' | 'yt_shorts';
        classification: 'study' | 'entertainment' | 'shorts' | 'distraction' | 'other';
        domain: string;
        title: string;
        channelOrMeta: string | null;
        thumbnailUrl: string | null;
        url: string | null;
        isShort: boolean;
        contextBadge: string | null;
        secondsWatched: number;
        minutesWatched: number;
        durationSeconds: number | null;
        lastWatchedAt: string;
      }

      const unifiedBrowserLogs: UnifiedBrowserFeedItem[] = [];
      const topSitesMap = new Map<string, { domain: string; sourceBucket: string; classification: string; seconds: number; items: number }>();

      const trackTopSite = (domain: string, sourceBucket: string, classification: string, secs: number) => {
        if (!domain || secs <= 0) return;
        const prev = topSitesMap.get(domain) ?? { domain, sourceBucket, classification, seconds: 0, items: 0 };
        prev.seconds += secs;
        prev.items += 1;
        topSitesMap.set(domain, prev);
      };

      for (const ytRow of allYtLogs) {
        const secs = Math.max(ytRow.seconds_watched ?? 0, (ytRow.minutes_watched ?? 0) * 60);
        const mins = secondsToDisplayMinutes(secs, ytRow.minutes_watched ?? 0);

        const dayBucket = ytDailyMap.get(ytRow.study_date) ?? {
          studySeconds: 0,
          entertainmentSeconds: 0,
          shortsSeconds: 0,
        };
        if (ytRow.classification === 'study') {
          dayBucket.studySeconds += secs;
          addDayBucket(ytRow.study_date, 'yt_study', secs);
          ytStudySecondsByDate.set(
            ytRow.study_date,
            (ytStudySecondsByDate.get(ytRow.study_date) ?? 0) + secs
          );
        } else if (ytRow.classification === 'shorts' || ytRow.is_short) {
          dayBucket.shortsSeconds += secs;
          addDayBucket(ytRow.study_date, 'yt_shorts', secs);
        } else {
          dayBucket.entertainmentSeconds += secs;
          addDayBucket(ytRow.study_date, 'yt_entertainment', secs);
        }
        ytDailyMap.set(ytRow.study_date, dayBucket);

        if (ytRow.study_date >= windowInfo.startDate && ytRow.study_date <= windowInfo.endDate) {
          ytTotalSeconds += secs;
          ytTotalVideos += 1;
          trackTopSite('youtube.com', ytRow.classification === 'study' ? 'yt_study' : ytRow.is_short ? 'yt_shorts' : 'yt_entertainment', ytRow.classification, secs);

          if (ytRow.classification === 'study') {
            ytStudySeconds += secs;
            ytStudyVideos += 1;
            const subj = ytRow.youtube_category_name?.trim() || 'YouTube Study';
            const prevSubj = subjectMap.get(subj) ?? { minutes: 0, lectures: 0, completed: 0 };
            prevSubj.minutes += mins;
            prevSubj.lectures += 1;
            subjectMap.set(subj, prevSubj);
          } else if (ytRow.classification === 'shorts' || ytRow.is_short) {
            ytShortsSeconds += secs;
            ytShortsCount += 1;
          } else {
            ytEntertainmentSeconds += secs;
            ytEntertainmentVideos += 1;
          }

          const safeTitle = showTitles
            ? ytRow.title
            : ytRow.is_short || ytRow.classification === 'shorts'
              ? 'YouTube Short'
              : 'YouTube Video';

          filteredYtLogs.push({
            id: ytRow.id,
            studyDate: ytRow.study_date,
            videoId: showTitles ? ytRow.video_id : null,
            title: safeTitle,
            channelName: showTitles ? ytRow.channel_name : null,
            thumbnailUrl: showTitles ? ytRow.thumbnail_url : null,
            url: showTitles ? ytRow.url : null,
            isShort: Boolean(ytRow.is_short || ytRow.classification === 'shorts'),
            classification: ytRow.classification,
            youtubeCategoryName: ytRow.youtube_category_name,
            classificationReason: ytRow.classification_reason,
            secondsWatched: secs,
            minutesWatched: mins,
            durationSeconds: ytRow.duration_seconds,
            startedAt: ytRow.started_at,
            lastWatchedAt: ytRow.last_watched_at,
          });

          unifiedBrowserLogs.push({
            id: `yt:${ytRow.id}`,
            studyDate: ytRow.study_date,
            sourceKind: 'youtube_com',
            sourceBucket:
              ytRow.classification === 'study'
                ? 'yt_study'
                : ytRow.is_short || ytRow.classification === 'shorts'
                  ? 'yt_shorts'
                  : 'yt_entertainment',
            classification: ytRow.classification,
            domain: 'youtube.com',
            title: safeTitle,
            channelOrMeta: showTitles ? ytRow.channel_name : null,
            thumbnailUrl: showTitles ? ytRow.thumbnail_url : null,
            url: showTitles ? ytRow.url : null,
            isShort: Boolean(ytRow.is_short || ytRow.classification === 'shorts'),
            contextBadge: ytRow.youtube_category_name || ytRow.classification_reason || null,
            secondsWatched: secs,
            minutesWatched: mins,
            durationSeconds: ytRow.duration_seconds,
            lastWatchedAt: ytRow.last_watched_at,
          });
        }
      }

      // Non-YouTube generalized browser_activity_logs aggregation (split Laptop vs Mobile cleanly!)
      let browserStudyItems = 0;
      let browserDistractionItems = 0;
      let browserOtherItems = 0;
      let mobileTotalSeconds = 0;
      let mobileStudySeconds = 0;
      let mobileDistractionSeconds = 0;
      let mobileCallsSeconds = 0;
      let mobileIncognitoCount = 0;
      let mobileShortsCount = 0;
      const mobileLogs: Array<{
        id: string;
        studyDate: string;
        packageName: string | null;
        appName: string;
        category: string;
        classification: 'study' | 'distraction' | 'other';
        sourceBucket: 'mobile_study' | 'mobile_other';
        secondsWatched: number;
        minutesWatched: number;
        incognitoOpen: boolean;
        isShort: boolean;
        isCall: boolean;
        lastWatchedAt: string;
        videoId?: string | null;
        thumbnailUrl?: string | null;
        url?: string | null;
        title?: string | null;
        channelName?: string | null;
        browserDomain?: string | null;
        browserName?: string | null;
        youtubeCategoryName?: string | null;
        classificationReason?: string | null;
        durationSeconds?: number | null;
        isPlaying?: boolean | null;
      }> = [];
      const mobileTopAppsMap = new Map<string, { appName: string; packageName: string | null; category: string; classification: string; seconds: number }>();
      const mobileDailyMap = new Map<string, { studySeconds: number; distractionSeconds: number; otherSeconds: number }>();

      for (const bRow of allBrowserLogs) {
        const ctx = bRow.context_meta ?? {};
        // Exclude Home Screen launcher noise from KPI totals, charts, and app breakdown!
        if (isHomeLauncherPackage(ctx.packageName, ctx.appName || bRow.title)) {
          continue;
        }
        const secs = Math.max(bRow.seconds_watched ?? 0, (bRow.minutes_watched ?? 0) * 60);
        const mins = secondsToDisplayMinutes(secs, bRow.minutes_watched ?? 0);
        addDayBucket(bRow.study_date, bRow.source_bucket, secs);
        const isMobileRow =
          bRow.source_bucket === 'mobile_study' ||
          bRow.source_bucket === 'mobile_other' ||
          ctx.device === 'mobile';

        if (isMobileRow) {
          const mDay = mobileDailyMap.get(bRow.study_date) ?? {
            studySeconds: 0,
            distractionSeconds: 0,
            otherSeconds: 0,
          };
          if (bRow.classification === 'study') {
            mDay.studySeconds += secs;
            browserStudySecondsByDate.set(
              bRow.study_date,
              (browserStudySecondsByDate.get(bRow.study_date) ?? 0) + secs
            );
          } else if (bRow.classification === 'distraction') {
            mDay.distractionSeconds += secs;
          } else {
            mDay.otherSeconds += secs;
          }
          mobileDailyMap.set(bRow.study_date, mDay);

          if (bRow.study_date >= windowInfo.startDate && bRow.study_date <= windowInfo.endDate) {
            mobileTotalSeconds += secs;
            const isCall = ctx.activityType === 'call' || ctx.appCategory === 'Calls';
            if (bRow.classification === 'study') mobileStudySeconds += secs;
            else if (bRow.classification === 'distraction') mobileDistractionSeconds += secs;
            if (isCall) mobileCallsSeconds += secs;
            if (ctx.incognitoOpen) mobileIncognitoCount += 1;
            if (ctx.isShort) mobileShortsCount += 1;

            const isMobileYt = bRow.page_key.startsWith('mobile:yt:') || Boolean(ctx.videoId);
            const isMobileWeb = bRow.page_key.startsWith('mobile:web:') && Boolean(ctx.browserDomain);
            const appLabel = showTitles
              ? isMobileYt
                ? bRow.title || ctx.appName || 'YouTube Video'
                : isMobileWeb
                  ? `${ctx.browserName || 'Browser'} • ${ctx.browserDomain}`
                  : ctx.appName || bRow.title
              : bRow.classification === 'study'
                ? 'Study App'
                : isMobileYt
                  ? 'YouTube Video'
                  : 'Mobile App';
            const prevApp = mobileTopAppsMap.get(bRow.page_key) ?? {
              appName: appLabel,
              packageName: ctx.browserDomain ?? ctx.packageName ?? null,
              category: ctx.appCategory || ctx.section || 'App',
              classification: bRow.classification,
              seconds: 0,
            };
            prevApp.seconds += secs;
            mobileTopAppsMap.set(bRow.page_key, prevApp);

            mobileLogs.push({
              id: `mob:${bRow.id}`,
              studyDate: bRow.study_date,
              packageName: showTitles ? (ctx.packageName ?? null) : null,
              appName: appLabel,
              category: ctx.appCategory || ctx.section || 'App',
              classification: bRow.classification,
              sourceBucket: bRow.source_bucket === 'mobile_study' ? 'mobile_study' : 'mobile_other',
              secondsWatched: secs,
              minutesWatched: mins,
              incognitoOpen: Boolean(ctx.incognitoOpen),
              isShort: Boolean(ctx.isShort),
              isCall,
              lastWatchedAt: bRow.last_watched_at,
              videoId: showTitles ? (ctx.videoId ?? null) : null,
              thumbnailUrl: showTitles ? (ctx.thumbnailUrl ?? null) : null,
              url: showTitles ? (bRow.url ?? null) : null,
              title: showTitles ? (bRow.title ?? null) : null,
              channelName: showTitles ? (ctx.channelName ?? null) : null,
              browserDomain: showTitles ? (ctx.browserDomain ?? null) : null,
              browserName: ctx.browserName ?? null,
              youtubeCategoryName: ctx.youtubeCategoryName ?? null,
              classificationReason: ctx.classificationReason ?? null,
              durationSeconds: ctx.durationSeconds ?? null,
              isPlaying: ctx.isPlaying ?? null,
            });
          }
          continue;
        }

        const bDay = browserDailyMap.get(bRow.study_date) ?? {
          studySeconds: 0,
          distractionSeconds: 0,
          otherSeconds: 0,
        };
        if (bRow.classification === 'study') {
          bDay.studySeconds += secs;
          browserStudySecondsByDate.set(
            bRow.study_date,
            (browserStudySecondsByDate.get(bRow.study_date) ?? 0) + secs
          );
        } else if (bRow.classification === 'distraction') {
          bDay.distractionSeconds += secs;
        } else {
          bDay.otherSeconds += secs;
        }
        browserDailyMap.set(bRow.study_date, bDay);

        if (bRow.study_date >= windowInfo.startDate && bRow.study_date <= windowInfo.endDate) {
          trackTopSite(bRow.domain, bRow.source_bucket, bRow.classification, secs);
          if (bRow.classification === 'study') browserStudyItems += 1;
          else if (bRow.classification === 'distraction') browserDistractionItems += 1;
          else browserOtherItems += 1;

          const safeTitle = showTitles ? bRow.title : bRow.domain;
          const rowSourceKind: UnifiedBrowserFeedItem['sourceKind'] = bRow.source_bucket.startsWith('desktop_')
            ? 'desktop'
            : 'browser';

          unifiedBrowserLogs.push({
            id: `br:${bRow.id}`,
            studyDate: bRow.study_date,
            sourceKind: rowSourceKind,
            sourceBucket: bRow.source_bucket,
            classification: bRow.classification,
            domain: bRow.domain,
            title: safeTitle,
            channelOrMeta: showTitles
              ? (ctx.appName || ctx.courseName || ctx.repo || bRow.domain)
              : bRow.domain,
            thumbnailUrl: showTitles && ctx.thumbnailUrl ? ctx.thumbnailUrl : null,
            url: showTitles ? bRow.url : null,
            isShort: false,
            contextBadge: ctx.difficulty || ctx.section || null,
            secondsWatched: secs,
            minutesWatched: mins,
            durationSeconds: ctx.durationSeconds ?? null,
            lastWatchedAt: bRow.last_watched_at,
          });
        }
      }

      unifiedBrowserLogs.sort((a, b) => b.lastWatchedAt.localeCompare(a.lastWatchedAt));

      for (const back of allDailyActivity) {
        dailyBackfillByDate.set(back.study_date, {
          minutes: back.minutes_watched ?? 0,
          completed: back.lessons_completed ?? 0,
          sourceBreakdown: back.source_breakdown ?? {},
        });
      }

      const allDates = new Set<string>([
        ...lectureAggByDate.keys(),
        ...ytStudySecondsByDate.keys(),
        ...browserStudySecondsByDate.keys(),
        ...dailyBackfillByDate.keys(),
      ]);

      const rangeSB: Required<SourceBreakdownSeconds> = {
        hub: 0,
        iitm: 0,
        leetcode: 0,
        github: 0,
        chatgpt: 0,
        gemini: 0,
        other_ai: 0,
        coding_other: 0,
        docs_research: 0,
        desktop_ide: 0,
        desktop_dev: 0,
        desktop_docs: 0,
        desktop_other: 0,
        mobile_study: 0,
        mobile_other: 0,
        yt_study: 0,
        yt_entertainment: 0,
        yt_shorts: 0,
        distraction: 0,
        other: 0,
      };
      const SB_KEYS = Object.keys(rangeSB) as Array<keyof SourceBreakdownSeconds>;

      let todayMinutes = 0;
      let todaySeconds = 0;
      let todayHubSeconds = 0;
      let todayLaptopStudySeconds = 0;
      let todayMobileStudySeconds = 0;
      let windowHubSeconds = 0;
      let windowLaptopStudySeconds = 0;
      let windowMobileStudySeconds = 0;
      let windowTotalStudySeconds = 0;
      const dailyDeviceSplit = new Map<string, { hubMinutes: number; laptopMinutes: number; mobileMinutes: number }>();
      let rangeMinutes = 0;
      let rangeSeconds = 0;
      let rangeLectures = 0;
      let rangeCompleted = 0;

      for (const dateKey of allDates) {
        const lec = lectureAggByDate.get(dateKey);
        const ytStudySecs = ytStudySecondsByDate.get(dateKey) ?? 0;
        const brStudySecs = browserStudySecondsByDate.get(dateKey) ?? 0;
        const back = dailyBackfillByDate.get(dateKey);
        const liveSB = dailyBreakdownByDate.get(dateKey) ?? {};
        const permSB = back?.sourceBreakdown ?? {};

        // Merge permanent rolled-up buckets with live detailed buckets via MAX (zero double-counting!)
        const dayMergedSB: Required<SourceBreakdownSeconds> = {
          hub: Math.max(liveSB.hub ?? 0, permSB.hub ?? 0),
          iitm: Math.max(liveSB.iitm ?? 0, permSB.iitm ?? 0),
          leetcode: Math.max(liveSB.leetcode ?? 0, permSB.leetcode ?? 0),
          github: Math.max(liveSB.github ?? 0, permSB.github ?? 0),
          chatgpt: Math.max(liveSB.chatgpt ?? 0, permSB.chatgpt ?? 0),
          gemini: Math.max(liveSB.gemini ?? 0, permSB.gemini ?? 0),
          other_ai: Math.max(liveSB.other_ai ?? 0, permSB.other_ai ?? 0),
          coding_other: Math.max(liveSB.coding_other ?? 0, permSB.coding_other ?? 0),
          docs_research: Math.max(liveSB.docs_research ?? 0, permSB.docs_research ?? 0),
          desktop_ide: Math.max(liveSB.desktop_ide ?? 0, permSB.desktop_ide ?? 0),
          desktop_dev: Math.max(liveSB.desktop_dev ?? 0, permSB.desktop_dev ?? 0),
          desktop_docs: Math.max(liveSB.desktop_docs ?? 0, permSB.desktop_docs ?? 0),
          desktop_other: Math.max(liveSB.desktop_other ?? 0, permSB.desktop_other ?? 0),
          mobile_study: Math.max(liveSB.mobile_study ?? 0, permSB.mobile_study ?? 0),
          mobile_other: Math.max(liveSB.mobile_other ?? 0, permSB.mobile_other ?? 0),
          yt_study: Math.max(liveSB.yt_study ?? 0, permSB.yt_study ?? 0),
          yt_entertainment: Math.max(liveSB.yt_entertainment ?? 0, permSB.yt_entertainment ?? 0),
          yt_shorts: Math.max(liveSB.yt_shorts ?? 0, permSB.yt_shorts ?? 0),
          distraction: Math.max(liveSB.distraction ?? 0, permSB.distraction ?? 0),
          other: Math.max(liveSB.other ?? 0, permSB.other ?? 0),
        };

        const mergedStudySecs =
          dayMergedSB.hub +
          dayMergedSB.iitm +
          dayMergedSB.leetcode +
          dayMergedSB.github +
          dayMergedSB.chatgpt +
          dayMergedSB.gemini +
          dayMergedSB.other_ai +
          dayMergedSB.coding_other +
          dayMergedSB.docs_research +
          dayMergedSB.desktop_ide +
          dayMergedSB.desktop_dev +
          dayMergedSB.desktop_docs +
          dayMergedSB.mobile_study +
          dayMergedSB.yt_study;

        const effectiveSeconds = Math.max(
          mergedStudySecs,
          (lec?.seconds ?? 0) + ytStudySecs + brStudySecs,
          (back?.minutes ?? 0) * 60
        );
        const effectiveMinutes = secondsToDisplayMinutes(
          effectiveSeconds,
          Math.max(
            (lec?.minutes ?? 0) + Math.round((ytStudySecs + brStudySecs) / 60),
            back?.minutes ?? 0
          )
        );
        const effectiveCompleted = Math.max(lec?.completed ?? 0, back?.completed ?? 0);
        const effectiveLectures = Math.max(lec?.lectures ?? 0, effectiveCompleted);

        heatmap[dateKey] = {
          minutes: effectiveMinutes,
          lectures: effectiveLectures,
          completed: effectiveCompleted,
        };

        const dayLaptopSecs =
          dayMergedSB.iitm +
          dayMergedSB.leetcode +
          dayMergedSB.github +
          dayMergedSB.chatgpt +
          dayMergedSB.gemini +
          dayMergedSB.other_ai +
          dayMergedSB.coding_other +
          dayMergedSB.docs_research +
          dayMergedSB.desktop_ide +
          dayMergedSB.desktop_dev +
          dayMergedSB.desktop_docs +
          dayMergedSB.yt_study;
        const dayHubSecs =
          dayMergedSB.hub + Math.max(0, effectiveSeconds - mergedStudySecs);
        const dayMobileSecs = dayMergedSB.mobile_study;

        windowHubSeconds += dayHubSecs;
        windowLaptopStudySeconds += dayLaptopSecs;
        windowMobileStudySeconds += dayMobileSecs;
        windowTotalStudySeconds += effectiveSeconds;
        dailyDeviceSplit.set(dateKey, {
          hubMinutes: Math.round(dayHubSecs / 60),
          laptopMinutes: Math.round(dayLaptopSecs / 60),
          mobileMinutes: Math.round(dayMobileSecs / 60),
        });

        if (dateKey === windowInfo.todayKey) {
          todayMinutes = effectiveMinutes;
          todaySeconds = effectiveSeconds;
          todayHubSeconds = dayHubSecs;
          todayLaptopStudySeconds = dayLaptopSecs;
          todayMobileStudySeconds = dayMobileSecs;
        }

        if (dateKey >= windowInfo.startDate && dateKey <= windowInfo.endDate) {
          rangeMinutes += effectiveMinutes;
          rangeSeconds += effectiveSeconds;
          rangeLectures += effectiveLectures;
          rangeCompleted += effectiveCompleted;
          for (const k of SB_KEYS) {
            rangeSB[k] += dayMergedSB[k];
          }
          // Attribute any legacy Hub-only backfill surplus cleanly into `hub`
          if (effectiveSeconds > mergedStudySecs) {
            rangeSB.hub += effectiveSeconds - mergedStudySecs;
          }
        }
      }

      // Daily trend series across [trendStart .. endDate]
      const trendEnd =
        windowInfo.range === 'today' || windowInfo.range === 'yesterday' || windowInfo.range === 'date'
          ? windowInfo.endDate
          : windowInfo.todayKey;
      const dailyTrend: Array<{
        date: string;
        minutes: number;
        hubMinutes: number;
        laptopMinutes: number;
        mobileMinutes: number;
        lectures: number;
        completed: number;
      }> = [];
      const ytDailyBreakdown: Array<{
        date: string;
        studyMinutes: number;
        entertainmentMinutes: number;
        shortsMinutes: number;
      }> = [];
      const browserDailyBreakdown: Array<{
        date: string;
        studyMinutes: number;
        distractionMinutes: number;
        shortsMinutes: number;
        otherMinutes: number;
      }> = [];
      let cursor = windowInfo.trendStart;
      let guard = 0;
      while (cursor <= trendEnd && guard < 60) {
        const entry = heatmap[cursor] ?? { minutes: 0, lectures: 0, completed: 0 };
        const split = dailyDeviceSplit.get(cursor) ?? { hubMinutes: 0, laptopMinutes: 0, mobileMinutes: 0 };
        dailyTrend.push({
          date: cursor,
          minutes: entry.minutes,
          hubMinutes: split.hubMinutes,
          laptopMinutes: split.laptopMinutes,
          mobileMinutes: split.mobileMinutes,
          lectures: entry.lectures,
          completed: entry.completed,
        });
        const ytBucket = ytDailyMap.get(cursor);
        const brBucket = browserDailyMap.get(cursor);
        ytDailyBreakdown.push({
          date: cursor,
          studyMinutes: ytBucket ? secondsToDisplayMinutes(ytBucket.studySeconds, 0) : 0,
          entertainmentMinutes: ytBucket ? secondsToDisplayMinutes(ytBucket.entertainmentSeconds, 0) : 0,
          shortsMinutes: ytBucket ? secondsToDisplayMinutes(ytBucket.shortsSeconds, 0) : 0,
        });
        browserDailyBreakdown.push({
          date: cursor,
          studyMinutes: secondsToDisplayMinutes((ytBucket?.studySeconds ?? 0) + (brBucket?.studySeconds ?? 0), 0),
          distractionMinutes: secondsToDisplayMinutes((ytBucket?.entertainmentSeconds ?? 0) + (brBucket?.distractionSeconds ?? 0), 0),
          shortsMinutes: secondsToDisplayMinutes(ytBucket?.shortsSeconds ?? 0, 0),
          otherMinutes: secondsToDisplayMinutes(brBucket?.otherSeconds ?? 0, 0),
        });
        cursor = shiftDateKey(cursor, 1);
        guard += 1;
      }

      const topSites = Array.from(topSitesMap.values())
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, 8);
      const totalBrowserStudySeconds =
        rangeSB.iitm +
        rangeSB.leetcode +
        rangeSB.github +
        rangeSB.chatgpt +
        rangeSB.gemini +
        rangeSB.other_ai +
        rangeSB.coding_other +
        rangeSB.docs_research +
        rangeSB.desktop_ide +
        rangeSB.desktop_dev +
        rangeSB.desktop_docs +
        rangeSB.yt_study;
      const totalOtherNonStudySeconds =
        rangeSB.other + rangeSB.desktop_other;
      const totalDistractionAndSongsSeconds = rangeSB.yt_entertainment + rangeSB.distraction;
      const totalTrackedExtSeconds =
        totalBrowserStudySeconds + totalDistractionAndSongsSeconds + rangeSB.yt_shorts + totalOtherNonStudySeconds;
      const totalTrackedAllSeconds = rangeSB.hub + rangeSB.mobile_study + rangeSB.mobile_other + totalTrackedExtSeconds;

      const subjectBreakdown = Array.from(subjectMap.entries())
        .map(([subject, stats]) => ({
          subject,
          ...stats,
        }))
        .sort((a, b) => b.minutes - a.minutes || b.lectures - a.lectures);

      // Multi-session arbitration respecting shareLectureTitles privacy toggle
      const resolvedView = buildResolvedLiveView(profile, showTitles);
      const safeCurrentlyWatching = resolvedView.currentlyWatching ?? buildSafeCurrentlyWatching(
        profile,
        effectiveLiveStatus,
        showTitles
      );

      // External coding snapshots strictly gated by configured usernames
      const leetcodeSnap = profile.leetcode_username
        ? snapshots.find((s) => s.platform === 'leetcode' && s.username.toLowerCase() === profile.leetcode_username!.toLowerCase()) ??
          snapshots.find((s) => s.platform === 'leetcode') ??
          null
        : null;
      const githubSnap = profile.github_username
        ? snapshots.find((s) => s.platform === 'github' && s.username.toLowerCase() === profile.github_username!.toLowerCase()) ??
          snapshots.find((s) => s.platform === 'github') ??
          null
        : null;

      const hasCoding = Boolean(profile.leetcode_username || profile.github_username);
      const daySpan =
        windowInfo.range === '7d' ? 7 : windowInfo.range === '30d' ? 30 : 1;
      const goalTarget = profile.daily_goal_minutes * daySpan;
      const goalPercent = goalTarget > 0 ? Math.min(100, Math.round((rangeMinutes / goalTarget) * 100)) : 0;

      res.status(200).json({
        serverNow: new Date().toISOString(),
        realtime: getPublicRealtimeConfig(profile.id),
        access: {
          isOwner: access.isOwner,
          grantType: access.grantType,
        },
        profile: {
          handle: profile.handle,
          displayName: profile.display_name,
          avatarUrl: profile.avatar_url,
          bio: profile.bio,
          dailyGoalMinutes: profile.daily_goal_minutes,
          shareLectureTitles: profile.share_lecture_titles,
          liveStatus: resolvedView.effectiveStatus,
          currentlyWatching: safeCurrentlyWatching,
          visibleSessions: resolvedView.visibleSessions,
          backgroundMedia: resolvedView.backgroundMedia,
          currentStreak: profile.current_streak,
          longestStreak: profile.longest_streak,
          lastActiveAt: profile.last_active_at,
          deviceOnlineAt: profile.device_online_at ?? null,
          extLastConnectedAt: profile.ext_last_connected_at ?? null,
          desktopLastConnectedAt: profile.desktop_last_connected_at ?? null,
          mobileLastConnectedAt: profile.mobile_last_connected_at ?? null,
          mobileState: maskMobileStateForViewer(computeEffectiveMobileState(profile), showTitles),
          activeDeviceSource: profile.active_device_source ?? null,
          lastSeenAt: getLastDeviceSeenIso(profile),
          leetcodeUsername: profile.leetcode_username,
          githubUsername: profile.github_username,
          codolioUsername: profile.codolio_username,
        },
        window: {
          range: windowInfo.range,
          startDate: windowInfo.startDate,
          endDate: windowInfo.endDate,
          todayKey: windowInfo.todayKey,
        },
        kpis: {
          totalMinutes: rangeMinutes,
          totalSeconds: rangeSeconds,
          todayMinutes,
          todaySeconds,
          dailyGoalMinutes: profile.daily_goal_minutes,
          goalTargetMinutes: goalTarget,
          goalPercent,
          lecturesWatched: rangeLectures,
          lecturesCompleted: rangeCompleted,
          currentStreak: profile.current_streak,
          longestStreak: profile.longest_streak,
          studyBreakdown: {
            hubSeconds: rangeSB.hub,
            laptopStudySeconds: totalBrowserStudySeconds,
            mobileStudySeconds: rangeSB.mobile_study,
            youtubeStudySeconds: ytStudySeconds,
            totalStudySeconds: rangeSeconds,
          },
          todayStudyBreakdown: {
            hubSeconds: todayHubSeconds,
            laptopStudySeconds: todayLaptopStudySeconds,
            mobileStudySeconds: todayMobileStudySeconds,
            totalStudySeconds: todaySeconds,
          },
          windowTotals: {
            hubSeconds: windowHubSeconds,
            laptopStudySeconds: windowLaptopStudySeconds,
            mobileStudySeconds: windowMobileStudySeconds,
            totalStudySeconds: windowTotalStudySeconds,
          },
          sourceBreakdown: {
            hubSeconds: rangeSB.hub,
            iitmSeconds: rangeSB.iitm,
            leetcodeSeconds: rangeSB.leetcode,
            githubSeconds: rangeSB.github,
            chatgptSeconds: rangeSB.chatgpt,
            geminiSeconds: rangeSB.gemini,
            otherAiSeconds: rangeSB.other_ai,
            codingOtherSeconds: rangeSB.coding_other,
            docsResearchSeconds: rangeSB.docs_research,
            desktopIdeSeconds: rangeSB.desktop_ide,
            desktopDevSeconds: rangeSB.desktop_dev,
            desktopDocsSeconds: rangeSB.desktop_docs,
            desktopOtherSeconds: rangeSB.desktop_other,
            mobileStudySeconds: rangeSB.mobile_study,
            mobileOtherSeconds: rangeSB.mobile_other,
            ytStudySeconds: rangeSB.yt_study,
            ytEntertainmentSeconds: rangeSB.yt_entertainment,
            ytShortsSeconds: rangeSB.yt_shorts,
            distractionSeconds: rangeSB.distraction,
            otherSeconds: totalOtherNonStudySeconds,
            totalStudySeconds: rangeSeconds,
            totalTrackedSeconds: totalTrackedAllSeconds,
          },
        },
        subjectBreakdown,
        dailyTrend,
        heatmap,
        lectureLogs: filteredLogs,
        browserActivity: {
          extConnected: Boolean(profile.ext_token_hash),
          extLastConnectedAt: profile.ext_last_connected_at ?? null,
          desktopConnected: Boolean(profile.desktop_last_connected_at),
          desktopLastConnectedAt: profile.desktop_last_connected_at ?? null,
          retentionDays: 30,
          summary: {
            totalSeconds: totalTrackedExtSeconds,
            studySeconds: totalBrowserStudySeconds,
            distractionSeconds: totalDistractionAndSongsSeconds,
            shortsSeconds: rangeSB.yt_shorts,
            otherSeconds: totalOtherNonStudySeconds,
            totalItems: unifiedBrowserLogs.length,
            studyItems: ytStudyVideos + browserStudyItems,
            distractionItems: ytEntertainmentVideos + browserDistractionItems,
            shortsCount: ytShortsCount,
            otherItems: browserOtherItems,
          },
          topSites,
          dailyBreakdown: browserDailyBreakdown,
          logs: unifiedBrowserLogs,
        },
        mobileActivity: {
          connected: Boolean(profile.mobile_last_connected_at),
          lastConnectedAt: profile.mobile_last_connected_at ?? null,
          retentionDays: 30,
          summary: {
            totalScreenSeconds: mobileTotalSeconds,
            studySeconds: mobileStudySeconds,
            distractionSeconds: mobileDistractionSeconds,
            callsSeconds: mobileCallsSeconds,
            incognitoAlerts: mobileIncognitoCount,
            shortsCount: mobileShortsCount,
            totalItems: mobileLogs.length,
          },
          topApps: Array.from(mobileTopAppsMap.values())
            .sort((a, b) => b.seconds - a.seconds)
            .slice(0, 8),
          dailyBreakdown: Array.from(mobileDailyMap.entries())
            .map(([date, d]) => ({
              date,
              studyMinutes: secondsToDisplayMinutes(d.studySeconds, 0),
              distractionMinutes: secondsToDisplayMinutes(d.distractionSeconds, 0),
              otherMinutes: secondsToDisplayMinutes(d.otherSeconds, 0),
            }))
            .sort((a, b) => a.date.localeCompare(b.date)),
          logs: mobileLogs.sort((a, b) => b.lastWatchedAt.localeCompare(a.lastWatchedAt)),
        },
        youtubeActivity: {
          extConnected: Boolean(profile.ext_token_hash),
          extLastConnectedAt: profile.ext_last_connected_at ?? null,
          summary: {
            totalSeconds: ytTotalSeconds,
            studySeconds: ytStudySeconds,
            entertainmentSeconds: ytEntertainmentSeconds,
            shortsSeconds: ytShortsSeconds,
            totalVideos: ytTotalVideos,
            studyVideos: ytStudyVideos,
            entertainmentVideos: ytEntertainmentVideos,
            shortsCount: ytShortsCount,
          },
          dailyBreakdown: ytDailyBreakdown,
          logs: filteredYtLogs,
        },
        quizLogs: allQuizzes.map((q) => ({
          id: q.id,
          studyDate: q.study_date,
          subjectName: q.subject_name,
          quizTitle: q.quiz_title,
          score: q.score !== null ? Number(q.score) : null,
          maxScore: q.max_score !== null ? Number(q.max_score) : null,
          durationSeconds: q.duration_seconds,
          createdAt: q.created_at,
        })),
        coding: {
          hasCoding,
          codolioUsername: profile.codolio_username,
          leetcodeUsername: profile.leetcode_username,
          githubUsername: profile.github_username,
          leetcode: leetcodeSnap
            ? {
                username: leetcodeSnap.username,
                stats: leetcodeSnap.stats_json,
                syncedAt: leetcodeSnap.synced_at,
              }
            : null,
          github: githubSnap
            ? {
                username: githubSnap.username,
                stats: githubSnap.stats_json,
                syncedAt: githubSnap.synced_at,
              }
            : null,
        },
      });
      return;
    }

    // ── POST ?action=sync-external ────────────────────────────────────────────
    if (action === 'sync-external') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for action=sync-external.');
        return;
      }

      const body = parseJsonBody(req);
      const handleArg = normalizeHandle(body.handle);

      let profile: MonitoredProfileRow | null = null;
      let isOwner = false;

      if (handleArg) {
        profile = await getProfileByHandle(handleArg);
        if (!profile) {
          sendJsonError(res, 404, 'PROFILE_NOT_FOUND', 'Study profile not found.');
          return;
        }
        const access = await resolveViewerAccess(req, profile);
        if (!access.authorized) {
          sendJsonError(res, 401, 'LOCKED', 'Unlock this profile before syncing coding stats.');
          return;
        }
        isOwner = access.isOwner;
      } else {
        const googleUser = await verifyGoogleBearer(req);
        if (!googleUser) {
          sendJsonError(res, 401, 'UNAUTHORIZED', 'Sign in required.');
          return;
        }
        if (!isEmailAllowlisted(googleUser.email)) {
          sendJsonError(res, 403, 'FORBIDDEN', 'This account is not enabled for Study Monitor.');
          return;
        }
        profile = await getProfileByEmailOrSub(googleUser);
        if (!profile) {
          sendJsonError(res, 404, 'PROFILE_REQUIRED', 'Save your profile first.');
          return;
        }
        isOwner = true;
      }

      const existingSnaps = await supabaseRest<ExternalPlatformSnapshotRow[]>(
        `external_platform_snapshots?profile_id=eq.${encodeURIComponent(profile.id)}&select=*`
      );
      const isAuto = body.auto === true;
      const cooldownMs = isAuto
        ? AUTO_SYNC_STALE_MS
        : isOwner && body.force === true
          ? OWNER_SYNC_COOLDOWN_MS
          : VIEWER_SYNC_COOLDOWN_MS;
      const tzRaw = Number(body.tzOffset);
      const tzOffset = Number.isFinite(tzRaw) ? tzRaw : -330;
      const now = Date.now();
      const warnings: string[] = [];

      let leetcodeSnap = existingSnaps.find((s) => s.platform === 'leetcode') ?? null;
      let githubSnap = existingSnaps.find((s) => s.platform === 'github') ?? null;
      let leetcodeCached = false;
      let githubCached = false;

      const tasks: Promise<void>[] = [];

      if (profile.leetcode_username) {
        const lcUser = profile.leetcode_username;
        const stale =
          !leetcodeSnap ||
          leetcodeSnap.username.toLowerCase() !== lcUser.toLowerCase() ||
          now - Date.parse(leetcodeSnap.synced_at) > cooldownMs;

        if (stale) {
          tasks.push(
            (async () => {
              try {
                const fresh = await fetchLeetCodeStats(lcUser, tzOffset);
                const saved = await supabaseRest<ExternalPlatformSnapshotRow[]>(
                  'external_platform_snapshots?on_conflict=profile_id,platform',
                  {
                    method: 'POST',
                    prefer: 'resolution=merge-duplicates,return=representation',
                    body: {
                      profile_id: profile.id,
                      platform: 'leetcode',
                      username: lcUser,
                      stats_json: fresh,
                      synced_at: new Date().toISOString(),
                    },
                  }
                );
                if (saved[0]) leetcodeSnap = saved[0];
              } catch (err) {
                leetcodeCached = Boolean(leetcodeSnap);
                warnings.push(
                  err instanceof Error ? err.message : 'LeetCode is temporarily unavailable.'
                );
              }
            })()
          );
        } else {
          leetcodeCached = true;
        }
      }

      if (profile.github_username) {
        const ghUser = profile.github_username;
        const stale =
          !githubSnap ||
          githubSnap.username.toLowerCase() !== ghUser.toLowerCase() ||
          now - Date.parse(githubSnap.synced_at) > cooldownMs;

        if (stale) {
          tasks.push(
            (async () => {
              try {
                const fresh = await fetchGitHubStats(ghUser, tzOffset);
                const saved = await supabaseRest<ExternalPlatformSnapshotRow[]>(
                  'external_platform_snapshots?on_conflict=profile_id,platform',
                  {
                    method: 'POST',
                    prefer: 'resolution=merge-duplicates,return=representation',
                    body: {
                      profile_id: profile.id,
                      platform: 'github',
                      username: ghUser,
                      stats_json: fresh,
                      synced_at: new Date().toISOString(),
                    },
                  }
                );
                if (saved[0]) githubSnap = saved[0];
              } catch (err) {
                githubCached = Boolean(githubSnap);
                warnings.push(
                  err instanceof Error ? err.message : 'GitHub is temporarily unavailable.'
                );
              }
            })()
          );
        } else {
          githubCached = true;
        }
      }

      await Promise.all(tasks);

      res.status(200).json({
        leetcode:
          profile.leetcode_username && leetcodeSnap
            ? {
                username: leetcodeSnap.username,
                stats: leetcodeSnap.stats_json,
                syncedAt: leetcodeSnap.synced_at,
                cached: leetcodeCached,
              }
            : null,
        github:
          profile.github_username && githubSnap
            ? {
                username: githubSnap.username,
                stats: githubSnap.stats_json,
                syncedAt: githubSnap.synced_at,
                cached: githubCached,
              }
            : null,
        warnings,
      });
      return;
    }

    sendJsonError(
      res,
      400,
      'INVALID_ACTION',
      `Unknown monitor action "${action || '(none)'}".`
    );
  } catch (err) {
    if (err instanceof SupabaseRequestError) {
      sendJsonError(res, err.status, err.code || 'DATABASE_ERROR', err.message);
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal monitor error.';
    sendJsonError(res, 500, 'INTERNAL_ERROR', message);
  }
}
