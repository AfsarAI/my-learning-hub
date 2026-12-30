import type { LiveStatus, MonitoredProfileRow } from './types.js';

export const DEVICE_ONLINE_STALE_MS = 120 * 1000; // Offline only when all sources silent > 120s
export const LIVE_ACTIVITY_STALE_MS = 95 * 1000; // Active/watching falls back to online/away after 95s

function parseMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function getLastDeviceSeenIso(
  profile: Pick<
    MonitoredProfileRow,
    'device_online_at' | 'last_active_at' | 'ext_last_connected_at' | 'desktop_last_connected_at'
  >
): string | null {
  const candidates = [
    profile.device_online_at,
    profile.last_active_at,
    profile.ext_last_connected_at,
    profile.desktop_last_connected_at,
  ].filter((v): v is string => Boolean(v));
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => parseMs(b) - parseMs(a));
  return candidates[0];
}

/**
 * Separates device reachability (`device_online_at` / keep-alive pings) from
 * active lecture/window telemetry (`last_active_at`).
 *
 * Guarantees:
 * - Voice dictation on Gemini / reading PDFs with idle keep-alive -> `'away'` (NOT `'offline'`)
 * - Explicit shutdown or >120s silence across ALL sources -> `'offline'`
 */
export function computeEffectiveLiveStatus(
  profile: Pick<
    MonitoredProfileRow,
    | 'live_status'
    | 'currently_watching'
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

  // Truly offline if all signals have been silent for > 120 seconds
  if (latestAnyMs === 0 || nowMs - latestAnyMs > DEVICE_ONLINE_STALE_MS) {
    return 'offline';
  }

  const isDeviceFresh = deviceMs > 0 && nowMs - deviceMs <= DEVICE_ONLINE_STALE_MS;
  const isActivityFresh = activeMs > 0 && nowMs - activeMs <= LIVE_ACTIVITY_STALE_MS;

  if (profile.live_status === 'offline') {
    // Only stay online if a newer keep-alive ping arrived after the offline signal
    if (isDeviceFresh && deviceMs > activeMs + 5_000) {
      return 'online';
    }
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

  // 'watching' | 'active'
  if (isActivityFresh) {
    if (profile.currently_watching?.isPlaying === false) {
      return 'paused';
    }
    return 'watching';
  }

  return isDeviceFresh ? 'away' : 'offline';
}
