import {
  createDefaultCategories,
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
} from '../data/defaultCategories';
import type { LearningHubData, YouTubeSearchResult, YouTubeSearchType } from '../types';
import { validateImportedData } from '../utils/validation';

const STORAGE_KEY = 'my_learning_hub_data';
const SEARCH_CACHE_KEY = 'my_learning_hub_search_cache';
const SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_CACHED_SEARCHES = 30;

export function createInitialData(): LearningHubData {
  return {
    schemaVersion: SCHEMA_VERSION,
    categories: createDefaultCategories(),
    playlists: [],
    videos: [],
    channels: [],
    activityLog: {},
    settings: { ...DEFAULT_SETTINGS },
  };
}

export interface StorageLoadResult {
  data: LearningHubData;
  warning?: string;
}

export function loadData(): StorageLoadResult {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialData();
      saveData(initial);
      return { data: initial };
    }

    const parsed: unknown = JSON.parse(raw);
    const result = validateImportedData(parsed);

    if (!result.valid || !result.data) {
      try {
        window.localStorage.setItem(`${STORAGE_KEY}_corrupted_backup`, raw);
      } catch {
        // Ignore quota errors while saving backup
      }
      const initial = createInitialData();
      saveData(initial);
      return {
        data: initial,
        warning:
          'Stored data appeared corrupted and was reset to defaults. A raw copy was kept in localStorage.',
      };
    }

    return { data: result.data };
  } catch {
    return {
      data: createInitialData(),
      warning: 'Unable to read from browser LocalStorage. Starting with default workspace.',
    };
  }
}

export interface StorageSaveResult {
  ok: boolean;
  error?: string;
}

export function saveData(data: LearningHubData): StorageSaveResult {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return { ok: true };
  } catch (err) {
    const isQuotaError =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');

    return {
      ok: false,
      error: isQuotaError
        ? 'Browser storage quota exceeded. Please export a backup and remove unused items.'
        : 'Failed to save changes to browser LocalStorage.',
    };
  }
}

export function clearStoredData(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(SEARCH_CACHE_KEY);
  } catch {
    // Ignore storage errors on clear
  }
}

export function getStorageUsageBytes(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) ?? '';
    return new Blob([raw]).size;
  } catch {
    return 0;
  }
}

interface SearchCacheEntry {
  key: string;
  query: string;
  type: YouTubeSearchType;
  results: YouTubeSearchResult[];
  cachedAt: string;
}

function readSearchCache(): SearchCacheEntry[] {
  try {
    const raw = window.localStorage.getItem(SEARCH_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - SEARCH_CACHE_TTL_MS;
    return parsed.filter(
      (entry): entry is SearchCacheEntry =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof entry.key === 'string' &&
        Array.isArray(entry.results) &&
        typeof entry.cachedAt === 'string' &&
        new Date(entry.cachedAt).getTime() > cutoff
    );
  } catch {
    return [];
  }
}

export function getCachedSearchResults(
  query: string,
  type: YouTubeSearchType
): { results: YouTubeSearchResult[]; cachedAt: string } | null {
  const cacheKey = `${type}:${query.trim().toLowerCase()}`;
  const entries = readSearchCache();
  const hit = entries.find((e) => e.key === cacheKey);
  if (!hit) return null;
  return { results: hit.results, cachedAt: hit.cachedAt };
}

export function setCachedSearchResults(
  query: string,
  type: YouTubeSearchType,
  results: YouTubeSearchResult[]
): void {
  try {
    const cacheKey = `${type}:${query.trim().toLowerCase()}`;
    const existing = readSearchCache().filter((e) => e.key !== cacheKey);
    const next: SearchCacheEntry[] = [
      {
        key: cacheKey,
        query: query.trim(),
        type,
        results,
        cachedAt: new Date().toISOString(),
      },
      ...existing,
    ].slice(0, MAX_CACHED_SEARCHES);
    window.localStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota failures for non-essential search cache
  }
}
