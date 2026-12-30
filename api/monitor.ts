import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  clearPinAttempts,
  delayMs,
  getClientIp,
  hashPin,
  hasSigningSecret,
  isEmailAllowlisted,
  isPinRateLimited,
  readViewerSessionCookie,
  recordFailedPinAttempt,
  setViewerSessionCookie,
  verifyGoogleBearer,
  verifyPin,
} from './_lib/monitor/auth.js';
import { fetchGitHubStats, fetchLeetCodeStats } from './_lib/monitor/externalPlatforms.js';
import {
  isMonitorConfigured,
  SupabaseRequestError,
  supabaseRest,
} from './_lib/monitor/supabase.js';
import type {
  AuthorizedViewerRow,
  CurrentlyWatchingPayload,
  ExternalPlatformSnapshotRow,
  LectureLogRow,
  LiveStatus,
  MonitoredProfileRow,
  QuizLogRow,
  VerifiedGoogleUser,
} from './_lib/monitor/types.js';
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

const LIVE_STALE_MS = 12 * 60 * 1000;
const VIEWER_SYNC_COOLDOWN_MS = 30 * 60 * 1000;
const OWNER_SYNC_COOLDOWN_MS = 2 * 60 * 1000;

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
  if (profile.live_status !== 'watching') return profile.live_status;
  if (!profile.last_active_at) return 'offline';
  const lastMs = Date.parse(profile.last_active_at);
  if (Number.isNaN(lastMs) || Date.now() - lastMs > LIVE_STALE_MS) return 'offline';
  return 'watching';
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
  const bySub = await supabaseRest<MonitoredProfileRow[]>(
    `monitored_profiles?user_sub=eq.${encodeURIComponent(user.sub)}&select=*&limit=1`
  );
  if (bySub[0]) return bySub[0];

  const byEmail = await supabaseRest<MonitoredProfileRow[]>(
    `monitored_profiles?email=eq.${encodeURIComponent(user.email)}&select=*&limit=1`
  );
  return byEmail[0] ?? null;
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
  const profiles = await supabaseRest<MonitoredProfileRow[]>(
    `monitored_profiles?id=in.(${idList})&select=id,handle,display_name,avatar_url,live_status,currently_watching,daily_goal_minutes,current_streak,longest_streak,last_active_at,share_lecture_titles,leetcode_username,github_username`
  );

  const todayKey = getClientTodayKey(tzOffsetMinutes);
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const recentLogs = await supabaseRest<
    Array<{ profile_id: string; study_date: string; minutes_watched: number }>
  >(
    `lecture_logs?profile_id=in.(${idList})&study_date=gte.${yesterdayKey}&select=profile_id,study_date,minutes_watched`
  );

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
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin, Cookie, Authorization');

  if (hasDisallowedExplicitOrigin(req)) {
    sendJsonError(res, 403, 'FORBIDDEN_ORIGIN', 'Origin is not permitted.');
    return;
  }

  const action = readQuery(req, 'action');
  const method = (req.method ?? 'GET').toUpperCase();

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
      const [profile, sharedWithMe] = await Promise.all([
        isAllowed ? getProfileByEmailOrSub(googleUser) : Promise.resolve(null),
        listSharedWithMe(googleUser.email, tzOffset),
      ]);

      const viewers =
        isAllowed && profile
          ? await supabaseRest<AuthorizedViewerRow[]>(
              `authorized_viewers?profile_id=eq.${encodeURIComponent(profile.id)}&select=*&order=created_at.desc`
            )
          : [];

      res.status(200).json({
        isAllowed,
        profile: profile ? sanitizeOwnerProfile(profile) : null,
        viewers: viewers.map(sanitizeViewerRow),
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
        rawStatus === 'watching' || rawStatus === 'idle' || rawStatus === 'offline'
          ? rawStatus
          : 'watching';

      let currentlyWatching: CurrentlyWatchingPayload | null = null;
      if (liveStatus === 'watching' && body.currentlyWatching && typeof body.currentlyWatching === 'object') {
        const cw = body.currentlyWatching as Record<string, unknown>;
        const videoId = sanitizeText(cw.videoId, 64);
        const title = sanitizeText(cw.title, 240);
        if (videoId && title) {
          currentlyWatching = {
            videoId,
            title,
            channelName: sanitizeText(cw.channelName, 120),
            subjectName: sanitizeText(cw.subjectName, 80),
            playlistTitle: sanitizeText(cw.playlistTitle, 160),
            thumbnailUrl: sanitizeHttpUrl(cw.thumbnailUrl),
            startedAt:
              typeof cw.startedAt === 'string' && !Number.isNaN(Date.parse(cw.startedAt))
                ? cw.startedAt
                : new Date().toISOString(),
          };
        }
      }

      const nowIso = new Date().toISOString();
      const rawCurStreak = Number(body.currentStreak);
      const rawMaxStreak = Number(body.longestStreak);

      const profilePatch: Record<string, unknown> = {
        live_status: liveStatus,
        currently_watching: liveStatus === 'watching' ? currentlyWatching : null,
        last_active_at: nowIso,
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

      await supabaseRest(
        `monitored_profiles?id=eq.${encodeURIComponent(profile.id)}`,
        {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: profilePatch,
        }
      );

      // Optional lecture_logs upsert when videoId is present
      const videoId = sanitizeText(body.videoId, 64);
      const title = sanitizeText(body.title, 240);
      const studyDate = isValidDateKey(body.studyDate)
        ? body.studyDate
        : getClientTodayKey(Number(body.tzOffset) || 0);

      if (videoId && title) {
        const rawDelta = Number(body.minutesDelta ?? 0);
        const minutesDelta = Number.isFinite(rawDelta)
          ? Math.max(0, Math.min(30, Math.round(rawDelta)))
          : 0;
        const rawDur = Number(body.durationSeconds);
        const durationSeconds =
          Number.isFinite(rawDur) && rawDur > 0 ? Math.min(86_400, Math.round(rawDur)) : null;

        const existingRows = await supabaseRest<LectureLogRow[]>(
          `lecture_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=eq.${studyDate}&video_id=eq.${encodeURIComponent(videoId)}&select=id,minutes_watched,completed,duration_seconds&limit=1`
        );
        const existingLog = existingRows[0];

        if (existingLog) {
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
                thumbnail_url: sanitizeHttpUrl(body.thumbnailUrl),
                minutes_watched: existingLog.minutes_watched + minutesDelta,
                duration_seconds: durationSeconds ?? existingLog.duration_seconds,
                completed: nextCompleted,
                last_watched_at: nowIso,
              },
            }
          );
        } else {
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
              thumbnail_url: sanitizeHttpUrl(body.thumbnailUrl),
              minutes_watched: minutesDelta,
              duration_seconds: durationSeconds,
              completed: body.completed === true,
              started_at: nowIso,
              last_watched_at: nowIso,
            },
          });
        }
      }

      res.status(200).json({ ok: true });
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

      const [allLogs, allQuizzes, snapshots] = await Promise.all([
        supabaseRest<LectureLogRow[]>(
          `lecture_logs?profile_id=eq.${encodeURIComponent(profile.id)}&study_date=gte.${queryStart}&select=*&order=last_watched_at.desc`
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

      // Build heatmap & trend maps
      const heatmap: Record<string, { minutes: number; lectures: number; completed: number }> = {};
      const subjectMap = new Map<string, { minutes: number; lectures: number; completed: number }>();

      let todayMinutes = 0;
      let rangeMinutes = 0;
      let rangeLectures = 0;
      let rangeCompleted = 0;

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
        durationSeconds: number | null;
        completed: boolean;
        startedAt: string;
        lastWatchedAt: string;
      }> = [];

      for (const row of allLogs) {
        const day = heatmap[row.study_date] ?? { minutes: 0, lectures: 0, completed: 0 };
        day.minutes += row.minutes_watched;
        day.lectures += 1;
        if (row.completed) day.completed += 1;
        heatmap[row.study_date] = day;

        if (row.study_date === windowInfo.todayKey) {
          todayMinutes += row.minutes_watched;
        }

        if (row.study_date >= windowInfo.startDate && row.study_date <= windowInfo.endDate) {
          rangeMinutes += row.minutes_watched;
          rangeLectures += 1;
          if (row.completed) rangeCompleted += 1;

          const subj = row.subject_name?.trim() || 'General';
          const prevSubj = subjectMap.get(subj) ?? { minutes: 0, lectures: 0, completed: 0 };
          prevSubj.minutes += row.minutes_watched;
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
            minutesWatched: row.minutes_watched,
            durationSeconds: row.duration_seconds,
            completed: row.completed,
            startedAt: row.started_at,
            lastWatchedAt: row.last_watched_at,
          });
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
        lectures: number;
        completed: number;
      }> = [];
      let cursor = windowInfo.trendStart;
      let guard = 0;
      while (cursor <= trendEnd && guard < 60) {
        const entry = heatmap[cursor] ?? { minutes: 0, lectures: 0, completed: 0 };
        dailyTrend.push({
          date: cursor,
          minutes: entry.minutes,
          lectures: entry.lectures,
          completed: entry.completed,
        });
        cursor = shiftDateKey(cursor, 1);
        guard += 1;
      }

      const subjectBreakdown = Array.from(subjectMap.entries())
        .map(([subject, stats]) => ({
          subject,
          ...stats,
        }))
        .sort((a, b) => b.minutes - a.minutes || b.lectures - a.lectures);

      // Mask currentlyWatching title if shareLectureTitles is disabled for viewers
      const cw = profile.currently_watching;
      const safeCurrentlyWatching =
        effectiveLiveStatus === 'watching' && cw
          ? showTitles
            ? cw
            : {
                videoId: '',
                title: 'Study Session in Progress',
                channelName: null,
                subjectName: cw.subjectName ?? null,
                playlistTitle: null,
                thumbnailUrl: null,
                startedAt: cw.startedAt,
              }
          : null;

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
          liveStatus: effectiveLiveStatus,
          currentlyWatching: safeCurrentlyWatching,
          currentStreak: profile.current_streak,
          longestStreak: profile.longest_streak,
          lastActiveAt: profile.last_active_at,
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
          todayMinutes,
          dailyGoalMinutes: profile.daily_goal_minutes,
          goalTargetMinutes: goalTarget,
          goalPercent,
          lecturesWatched: rangeLectures,
          lecturesCompleted: rangeCompleted,
          currentStreak: profile.current_streak,
          longestStreak: profile.longest_streak,
        },
        subjectBreakdown,
        dailyTrend,
        heatmap,
        lectureLogs: filteredLogs,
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
      const cooldownMs =
        isOwner && body.force === true ? OWNER_SYNC_COOLDOWN_MS : VIEWER_SYNC_COOLDOWN_MS;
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
                const fresh = await fetchLeetCodeStats(lcUser);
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
                  `LeetCode sync delayed: ${err instanceof Error ? err.message : 'temporarily unavailable'}`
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
                const fresh = await fetchGitHubStats(ghUser);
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
                  `GitHub sync delayed: ${err instanceof Error ? err.message : 'temporarily unavailable'}`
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
