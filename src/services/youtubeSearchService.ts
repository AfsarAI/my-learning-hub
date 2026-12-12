import type { YouTubeSearchResult, YouTubeSearchType } from '../types';
import { getCachedSearchResults, setCachedSearchResults } from './storageService';
import {
  fetchChannelsBatchStats,
  fetchVideosBatchMetadata,
  formatYouTubeApiError,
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
  error?: {
    code?: number;
    message?: string;
    errors?: { reason?: string }[];
  };
}

function decodeHtmlEntities(input: string): string {
  if (!input.includes('&')) return input;
  const textarea = document.createElement('textarea');
  textarea.innerHTML = input;
  return textarea.value;
}

export interface SearchApiOptions {
  apiKey: string;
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

/**
 * In-app YouTube Data API v3 `search.list` with per-user IndexedDB caching.
 * Triggered ONLY on explicit form submit (never on keystroke) to protect daily quota.
 */
export async function searchYouTubeApi({
  apiKey,
  query,
  type,
  maxResults = 15,
  bypassCache = false,
  cacheScope = 'guest',
  signal,
}: SearchApiOptions): Promise<SearchApiOutput> {
  const trimmedKey = apiKey.trim();
  const trimmedQuery = query.trim();

  if (!trimmedKey) {
    throw new Error(
      'YouTube Data API v3 key is not configured. Add it in Settings or .env.local to search inside the app.'
    );
  }

  if (!trimmedQuery) {
    return { results: [], fromCache: false };
  }

  if (!bypassCache) {
    const cached = await getCachedSearchResults(trimmedQuery, type, cacheScope);
    if (cached) {
      return { results: cached.results, fromCache: true, cachedAt: cached.cachedAt };
    }
  }

  const apiType = type === 'all' ? 'video,playlist,channel' : type;
  const params = new URLSearchParams({
    part: 'snippet',
    q: trimmedQuery,
    type: apiType,
    maxResults: String(Math.min(Math.max(maxResults, 1), 25)),
    key: trimmedKey,
  });

  const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
    signal,
  });

  const data = (await response.json()) as YouTubeApiResponse;

  if (!response.ok) {
    throw new Error(formatYouTubeApiError(response.status, data, 'YouTube search failed'));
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
  // so search cards immediately render duration pills, view counts, subscriber stats, and Shorts filtering.
  const videoIds = results.filter((r) => r.type === 'video').map((r) => r.id);
  const channelIds = results.filter((r) => r.type === 'channel').map((r) => r.id);

  const [videoMetaMap, channelMetaMap] = await Promise.all([
    videoIds.length > 0
      ? fetchVideosBatchMetadata(videoIds, trimmedKey, signal).catch(() => new Map())
      : Promise.resolve(new Map()),
    channelIds.length > 0
      ? fetchChannelsBatchStats(channelIds, trimmedKey, signal).catch(() => new Map())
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
}
