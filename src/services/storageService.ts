import { del, get, set } from 'idb-keyval';
import {
  createDefaultCategories,
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
} from '../data/defaultCategories';
import type { LearningHubData, YouTubeSearchResult, YouTubeSearchType } from '../types';
import { loadUiPrefs } from './indexedDbService';

const SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_CACHED_SEARCHES = 30;

export function createInitialData(): LearningHubData {
  const uiPrefs = loadUiPrefs();
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    categories: createDefaultCategories(),
    playlists: [],
    videos: [],
    channels: [],
    activityLog: {},
    videoNotes: {},
    settings: {
      ...DEFAULT_SETTINGS,
      theme: uiPrefs.theme,
      sidebarCollapsed: uiPrefs.sidebarCollapsed,
      playerPreferences: { ...DEFAULT_SETTINGS.playerPreferences },
      onboarding: { ...DEFAULT_SETTINGS.onboarding },
    },
  };
}

interface SearchCacheEntry {
  key: string;
  query: string;
  type: YouTubeSearchType;
  results: YouTubeSearchResult[];
  cachedAt: string;
}

function searchCacheIdbKey(scopeKey: string): string {
  return `search_cache_${scopeKey}`;
}

async function readSearchCache(scopeKey: string): Promise<SearchCacheEntry[]> {
  try {
    const raw = await get<unknown>(searchCacheIdbKey(scopeKey));
    if (!Array.isArray(raw)) return [];
    const cutoff = Date.now() - SEARCH_CACHE_TTL_MS;
    return raw.filter(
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

export async function getCachedSearchResults(
  query: string,
  type: YouTubeSearchType,
  scopeKey = 'guest'
): Promise<{ results: YouTubeSearchResult[]; cachedAt: string } | null> {
  if (scopeKey === 'guest') return null;
  const cacheKey = `${type}:${query.trim().toLowerCase()}`;
  const entries = await readSearchCache(scopeKey);
  const hit = entries.find((e) => e.key === cacheKey);
  if (!hit) return null;
  return { results: hit.results, cachedAt: hit.cachedAt };
}

export async function setCachedSearchResults(
  query: string,
  type: YouTubeSearchType,
  results: YouTubeSearchResult[],
  scopeKey = 'guest'
): Promise<void> {
  if (scopeKey === 'guest') return;
  try {
    const cacheKey = `${type}:${query.trim().toLowerCase()}`;
    const existing = (await readSearchCache(scopeKey)).filter((e) => e.key !== cacheKey);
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
    await set(searchCacheIdbKey(scopeKey), next);
  } catch {
    // Ignore non-essential cache errors
  }
}

export async function clearUserSearchCache(scopeKey: string): Promise<void> {
  try {
    await del(searchCacheIdbKey(scopeKey));
  } catch {
    // Ignore
  }
}
