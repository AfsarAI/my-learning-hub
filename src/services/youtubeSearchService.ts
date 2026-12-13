import type { ApiKeyMode, YouTubeSearchResult, YouTubeSearchType } from '../types';
import {
  consumeSharedSearchQuota,
  DailySearchQuotaExceededError,
  getSharedSearchQuota,
} from './searchQuotaService';
import { getCachedSearchResults, setCachedSearchResults } from './storageService';
import {
  fetchChannelsBatchStats,
  fetchVideosBatchMetadata,
  normalizeYouTubeAuth,
  requestYouTubeApi,
  type YouTubeApiAuth,
} from './youtubeApiService';

interface YouTubeApiSearchItem {
  id?: {
    kind?: string;
    videoId?: string;
    playlistId?: string;
    channelId?: string;
  };
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    channelId?: string;
    publishedAt?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
}

interface YouTubeApiResponse {
  items?: YouTubeApiSearchItem[];
}

function decodeHtmlEntities(input: string): string {
  if (!input.includes('&')) return input;
  const textarea = document.createElement('textarea');
  textarea.innerHTML = input;
  return textarea.value;
}

export interface SearchApiOptions {
  apiAuth?: YouTubeApiAuth;
  apiKey?: string;
  apiKeyMode?: ApiKeyMode;
  query: string;
  type: YouTubeSearchType;
  maxResults?: number;
  bypassCache?: boolean;
  cacheScope?: string;
  signal?: AbortSignal;
}

export interface SearchApiOutput {
  results: YouTubeSearchResult[];
  fromCache: boolean;
  cachedAt?: string;
}

const inFlightSearches = new Map<string, Promise<SearchApiOutput>>();

function resolveSearchAuth(
  apiAuth?: YouTubeApiAuth,
  apiKey?: string,
  apiKeyMode?: ApiKeyMode
): YouTubeApiAuth {
  if (apiAuth !== undefined) {
    return apiAuth;
  }
  const trimmedKey = (apiKey ?? '').trim();
  const mode: ApiKeyMode = apiKeyMode ?? (trimmedKey ? 'personal' : 'none');
  if (mode === 'personal' && trimmedKey) {
    return { apiKey: trimmedKey, source: 'settings', mode: 'personal', available: true };
  }
  if (mode === 'shared') {
    return { apiKey: '', source: 'proxy', mode: 'shared', available: true };
  }
  return { apiKey: '', source: 'none', mode: 'none', available: false };
}

/**
 * In-app YouTube Data API v3 `search.list` with per-user caching and smart shared-mode quota.
 * - Cached queries NEVER deduct a daily shared search.
 * - Personal BYOK keys call YouTube directly and are unlimited.
 * - Shared proxy mode calls `/api/proxy?provider=youtube&endpoint=search` and is capped at 2 live searches/day per user.
 */
export async function searchYouTubeApi({
  apiAuth,
  apiKey,
  apiKeyMode,
  query,
  type,
  maxResults = 15,
  bypassCache = false,
  cacheScope = 'guest',
  signal,
}: SearchApiOptions): Promise<SearchApiOutput> {
  const auth = resolveSearchAuth(apiAuth, apiKey, apiKeyMode);
  const normalizedAuth = normalizeYouTubeAuth(auth);
  const trimmedQuery = query.trim();

  if (!normalizedAuth.available || normalizedAuth.mode === 'none') {
    throw new Error(
      'YouTube Data API v3 key is not configured. Add your free key in Settings to search inside the app.'
    );
  }

  if (!trimmedQuery) {
    return { results: [], fromCache: false };
  }

  // 1. Always check 6-hour cache first — cached results never consume daily shared searches
  if (!bypassCache) {
    const cached = await getCachedSearchResults(trimmedQuery, type, cacheScope);
    if (cached) {
      return { results: cached.results, fromCache: true, cachedAt: cached.cachedAt };
    }
  }

  // 2. Enforce 2 live searches/day cap on shared mode only
  if (normalizedAuth.mode === 'shared') {
    const quota = getSharedSearchQuota(cacheScope);
    if (quota.exhausted) {
      throw new DailySearchQuotaExceededError(quota);
    }
  }

  const inflightKey = `${normalizedAuth.mode}:${cacheScope}:${type}:${trimmedQuery.toLowerCase()}`;
  const existingFlight = inFlightSearches.get(inflightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const runLiveSearch = async (): Promise<SearchApiOutput> => {
    const apiType = type === 'all' ? 'video,playlist,channel' : type;

    const data = await requestYouTubeApi<YouTubeApiResponse>(
      'search',
      {
        part: 'snippet',
        q: trimmedQuery,
        type: apiType,
        maxResults: Math.min(Math.max(maxResults, 1), 25),
      },
      auth,
      'YouTube search failed',
      signal
    );

    // Consume 1 shared search only after a successful live search.list response
    if (normalizedAuth.mode === 'shared') {
      consumeSharedSearchQuota(cacheScope);
    }

    const items = data.items ?? [];
    const results: YouTubeSearchResult[] = [];

    for (const item of items) {
      const snippet = item.snippet;
      if (!snippet || !item.id) continue;

      let itemType: 'video' | 'playlist' | 'channel' | null = null;
      let id: string | undefined;

      if (item.id.videoId || item.id.kind === 'youtube#video') {
        itemType = 'video';
        id = item.id.videoId;
      } else if (item.id.playlistId || item.id.kind === 'youtube#playlist') {
        itemType = 'playlist';
        id = item.id.playlistId;
      } else if (item.id.channelId || item.id.kind === 'youtube#channel') {
        itemType = 'channel';
        id = item.id.channelId;
      }

      if (!itemType || !id) continue;

      const url =
        itemType === 'video'
          ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`
          : itemType === 'playlist'
            ? `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}`
            : `https://www.youtube.com/channel/${encodeURIComponent(id)}`;

      const thumbnailUrl =
        snippet.thumbnails?.high?.url ||
        snippet.thumbnails?.medium?.url ||
        snippet.thumbnails?.default?.url ||
        '';

      results.push({
        id,
        type: itemType,
        title: decodeHtmlEntities(snippet.title ?? 'Untitled'),
        description: decodeHtmlEntities(snippet.description ?? ''),
        channelTitle: decodeHtmlEntities(snippet.channelTitle ?? ''),
        channelId: itemType === 'channel' ? id : snippet.channelId,
        thumbnailUrl,
        publishedAt: snippet.publishedAt ?? '',
        url,
      });
    }

    // Enrich returned video IDs (1 unit batch) and channel IDs (1 unit batch)
    const videoIds = results.filter((r) => r.type === 'video').map((r) => r.id);
    const channelIds = results.filter((r) => r.type === 'channel').map((r) => r.id);

    const [videoMetaMap, channelMetaMap] = await Promise.all([
      videoIds.length > 0
        ? fetchVideosBatchMetadata(videoIds, auth, signal).catch(() => new Map())
        : Promise.resolve(new Map()),
      channelIds.length > 0
        ? fetchChannelsBatchStats(channelIds, auth, signal).catch(() => new Map())
        : Promise.resolve(new Map()),
    ]);

    const enrichedResults: YouTubeSearchResult[] = results.map((r) => {
      if (r.type === 'video') {
        const meta = videoMetaMap.get(r.id);
        if (!meta) return r;
        return {
          ...r,
          title: meta.title || r.title,
          channelTitle: meta.channelTitle || r.channelTitle,
          channelId: meta.channelId || r.channelId,
          durationSeconds: meta.durationSeconds,
          durationFormatted: meta.durationFormatted,
          viewCount: meta.viewCount,
        };
      }
      if (r.type === 'channel') {
        const ch = channelMetaMap.get(r.id);
        if (!ch) return r;
        return {
          ...r,
          title: ch.title || r.title,
          thumbnailUrl: ch.avatarUrl || r.thumbnailUrl,
          subscriberCount: ch.subscriberCount,
          videoCount: ch.videoCount,
        };
      }
      return r;
    });

    await setCachedSearchResults(trimmedQuery, type, enrichedResults, cacheScope);
    return { results: enrichedResults, fromCache: false };
  };

  const promise = runLiveSearch().finally(() => {
    inFlightSearches.delete(inflightKey);
  });
  inFlightSearches.set(inflightKey, promise);
  return promise;
}
