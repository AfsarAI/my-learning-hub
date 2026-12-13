import type {
  ApiKeyMode,
  ChannelDetails,
  ChannelFeedPlaylist,
  ChannelFeedVideo,
  PlaylistItem,
} from '../types';
import { parseIsoDuration } from '../utils/format';
import { getVideoThumbnailUrl, parseChannelIdentifier } from '../utils/youtubeUrlParser';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const MAX_PLAYLIST_VIDEOS = 300;
const VIDEO_BATCH_SIZE = 50;

export interface ResolvedApiKey {
  apiKey: string;
  source: 'settings' | 'env' | 'none';
  mode: ApiKeyMode;
}

/**
 * Resolves the YouTube Data API v3 key:
 * 1. Personal BYOK `settings.youtubeApiKey` -> mode `'personal'` (unlimited)
 * 2. Shared fallback `import.meta.env.VITE_YOUTUBE_API_KEY` -> mode `'shared'` (2 searches/day)
 * 3. None -> mode `'none'`
 */
export function resolveYouTubeApiKey(settingsApiKey?: string): ResolvedApiKey {
  const fromSettings = (settingsApiKey ?? '').trim();
  if (fromSettings) {
    return { apiKey: fromSettings, source: 'settings', mode: 'personal' };
  }
  const fromEnv = (import.meta.env.VITE_YOUTUBE_API_KEY ?? '').trim();
  if (fromEnv) {
    return { apiKey: fromEnv, source: 'env', mode: 'shared' };
  }
  return { apiKey: '', source: 'none', mode: 'none' };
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
    return 'YouTube API daily quota exceeded. Cached channels, playlists, and saved videos still work normally.';
  }
  if (reason === 'keyInvalid' || status === 400) {
    return payload.error?.message || 'Invalid YouTube Data API v3 key. Check your key in Settings.';
  }
  if (reason === 'playlistNotFound') {
    return 'Playlist not found or set to private on YouTube.';
  }
  if (reason === 'channelNotFound' || status === 404) {
    return 'YouTube resource not found or set to private.';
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
      description?: string;
      channelTitle?: string;
      channelId?: string;
      publishedAt?: string;
      thumbnails?: ThumbnailSet;
    };
    contentDetails?: {
      duration?: string;
    };
    statistics?: {
      viewCount?: string;
    };
  }[];
}

interface ChannelsListResponse extends YouTubeErrorPayload {
  items?: {
    id?: string;
    snippet?: {
      title?: string;
      description?: string;
      customUrl?: string;
      publishedAt?: string;
      thumbnails?: ThumbnailSet;
    };
    statistics?: {
      viewCount?: string;
      subscriberCount?: string;
      hiddenSubscriberCount?: boolean;
      videoCount?: string;
    };
    contentDetails?: {
      relatedPlaylists?: {
        uploads?: string;
      };
    };
    brandingSettings?: {
      image?: {
        bannerExternalUrl?: string;
      };
    };
  }[];
}

interface ChannelPlaylistsListResponse extends YouTubeErrorPayload {
  nextPageToken?: string;
  items?: {
    id?: string;
    snippet?: {
      title?: string;
      description?: string;
      channelTitle?: string;
      channelId?: string;
      publishedAt?: string;
      thumbnails?: ThumbnailSet;
    };
    contentDetails?: {
      itemCount?: number;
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
  description: string;
  channelTitle: string;
  channelId?: string;
  thumbnailUrl: string;
  durationSeconds: number;
  durationFormatted: string;
  viewCount?: number;
  publishedAt?: string;
}

export async function fetchVideosBatchMetadata(
  videoIds: string[],
  apiKey: string,
  signal?: AbortSignal
): Promise<Map<string, FetchedVideoMetadata>> {
  const result = new Map<string, FetchedVideoMetadata>();
  const key = apiKey.trim();
  const uniqueIds = Array.from(new Set(videoIds.map((id) => id.trim()).filter(Boolean)));
  if (!key || uniqueIds.length === 0) return result;

  for (let i = 0; i < uniqueIds.length; i += VIDEO_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + VIDEO_BATCH_SIZE);
    const params = new URLSearchParams({
      part: 'snippet,contentDetails,statistics',
      id: chunk.join(','),
      key,
    });
    const res = await fetch(`${YOUTUBE_API_BASE}/videos?${params.toString()}`, { signal });
    const json = (await res.json()) as VideosListResponse;

    if (!res.ok) {
      throw new Error(formatYouTubeApiError(res.status, json, 'Failed to fetch video metadata'));
    }

    for (const item of json.items ?? []) {
      if (!item.id) continue;
      const duration = parseIsoDuration(item.contentDetails?.duration);
      const rawViewCount = item.statistics?.viewCount ? Number(item.statistics.viewCount) : undefined;
      result.set(item.id, {
        videoId: item.id,
        title: item.snippet?.title?.trim() || `Video (${item.id})`,
        description: item.snippet?.description?.trim() || '',
        channelTitle: item.snippet?.channelTitle?.trim() || '',
        channelId: item.snippet?.channelId?.trim() || undefined,
        thumbnailUrl: pickThumbnail(item.snippet?.thumbnails) || getVideoThumbnailUrl(item.id, 'hqdefault'),
        durationSeconds: duration.seconds,
        durationFormatted: duration.formatted,
        viewCount: rawViewCount !== undefined && Number.isFinite(rawViewCount) ? rawViewCount : undefined,
        publishedAt: item.snippet?.publishedAt || undefined,
      });
    }
  }

  return result;
}

export async function fetchVideoMetadata(
  videoId: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<FetchedVideoMetadata | null> {
  const map = await fetchVideosBatchMetadata([videoId], apiKey, signal);
  return map.get(videoId.trim()) ?? null;
}

function mapChannelApiItem(item: NonNullable<ChannelsListResponse['items']>[number]): ChannelDetails | null {
  if (!item.id) return null;
  const subCount =
    item.statistics?.hiddenSubscriberCount || !item.statistics?.subscriberCount
      ? undefined
      : Number(item.statistics.subscriberCount);
  const vidCount = item.statistics?.videoCount ? Number(item.statistics.videoCount) : undefined;
  const totalViews = item.statistics?.viewCount ? Number(item.statistics.viewCount) : undefined;
  const customUrl = item.snippet?.customUrl?.trim() || undefined;
  const handle = customUrl
    ? customUrl.startsWith('@')
      ? customUrl
      : `@${customUrl}`
    : undefined;

  return {
    channelId: item.id,
    title: item.snippet?.title?.trim() || 'YouTube Channel',
    handle,
    customUrl,
    description: item.snippet?.description?.trim() || '',
    avatarUrl: pickThumbnail(item.snippet?.thumbnails),
    bannerUrl: item.brandingSettings?.image?.bannerExternalUrl?.trim() || undefined,
    subscriberCount: subCount !== undefined && Number.isFinite(subCount) ? subCount : undefined,
    videoCount: vidCount !== undefined && Number.isFinite(vidCount) ? vidCount : undefined,
    viewCount: totalViews !== undefined && Number.isFinite(totalViews) ? totalViews : undefined,
    uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads?.trim() || undefined,
  };
}

/**
 * Resolves any YouTube channel URL, @handle, or UC... channelId via `channels.list` (1 unit).
 * Falls back to `search.list` ONLY for legacy `/c/` names that don't resolve via `forHandle`.
 */
export async function resolveAndFetchChannel(
  inputOrChannelId: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<ChannelDetails> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('YouTube Data API v3 key is required to fetch channel metadata.');
  }

  const parsed = parseChannelIdentifier(inputOrChannelId);
  if (!parsed) {
    throw new Error('Could not recognize a valid YouTube channel URL, @handle, or channel ID.');
  }

  const queryChannel = async (extraParams: Record<string, string>): Promise<ChannelDetails | null> => {
    const params = new URLSearchParams({
      part: 'snippet,statistics,contentDetails,brandingSettings',
      ...extraParams,
      key,
    });
    const res = await fetch(`${YOUTUBE_API_BASE}/channels?${params.toString()}`, { signal });
    const json = (await res.json()) as ChannelsListResponse;
    if (!res.ok) {
      throw new Error(formatYouTubeApiError(res.status, json, 'Failed to fetch channel details'));
    }
    const first = json.items?.[0];
    return first ? mapChannelApiItem(first) : null;
  };

  let details: ChannelDetails | null = null;

  if (parsed.type === 'id') {
    details = await queryChannel({ id: parsed.value });
  } else if (parsed.type === 'handle') {
    const withAt = parsed.value.startsWith('@') ? parsed.value : `@${parsed.value}`;
    details = await queryChannel({ forHandle: withAt });
  } else if (parsed.type === 'username') {
    details = await queryChannel({ forUsername: parsed.value });
    if (!details) {
      details = await queryChannel({ forHandle: `@${parsed.value}` });
    }
  } else {
    // Legacy custom name (/c/name or /name): try cheap 1-unit forHandle first
    details = await queryChannel({ forHandle: `@${parsed.value}` });
    if (!details) {
      details = await queryChannel({ forUsername: parsed.value });
    }
    if (!details) {
      // Final fallback for unmigrated legacy /c/ URLs: search.list?type=channel (100 units)
      const searchParams = new URLSearchParams({
        part: 'snippet',
        q: parsed.value,
        type: 'channel',
        maxResults: '1',
        key,
      });
      const searchRes = await fetch(`${YOUTUBE_API_BASE}/search?${searchParams.toString()}`, { signal });
      const searchJson = (await searchRes.json()) as {
        items?: { id?: { channelId?: string } }[];
      } & YouTubeErrorPayload;
      if (searchRes.ok && searchJson.items?.[0]?.id?.channelId) {
        details = await queryChannel({ id: searchJson.items[0].id.channelId });
      }
    }
  }

  if (!details) {
    throw new Error('Channel not found on YouTube. Double-check the handle or URL.');
  }

  return details;
}

export async function fetchChannelsBatchStats(
  channelIds: string[],
  apiKey: string,
  signal?: AbortSignal
): Promise<Map<string, ChannelDetails>> {
  const map = new Map<string, ChannelDetails>();
  const key = apiKey.trim();
  const uniqueIds = Array.from(new Set(channelIds.map((id) => id.trim()).filter(Boolean)));
  if (!key || uniqueIds.length === 0) return map;

  for (let i = 0; i < uniqueIds.length; i += VIDEO_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + VIDEO_BATCH_SIZE);
    const params = new URLSearchParams({
      part: 'snippet,statistics,contentDetails,brandingSettings',
      id: chunk.join(','),
      key,
    });
    const res = await fetch(`${YOUTUBE_API_BASE}/channels?${params.toString()}`, { signal });
    const json = (await res.json()) as ChannelsListResponse;
    if (!res.ok) continue;
    for (const item of json.items ?? []) {
      const mapped = mapChannelApiItem(item);
      if (mapped) map.set(mapped.channelId, mapped);
    }
  }
  return map;
}

/**
 * Fetches latest uploads for a channel via its `uploadsPlaylistId` (~2 API units total:
 * `playlistItems.list` 1 unit + `videos.list` 1 unit). NEVER uses `search.list`.
 */
export async function fetchChannelLatestVideos(
  uploadsPlaylistId: string,
  apiKey: string,
  pageToken?: string,
  maxResults = 20,
  signal?: AbortSignal
): Promise<{ videos: ChannelFeedVideo[]; nextPageToken?: string }> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('YouTube Data API v3 key is required to load channel videos.');
  }

  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: String(Math.min(Math.max(maxResults, 1), 50)),
    key,
  });
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const res = await fetch(`${YOUTUBE_API_BASE}/playlistItems?${params.toString()}`, { signal });
  const json = (await res.json()) as PlaylistItemsListResponse;

  if (!res.ok) {
    throw new Error(formatYouTubeApiError(res.status, json, 'Failed to fetch channel videos'));
  }

  const orderedEntries: {
    videoId: string;
    title: string;
    channelTitle: string;
    thumbnailUrl: string;
  }[] = [];

  for (const entry of json.items ?? []) {
    const videoId = entry.contentDetails?.videoId || entry.snippet?.resourceId?.videoId;
    const title = entry.snippet?.title ?? '';
    if (!videoId || isUnavailableVideoTitle(title)) continue;
    orderedEntries.push({
      videoId,
      title: title.trim(),
      channelTitle: entry.snippet?.videoOwnerChannelTitle || entry.snippet?.channelTitle || '',
      thumbnailUrl: pickThumbnail(entry.snippet?.thumbnails) || getVideoThumbnailUrl(videoId, 'hqdefault'),
    });
  }

  const videoMap = await fetchVideosBatchMetadata(
    orderedEntries.map((e) => e.videoId),
    key,
    signal
  );

  const videos: ChannelFeedVideo[] = orderedEntries.map((entry) => {
    const rich = videoMap.get(entry.videoId);
    return {
      videoId: entry.videoId,
      title: rich?.title || entry.title,
      channelTitle: rich?.channelTitle || entry.channelTitle,
      channelId: rich?.channelId || '',
      thumbnailUrl: rich?.thumbnailUrl || entry.thumbnailUrl,
      publishedAt: rich?.publishedAt || '',
      durationSeconds: rich?.durationSeconds ?? 0,
      durationFormatted: rich?.durationFormatted ?? '',
      viewCount: rich?.viewCount,
      description: rich?.description,
    };
  });

  return {
    videos,
    nextPageToken: json.nextPageToken,
  };
}

/**
 * Fetches structured playlists belonging to a channel (1 unit per page).
 */
export async function fetchChannelPlaylists(
  channelId: string,
  apiKey: string,
  pageToken?: string,
  maxResults = 24,
  signal?: AbortSignal
): Promise<{ playlists: ChannelFeedPlaylist[]; nextPageToken?: string }> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('YouTube Data API v3 key is required to load channel playlists.');
  }

  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    channelId,
    maxResults: String(Math.min(Math.max(maxResults, 1), 50)),
    key,
  });
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const res = await fetch(`${YOUTUBE_API_BASE}/playlists?${params.toString()}`, { signal });
  const json = (await res.json()) as ChannelPlaylistsListResponse;

  if (!res.ok) {
    throw new Error(formatYouTubeApiError(res.status, json, 'Failed to fetch channel playlists'));
  }

  const playlists: ChannelFeedPlaylist[] = [];
  for (const item of json.items ?? []) {
    if (!item.id) continue;
    playlists.push({
      playlistId: item.id,
      title: item.snippet?.title?.trim() || 'Untitled Playlist',
      channelTitle: item.snippet?.channelTitle?.trim() || '',
      channelId: item.snippet?.channelId?.trim() || channelId,
      thumbnailUrl: pickThumbnail(item.snippet?.thumbnails),
      itemCount: item.contentDetails?.itemCount ?? 0,
      description: item.snippet?.description?.trim() || '',
      publishedAt: item.snippet?.publishedAt || undefined,
    });
  }

  return {
    playlists,
    nextPageToken: json.nextPageToken,
  };
}

/**
 * Fetches top viewed videos for a channel (100 units `search.list` + 1 unit `videos.list`).
 * MUST ONLY be called on-demand when the user clicks the Popular tab or refreshes it.
 */
export async function fetchChannelPopularVideos(
  channelId: string,
  apiKey: string,
  maxResults = 16,
  signal?: AbortSignal
): Promise<ChannelFeedVideo[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('YouTube Data API v3 key is required to load popular videos.');
  }

  const params = new URLSearchParams({
    part: 'snippet',
    channelId,
    order: 'viewCount',
    type: 'video',
    maxResults: String(Math.min(Math.max(maxResults, 1), 25)),
    key,
  });

  const res = await fetch(`${YOUTUBE_API_BASE}/search?${params.toString()}`, { signal });
  const json = (await res.json()) as {
    items?: {
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        channelId?: string;
        publishedAt?: string;
        thumbnails?: ThumbnailSet;
      };
    }[];
  } & YouTubeErrorPayload;

  if (!res.ok) {
    throw new Error(formatYouTubeApiError(res.status, json, 'Failed to fetch popular videos'));
  }

  const rawEntries = (json.items ?? [])
    .map((item) => ({
      videoId: item.id?.videoId || '',
      title: item.snippet?.title?.trim() || '',
      channelTitle: item.snippet?.channelTitle?.trim() || '',
      channelId: item.snippet?.channelId?.trim() || channelId,
      publishedAt: item.snippet?.publishedAt || '',
      thumbnailUrl: pickThumbnail(item.snippet?.thumbnails),
    }))
    .filter((entry) => Boolean(entry.videoId));

  const videoMap = await fetchVideosBatchMetadata(
    rawEntries.map((e) => e.videoId),
    key,
    signal
  );

  return rawEntries.map((entry) => {
    const rich = videoMap.get(entry.videoId);
    return {
      videoId: entry.videoId,
      title: rich?.title || entry.title,
      channelTitle: rich?.channelTitle || entry.channelTitle,
      channelId: rich?.channelId || entry.channelId,
      thumbnailUrl: rich?.thumbnailUrl || entry.thumbnailUrl || getVideoThumbnailUrl(entry.videoId, 'hqdefault'),
      publishedAt: rich?.publishedAt || entry.publishedAt,
      durationSeconds: rich?.durationSeconds ?? 0,
      durationFormatted: rich?.durationFormatted ?? '',
      viewCount: rich?.viewCount,
      description: rich?.description,
    };
  });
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
