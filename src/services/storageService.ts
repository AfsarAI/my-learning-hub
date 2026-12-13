import { del, get, set } from 'idb-keyval';
import { createDefaultLearningData } from '../data/defaultCategories';
import type { LearningHubData, YouTubeSearchResult, YouTubeSearchType } from '../types';
import { loadUiPrefs } from './indexedDbService';

const SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_CACHED_SEARCHES = 30;
const GUEST_SEARCH_CACHE_KEY = 'my_learning_hub_guest_search_cache';

export function createInitialData(): LearningHubData {
  const uiPrefs = loadUiPrefs();
  return createDefaultLearningData({
    theme: uiPrefs.theme,
    sidebarCollapsed: uiPrefs.sidebarCollapsed,
    language: uiPrefs.language,
  });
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

function filterValidCacheEntries(raw: unknown): SearchCacheEntry[] {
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
}

async function readSearchCache(scopeKey: string): Promise<SearchCacheEntry[]> {
  if (scopeKey === 'guest') {
    try {
      const raw = window.sessionStorage.getItem(GUEST_SEARCH_CACHE_KEY);
      if (!raw) return [];
      return filterValidCacheEntries(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  try {
    const raw = await get<unknown>(searchCacheIdbKey(scopeKey));
    return filterValidCacheEntries(raw);
  } catch {
    return [];
  }
}

export async function getCachedSearchResults(
  query: string,
  type: YouTubeSearchType,
  scopeKey = 'guest'
): Promise<{ results: YouTubeSearchResult[]; cachedAt: string } | null> {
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

    if (scopeKey === 'guest') {
      window.sessionStorage.setItem(GUEST_SEARCH_CACHE_KEY, JSON.stringify(next));
      return;
    }
    await set(searchCacheIdbKey(scopeKey), next);
  } catch {
    // Ignore non-essential cache errors
  }
}

export async function clearUserSearchCache(scopeKey: string): Promise<void> {
  if (scopeKey === 'guest') {
    try {
      window.sessionStorage.removeItem(GUEST_SEARCH_CACHE_KEY);
    } catch {
      // Ignore
    }
    return;
  }
  try {
    await del(searchCacheIdbKey(scopeKey));
  } catch {
    // Ignore
  }
}
