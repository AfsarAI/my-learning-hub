export const MAX_HEARTBEAT_DELTA_SEC = 45;
export const WALL_CLOCK_GRACE_FACTOR = 1.15;

export interface SafeStudyDeltaParams {
  rawDelta: unknown;
  liveStatus?: string | null;
  isVideoOrMedia?: boolean;
  hasVideoElement?: boolean;
  isPlaying?: boolean | null;
  mediaState?: string | null;
  isIdle?: boolean;
  lastWatchedAt?: string | null;
  nowMs?: number;
  maxDeltaSec?: number;
}

/**
 * Shared server-side study-time integrity guard:
 * - Paused / non-advancing video lectures ALWAYS credit 0 seconds.
 * - Away / idle / offline heartbeats ALWAYS credit 0 seconds.
 * - Hard-caps every heartbeat delta at <= 45s (blocks lid-close / sleep-wake spikes).
 * - Clamps against actual server wall-clock elapsed time since `last_watched_at`
 *   (blocks concurrent double-counting like 3,141s inside a 2,529s wall span!).
 */
export function computeSafeStudySecondsDelta(params: SafeStudyDeltaParams): number {
  const num = Number(params.rawDelta ?? 0);
  if (!Number.isFinite(num) || num <= 0) return 0;

  if (params.isIdle === true) return 0;

  const status = (params.liveStatus ?? '').trim().toLowerCase();
  if (status === 'paused' || status === 'away' || status === 'idle' || status === 'offline') {
    return 0;
  }

  const mediaState = (params.mediaState ?? '').trim().toLowerCase();
  const isMediaSession = Boolean(params.isVideoOrMedia || params.hasVideoElement);
  if (isMediaSession && (params.isPlaying === false || mediaState === 'paused' || mediaState === 'ended')) {
    return 0;
  }

  const cap =
    typeof params.maxDeltaSec === 'number' && Number.isFinite(params.maxDeltaSec) && params.maxDeltaSec > 0
      ? Math.min(MAX_HEARTBEAT_DELTA_SEC, Math.floor(params.maxDeltaSec))
      : MAX_HEARTBEAT_DELTA_SEC;

  let delta = Math.min(cap, Math.round(num));

  if (params.lastWatchedAt) {
    const prevMs = Date.parse(params.lastWatchedAt);
    const nowMs = params.nowMs ?? Date.now();
    if (!Number.isNaN(prevMs) && nowMs > 0) {
      const elapsedSec = (nowMs - prevMs) / 1000;
      if (elapsedSec < 0.5) {
        return 0;
      }
      if (elapsedSec < cap) {
        delta = Math.min(delta, Math.ceil(elapsedSec * WALL_CLOCK_GRACE_FACTOR));
      }
    }
  }

  return Math.max(0, delta);
}

/**
 * Pure helper for checking whether an active browser page should credit study time
 * (used by both extension tests and server-side verification).
 */
export function shouldCreditBrowserStudyDelta(params: {
  hasVideoElement: boolean;
  isPlaying: boolean;
  userIdleSec: number;
  idleCutoffSec?: number;
}): boolean {
  const cutoff = params.idleCutoffSec ?? 120;
  if (params.hasVideoElement) {
    return params.isPlaying === true;
  }
  return params.userIdleSec < cutoff;
}
