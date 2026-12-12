import type { PlaylistItem } from '../types';
import { parseIsoDuration } from '../utils/format';
import { getVideoThumbnailUrl } from '../utils/youtubeUrlParser';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const MAX_PLAYLIST_VIDEOS = 300;
const VIDEO_BATCH_SIZE = 50;

export interface ResolvedApiKey {
  apiKey: string;
  source: 'settings' | 'env' | 'none';
}

/**
 * Resolves the YouTube Data API v3 key:
 * 1. LocalStorage `settings.youtubeApiKey` (highest priority)
 * 2. `import.meta.env.VITE_YOUTUBE_API_KEY` (Vite `.env.local` / Vercel env var)
 */
export function resolveYouTubeApiKey(settingsApiKey?: string): ResolvedApiKey {
  const fromSettings = (settingsApiKey ?? '').trim();
  if (fromSettings) {
    return { apiKey: fromSettings, source: 'settings' };
  }
  const fromEnv = (import.meta.env.VITE_YOUTUBE_API_KEY ?? '').trim();
  if (fromEnv) {
    return { apiKey: fromEnv, source: 'env' };
  }
  return { apiKey: '', source: 'none' };
}

interface YouTubeErrorPayload {
  error?: {
    code?: number;
    message?: string;
    errors?: { reason?: string }[];
  };
}

export function formatYouTubeApiError(status: number, payload: YouTubeErrorPayload, fallback: string): string {
  const reason = payload.error?.errors?.[0]?.reason;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return 'YouTube API daily quota exceeded. Cached playlists and saved videos still work normally.';
  }
  if (reason === 'keyInvalid' || status === 400) {
    return payload.error?.message || 'Invalid YouTube Data API v3 key. Check your key in Settings.';
  }
  if (reason === 'playlistNotFound' || status === 404) {
    return 'Playlist not found or set to private on YouTube.';
  }
  if (status === 403) {
    return payload.error?.message || 'Access denied by YouTube Data API (check API key restrictions or quota).';
  }
  return payload.error?.message || `${fallback} (${status})`;
}

interface ThumbnailSet {
  maxres?: { url?: string };
  standard?: { url?: string };
  high?: { url?: string };
  medium?: { url?: string };
  default?: { url?: string };
}

function pickThumbnail(thumbs?: ThumbnailSet): string {
  return (
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.standard?.url ||
    thumbs?.maxres?.url ||
    thumbs?.default?.url ||
    ''
  );
}

interface PlaylistsListResponse extends YouTubeErrorPayload {
  items?: {
    id?: string;
    snippet?: {
      title?: string;
      description?: string;
      channelTitle?: string;
      thumbnails?: ThumbnailSet;
    };
    contentDetails?: {
      itemCount?: number;
    };
  }[];
}

interface PlaylistItemsListResponse extends YouTubeErrorPayload {
  nextPageToken?: string;
  items?: {
    snippet?: {
      title?: string;
      position?: number;
      channelTitle?: string;
      videoOwnerChannelTitle?: string;
      resourceId?: {
        videoId?: string;
      };
      thumbnails?: ThumbnailSet;
    };
    contentDetails?: {
      videoId?: string;
    };
  }[];
}

interface VideosListResponse extends YouTubeErrorPayload {
  items?: {
    id?: string;
    snippet?: {
      title?: string;
      channelTitle?: string;
      thumbnails?: ThumbnailSet;
    };
    contentDetails?: {
      duration?: string;
    };
  }[];
}

export interface FetchedPlaylistBundle {
  playlistId: string;
  title: string;
  description: string;
  channelTitle: string;
  thumbnailUrl: string;
  videoCount: number;
  items: PlaylistItem[];
  skippedUnavailableCount: number;
}

function isUnavailableVideoTitle(title?: string): boolean {
  if (!title) return true;
  const normalized = title.trim().toLowerCase();
  return normalized === 'deleted video' || normalized === 'private video';
}

/**
 * Fetches official playlist metadata (`playlists.list`), paginated items (`playlistItems.list`
 * up to 300 videos), and exact video durations (`videos.list` batched 50 IDs per call).
 */
export async function fetchPlaylistWithItems(
  playlistId: string,
  apiKey: string,
  existingItems?: PlaylistItem[],
  signal?: AbortSignal
): Promise<FetchedPlaylistBundle> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('YouTube Data API v3 key is required to sync playlist videos.');
  }

  // 1. Fetch playlist metadata
  const playlistParams = new URLSearchParams({
    part: 'snippet,contentDetails',
    id: playlistId,
    key,
  });
  const playlistRes = await fetch(`${YOUTUBE_API_BASE}/playlists?${playlistParams.toString()}`, {
    signal,
  });
  const playlistJson = (await playlistRes.json()) as PlaylistsListResponse;

  if (!playlistRes.ok) {
    throw new Error(formatYouTubeApiError(playlistRes.status, playlistJson, 'Failed to fetch playlist'));
  }

  const playlistMeta = playlistJson.items?.[0];
  if (!playlistMeta) {
    throw new Error('Playlist not found on YouTube. It may be private or deleted.');
  }

  // Preserve previous completion state per videoId across syncs
  const completedByVideoId = new Map<string, boolean>();
  for (const prev of existingItems ?? []) {
    if (prev.completed) {
      completedByVideoId.set(prev.videoId, true);
    }
  }

  // 2. Paginate playlistItems.list up to MAX_PLAYLIST_VIDEOS (300)
  const rawItems: {
    videoId: string;
    title: string;
    channelTitle: string;
    thumbnailUrl: string;
    position: number;
  }[] = [];

  let pageToken: string | undefined;
  let skippedUnavailableCount = 0;

  while (rawItems.length + skippedUnavailableCount < MAX_PLAYLIST_VIDEOS) {
    const itemsParams = new URLSearchParams({
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: '50',
      key,
    });
    if (pageToken) {
      itemsParams.set('pageToken', pageToken);
    }

    const itemsRes = await fetch(`${YOUTUBE_API_BASE}/playlistItems?${itemsParams.toString()}`, {
      signal,
    });
    const itemsJson = (await itemsRes.json()) as PlaylistItemsListResponse;

    if (!itemsRes.ok) {
      throw new Error(
        formatYouTubeApiError(itemsRes.status, itemsJson, 'Failed to fetch playlist videos')
      );
    }

    for (const entry of itemsJson.items ?? []) {
      const videoId = entry.contentDetails?.videoId || entry.snippet?.resourceId?.videoId;
      const title = entry.snippet?.title ?? '';

      if (!videoId || isUnavailableVideoTitle(title)) {
        skippedUnavailableCount += 1;
        continue;
      }

      rawItems.push({
        videoId,
        title: title.trim(),
        channelTitle:
          entry.snippet?.videoOwnerChannelTitle || entry.snippet?.channelTitle || playlistMeta.snippet?.channelTitle || '',
        thumbnailUrl: pickThumbnail(entry.snippet?.thumbnails) || getVideoThumbnailUrl(videoId, 'mqdefault'),
        position: rawItems.length,
      });

      if (rawItems.length >= MAX_PLAYLIST_VIDEOS) break;
    }

    pageToken = itemsJson.nextPageToken;
    if (!pageToken || rawItems.length >= MAX_PLAYLIST_VIDEOS) {
      break;
    }
  }

  // 3. Batch video IDs (50 per request) to fetch exact durations via videos.list
  const durationMap = new Map<string, { seconds: number; formatted: string; channelTitle?: string }>();
  const uniqueIds = Array.from(new Set(rawItems.map((item) => item.videoId)));

  for (let i = 0; i < uniqueIds.length; i += VIDEO_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + VIDEO_BATCH_SIZE);
    const videosParams = new URLSearchParams({
      part: 'contentDetails,snippet',
      id: chunk.join(','),
      key,
    });

    const videosRes = await fetch(`${YOUTUBE_API_BASE}/videos?${videosParams.toString()}`, {
      signal,
    });
    const videosJson = (await videosRes.json()) as VideosListResponse;

    if (videosRes.ok) {
      for (const vid of videosJson.items ?? []) {
        if (!vid.id) continue;
        const parsed = parseIsoDuration(vid.contentDetails?.duration);
        durationMap.set(vid.id, {
          seconds: parsed.seconds,
          formatted: parsed.formatted,
          channelTitle: vid.snippet?.channelTitle,
        });
      }
    }
  }

  const finalItems: PlaylistItem[] = rawItems.map((item, idx) => {
    const details = durationMap.get(item.videoId);
    return {
      id: `${item.videoId}-${idx}`,
      videoId: item.videoId,
      title: item.title,
      channelTitle: item.channelTitle || details?.channelTitle || '',
      thumbnailUrl: item.thumbnailUrl,
      durationSeconds: details?.seconds ?? 0,
      durationFormatted: details?.formatted ?? '',
      position: idx,
      completed: completedByVideoId.get(item.videoId) ?? false,
    };
  });

  const bestThumb =
    pickThumbnail(playlistMeta.snippet?.thumbnails) ||
    finalItems[0]?.thumbnailUrl ||
    '';

  return {
    playlistId,
    title: playlistMeta.snippet?.title?.trim() || `Playlist (${playlistId})`,
    description: playlistMeta.snippet?.description?.trim() || '',
    channelTitle: playlistMeta.snippet?.channelTitle?.trim() || '',
    thumbnailUrl: bestThumb,
    videoCount: finalItems.length,
    items: finalItems,
    skippedUnavailableCount,
  };
}

export interface FetchedVideoMetadata {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSeconds: number;
  durationFormatted: string;
}

export async function fetchVideoMetadata(
  videoId: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<FetchedVideoMetadata | null> {
  const key = apiKey.trim();
  if (!key) return null;

  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    id: videoId,
    key,
  });

  const res = await fetch(`${YOUTUBE_API_BASE}/videos?${params.toString()}`, { signal });
  const json = (await res.json()) as VideosListResponse;

  if (!res.ok) {
    throw new Error(formatYouTubeApiError(res.status, json, 'Failed to fetch video metadata'));
  }

  const item = json.items?.[0];
  if (!item) return null;

  const duration = parseIsoDuration(item.contentDetails?.duration);
  return {
    videoId,
    title: item.snippet?.title?.trim() || `Video (${videoId})`,
    channelTitle: item.snippet?.channelTitle?.trim() || '',
    durationSeconds: duration.seconds,
    durationFormatted: duration.formatted,
  };
}

/**
 * Performs a lightweight 1-unit `videos.list` check to verify whether a BYOK
 * YouTube Data API v3 key is valid and permitted on this origin.
 */
export async function testYouTubeApiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  const key = apiKey.trim();
  if (!key) {
    return { ok: false, message: 'Please enter an API key first.' };
  }

  try {
    const params = new URLSearchParams({
      part: 'id',
      id: 'dQw4w9WgXcQ',
      key,
    });
    const res = await fetch(`${YOUTUBE_API_BASE}/videos?${params.toString()}`);
    const json = (await res.json()) as VideosListResponse;

    if (!res.ok) {
      return {
        ok: false,
        message: formatYouTubeApiError(res.status, json, 'API key test failed'),
      };
    }
    return {
      ok: true,
      message: 'Key Valid — YouTube Data API v3 responded cleanly.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error testing YouTube API key.',
    };
  }
}
