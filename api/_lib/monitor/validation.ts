const RESERVED_HANDLES = new Set([
  'api',
  'admin',
  'auth',
  'categories',
  'category',
  'channel',
  'channels',
  'dashboard',
  'favorites',
  'home',
  'login',
  'monitor',
  'my-dashboard',
  'playlists',
  'privacy',
  'profile',
  'recent',
  'search',
  'settings',
  'terms',
  'u',
  'videos',
  'watch',
  'watch-later',
]);

export function normalizeHandle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/^@+/, '');
  if (cleaned.length < 2 || cleaned.length > 40) return null;
  if (!/^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/.test(cleaned)) return null;
  if (RESERVED_HANDLES.has(cleaned)) return null;
  return cleaned;
}

export function isValidPin(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4,6}$/.test(raw.trim());
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) return null;
  return cleaned;
}

export function normalizePlatformUsername(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^@+/, '');
  if (!cleaned) return null;
  if (!/^[a-zA-Z0-9._-]{1,40}$/.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (!cleaned || cleaned.length > 500) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidDateKey(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const parsed = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw;
}

export function formatUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getClientTodayKey(tzOffsetMinutes = 0): string {
  const safeOffset = Math.max(-840, Math.min(840, Math.round(tzOffsetMinutes)));
  // JS getTimezoneOffset() returns UTC - local (e.g. -330 for IST +05:30)
  const localMs = Date.now() - safeOffset * 60_000;
  return formatUtcDateKey(new Date(localMs));
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUtcDateKey(d);
}
