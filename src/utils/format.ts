export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function formatRelativeTime(isoDate?: string): string {
  if (!isoDate) return 'Never opened';
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return 'Unknown';

  const diffSeconds = Math.floor((Date.now() - time) / 1000);
  if (diffSeconds < 60) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return new Date(isoDate).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(isoDate).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatHeaderDate(): string {
  return new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(isoDate?: string): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Parses an ISO 8601 duration string (e.g. "PT1H5M10S", "PT14M32S", "PT45S")
 * into total seconds and formatted string ("1:05:10", "14:32", "0:45").
 */
export function parseIsoDuration(iso?: string): { seconds: number; formatted: string } {
  if (!iso) return { seconds: 0, formatted: '' };
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return { seconds: 0, formatted: '' };

  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const totalSeconds = hours * 3600 + minutes * 60 + seconds;

  if (totalSeconds <= 0) {
    return { seconds: 0, formatted: '0:00' };
  }

  const paddedSec = String(seconds).padStart(2, '0');
  if (hours > 0) {
    const paddedMin = String(minutes).padStart(2, '0');
    return { seconds: totalSeconds, formatted: `${hours}:${paddedMin}:${paddedSec}` };
  }
  return { seconds: totalSeconds, formatted: `${minutes}:${paddedSec}` };
}

export function formatTotalDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0m';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${Math.max(1, minutes)}m`;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLast7Days(): { key: string; label: string }[] {
  const days: { key: string; label: string }[] = [];
  const now = new Date();
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    days.push({
      key: getLocalDateKey(d),
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
    });
  }
  return days;
}
