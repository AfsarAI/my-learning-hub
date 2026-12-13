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

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const paddedSec = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSec}`;
  }
  return `${minutes}:${paddedSec}`;
}

export function formatStudyMinutes(minutes?: number): string {
  const total = Math.max(0, Math.round(minutes ?? 0));
  if (total === 0) return '0m';
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours === 0) return `${mins}m`;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLastNDays(count: number): { key: string; label: string; shortDate: string }[] {
  const days: { key: string; label: string; shortDate: string }[] = [];
  const now = new Date();
  for (let offset = count - 1; offset >= 0; offset--) {
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    days.push({
      key: getLocalDateKey(d),
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      shortDate: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    });
  }
  return days;
}

export function getLast7Days(): { key: string; label: string }[] {
  return getLastNDays(7);
}

const COMPACT_NUMBER_FORMAT = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatCompactCount(count?: number): string {
  if (count === undefined || !Number.isFinite(count) || count < 0) return '';
  if (count < 1000) return String(Math.round(count));
  return COMPACT_NUMBER_FORMAT.format(count);
}

export function formatViewCount(count?: number): string {
  if (count === undefined || !Number.isFinite(count) || count < 0) return '';
  if (count === 1) return '1 view';
  return `${formatCompactCount(count)} views`;
}

export function formatSubscriberCount(count?: number): string {
  if (count === undefined || !Number.isFinite(count) || count < 0) return '';
  if (count === 1) return '1 subscriber';
  return `${formatCompactCount(count)} subscribers`;
}

export function formatPublishedRelative(isoDate?: string): string {
  if (!isoDate) return '';
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return '';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSeconds < 60) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} minute${diffMinutes === 1 ? '' : 's'} ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${diffWeeks} week${diffWeeks === 1 ? '' : 's'} ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} month${diffMonths === 1 ? '' : 's'} ago`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears} year${diffYears === 1 ? '' : 's'} ago`;
}

export function isShortVideo(title: string, durationSeconds?: number): boolean {
  if (typeof durationSeconds === 'number' && durationSeconds > 0 && durationSeconds <= 61) {
    return true;
  }
  return /#shorts?\b/i.test(title);
}
