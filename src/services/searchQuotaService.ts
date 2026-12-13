import { getLocalDateKey } from '../utils/format';

export const DAILY_SHARED_SEARCH_LIMIT = 2;

const QUOTA_STORAGE_PREFIX = 'mlh_shared_search_quota_';

interface StoredQuotaRecord {
  date: string;
  count: number;
}

export interface SharedSearchQuotaState {
  date: string;
  used: number;
  remaining: number;
  limit: number;
  exhausted: boolean;
}

export class DailySearchQuotaExceededError extends Error {
  readonly quota: SharedSearchQuotaState;

  constructor(quota: SharedSearchQuotaState) {
    super(
      'You used your 2 free YouTube searches for today. Wait 24 hours or add your own free YouTube API key in Settings.'
    );
    this.name = 'DailySearchQuotaExceededError';
    this.quota = quota;
  }
}

function getQuotaKey(scopeKey = 'guest'): string {
  const cleanScope = scopeKey.trim() || 'guest';
  return `${QUOTA_STORAGE_PREFIX}${cleanScope}`;
}

export function getSharedSearchQuota(scopeKey = 'guest'): SharedSearchQuotaState {
  const today = getLocalDateKey();
  let used = 0;

  try {
    const raw = window.localStorage.getItem(getQuotaKey(scopeKey));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredQuotaRecord>;
      if (parsed.date === today && typeof parsed.count === 'number' && Number.isFinite(parsed.count)) {
        used = Math.max(0, Math.min(DAILY_SHARED_SEARCH_LIMIT, Math.floor(parsed.count)));
      }
    }
  } catch {
    used = 0;
  }

  const remaining = Math.max(0, DAILY_SHARED_SEARCH_LIMIT - used);
  return {
    date: today,
    used,
    remaining,
    limit: DAILY_SHARED_SEARCH_LIMIT,
    exhausted: remaining <= 0,
  };
}

export function consumeSharedSearchQuota(scopeKey = 'guest'): SharedSearchQuotaState {
  const current = getSharedSearchQuota(scopeKey);
  const nextUsed = Math.min(DAILY_SHARED_SEARCH_LIMIT, current.used + 1);

  try {
    const payload: StoredQuotaRecord = {
      date: current.date,
      count: nextUsed,
    };
    window.localStorage.setItem(getQuotaKey(scopeKey), JSON.stringify(payload));
  } catch {
    // Ignore localStorage write errors gracefully
  }

  const remaining = Math.max(0, DAILY_SHARED_SEARCH_LIMIT - nextUsed);
  return {
    date: current.date,
    used: nextUsed,
    remaining,
    limit: DAILY_SHARED_SEARCH_LIMIT,
    exhausted: remaining <= 0,
  };
}
