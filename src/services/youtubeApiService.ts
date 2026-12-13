import type {
  ApiKeyMode,
  ChannelDetails,
  ChannelFeedPlaylist,
  ChannelFeedVideo,
  PlaylistItem,
} from '../types';
import { parseIsoDuration } from '../utils/format';
import { getVideoThumbnailUrl, parseChannelIdentifier } from '../utils/youtubeUrlParser';
import { ApiProxyError, callApiProxy } from './apiProxyClient';
import { isProviderAvailableSync } from './runtimeConfigService';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const MAX_PLAYLIST_VIDEOS = 300;
const VIDEO_BATCH_SIZE = 50;

export interface ResolvedApiKey {
  /** Personal BYOK key only; always empty string in `'shared'` proxy and `'none'` modes. */
  apiKey: string;
  source: 'settings' | 'proxy' | 'none';
  mode: ApiKeyMode;
  available: boolean;
}

export type YouTubeApiAuth = string | ResolvedApiKey;

/**
 * Resolves YouTube Data API v3 execution mode:
 * 1. Personal BYOK `settings.youtubeApiKey` -> mode `'personal'` (direct browser call, unlimited)
 * 2. Shared server proxy (`/api/proxy?provider=youtube`) -> mode `'shared'` (2 searches/day, zero browser key)
 * 3. None -> mode `'none'`
 */
export function resolveYouTubeApiKey(
  settingsApiKey?: string,
  sharedProxyAvailable = isProviderAvailableSync('youtube')
): ResolvedApiKey {
  const fromSettings = (settingsApiKey ?? '').trim();
  if (fromSettings) {
    return {
      apiKey: fromSettings,
      source: 'settings',
      mode: 'personal',
      available: true,
    };
  }
  if (sharedProxyAvailable) {
    return {
      apiKey: '',
      source: 'proxy',
      mode: 'shared',
      available: true,
    };
  }
  return {
    apiKey: '',
    source: 'none',
    mode: 'none',
    available: false,
  };
}

export interface NormalizedYouTubeAuth {
  mode: ApiKeyMode;
  available: boolean;
  directKey: string;
}

export function normalizeYouTubeAuth(auth: YouTubeApiAuth): NormalizedYouTubeAuth {
  if (typeof auth === 'string') {
    const trimmed = auth.trim();
    return {
      mode: trimmed ? 'personal' : 'none',
      available: Boolean(trimmed),
      directKey: trimmed,
    };
  }
  if (auth.mode === 'personal' && auth.apiKey.trim()) {
    return {
      mode: 'personal',
      available: true,
      directKey: auth.apiKey.trim(),
    };
  }
  if (auth.mode === 'shared' && auth.available) {
    return {
      mode: 'shared',
      available: true,
      directKey: '',
    };
  }
  return {
    mode: 'none',
    available: false,
    directKey: '',
  };
}

export interface YouTubeErrorPayload {
  error?: {
    code?: number | string;
    message?: string;
    errors?: { reason?: string }[];
  };
}

export function formatYouTubeApiError(
  status: number,
  payload: YouTubeErrorPayload,
  fallback: string
): string {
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
    return (
      payload.error?.message ||
      'Access denied by YouTube Data API (check API key restrictions or quota).'
    );
  }
  return payload.error?.message || `${fallback} (${status})`;
}

/**
 * Shared executor routing personal BYOK requests directly to Google's API
 * and shared-mode requests seamlessly through `/api/proxy?provider=youtube`.
 */
export async function requestYouTubeApi<T>(
  endpoint: 'channels' | 'playlistItems' | 'playlists' | 'videos' | 'search',
  params: Record<string, string | number | boolean | undefined>,
  auth: YouTubeApiAuth,
  fallbackError: string,
  signal?: AbortSignal
): Promise<T> {
  const normalized = normalizeYouTubeAuth(auth);
  if (!normalized.available || normalized.mode === 'none') {
    throw new Error('YouTube Data API v3 key is required. Add your free key in Settings.');
  }

  if (normalized.mode === 'shared') {
    try {
      return await callApiProxy<T>('youtube', endpoint, params, { signal });
    } catch (err) {
      if (err instanceof ApiProxyError) {
        const errorPayload =
          err.payload && typeof err.payload === 'object'
            ? (err.payload as YouTubeErrorPayload)
            : { error: { code: err.code, message: err.message } };
        throw new Error(formatYouTubeApiError(err.status, errorPayload, err.message || fallbackError));
      }
      throw err;
    }
  }

  const searchParams = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue;
    searchParams.set(k, String(v));
  }
  searchParams.set('key', normalized.directKey);

  const res = await fetch(`${YOUTUBE_API_BASE}/${endpoint}?${searchParams.toString()}`, {
    signal,
  });
  const json = (await res.json()) as T & YouTubeErrorPayload;
  if (!res.ok) {
    throw new Error(formatYouTubeApiError(res.status, json, fallbackError));
  }
  return json;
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
  auth: YouTubeApiAuth,
  existingItems?: PlaylistItem[],
  signal?: AbortSignal
): Promise<FetchedPlaylistBundle> {
  if (!normalizeYouTubeAuth(auth).available) {
    throw new Error('YouTube Data API v3 key is required to sync playlist videos.');
  }

  // 1. Fetch playlist metadata
  const playlistJson = await requestYouTubeApi<PlaylistsListResponse>(
    'playlists',
    {
      part: 'snippet,contentDetails',
      id: playlistId,
    },
    auth,
    'Failed to fetch playlist',
    signal
  );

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
    const itemsJson = await requestYouTubeApi<PlaylistItemsListResponse>(
      'playlistItems',
      {
        part: 'snippet,contentDetails',
        playlistId,
        maxResults: 50,
        ...(pageToken ? { pageToken } : {}),
      },
      auth,
      'Failed to fetch playlist videos',
      signal
    );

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
          entry.snippet?.videoOwnerChannelTitle ||
          entry.snippet?.channelTitle ||
          playlistMeta.snippet?.channelTitle ||
          '',
        thumbnailUrl:
          pickThumbnail(entry.snippet?.thumbnails) || getVideoThumbnailUrl(videoId, 'mqdefault'),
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
  const durationMap = new Map<
    string,
    { seconds: number; formatted: string; channelTitle?: string }
  >();
  const uniqueIds = Array.from(new Set(rawItems.map((item) => item.videoId)));

  for (let i = 0; i < uniqueIds.length; i += VIDEO_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + VIDEO_BATCH_SIZE);
    try {
      const videosJson = await requestYouTubeApi<VideosListResponse>(
        'videos',
        {
          part: 'contentDetails,snippet',
          id: chunk.join(','),
        },
        auth,
        'Failed to fetch video durations',
        signal
      );

      for (const vid of videosJson.items ?? []) {
        if (!vid.id) continue;
        const parsed = parseIsoDuration(vid.contentDetails?.duration);
        durationMap.set(vid.id, {
          seconds: parsed.seconds,
          formatted: parsed.formatted,
          channelTitle: vid.snippet?.channelTitle,
        });
      }
    } catch {
      // Non-blocking fallback if duration lookup fails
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
    pickThumbnail(playlistMeta.snippet?.thumbnails) || finalItems[0]?.thumbnailUrl || '';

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
  auth: YouTubeApiAuth,
  signal?: AbortSignal
): Promise<Map<string, FetchedVideoMetadata>> {
  const result = new Map<string, FetchedVideoMetadata>();
  const uniqueIds = Array.from(new Set(videoIds.map((id) => id.trim()).filter(Boolean)));
  if (!normalizeYouTubeAuth(auth).available || uniqueIds.length === 0) return result;

  for (let i = 0; i < uniqueIds.length; i += VIDEO_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + VIDEO_BATCH_SIZE);
    const json = await requestYouTubeApi<VideosListResponse>(
      'videos',
      {
        part: 'snippet,contentDetails,statistics',
        id: chunk.join(','),
      },
      auth,
      'Failed to fetch video metadata',
      signal
    );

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
        thumbnailUrl:
          pickThumbnail(item.snippet?.thumbnails) || getVideoThumbnailUrl(item.id, 'hqdefault'),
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
  auth: YouTubeApiAuth,
  signal?: AbortSignal
): Promise<FetchedVideoMetadata | null> {
  const map = await fetchVideosBatchMetadata([videoId], auth, signal);
  return map.get(videoId.trim()) ?? null;
}

function mapChannelApiItem(
  item: NonNullable<ChannelsListResponse['items']>[number]
): ChannelDetails | null {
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
  auth: YouTubeApiAuth,
  signal?: AbortSignal
): Promise<ChannelDetails> {
  if (!normalizeYouTubeAuth(auth).available) {
    throw new Error('YouTube Data API v3 key is required to fetch channel metadata.');
  }

  const parsed = parseChannelIdentifier(inputOrChannelId);
  if (!parsed) {
    throw new Error('Could not recognize a valid YouTube channel URL, @handle, or channel ID.');
  }

  const queryChannel = async (
    extraParams: Record<string, string>
  ): Promise<ChannelDetails | null> => {
    const json = await requestYouTubeApi<ChannelsListResponse>(
      'channels',
      {
        part: 'snippet,statistics,contentDetails,brandingSettings',
        ...extraParams,
      },
      auth,
      'Failed to fetch channel details',
      signal
    );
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
      try {
        const searchJson = await requestYouTubeApi<{
          items?: { id?: { channelId?: string } }[];
        }>(
          'search',
          {
            part: 'snippet',
            q: parsed.value,
            type: 'channel',
            maxResults: 1,
          },
          auth,
          'Failed to resolve legacy channel URL',
          signal
        );
        const foundId = searchJson.items?.[0]?.id?.channelId;
        if (foundId) {
          details = await queryChannel({ id: foundId });
        }
      } catch {
        // Ignore legacy fallback failure and throw standard not-found message below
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
  auth: YouTubeApiAuth,
  signal?: AbortSignal
): Promise<Map<string, ChannelDetails>> {
  const map = new Map<string, ChannelDetails>();
  const uniqueIds = Array.from(new Set(channelIds.map((id) => id.trim()).filter(Boolean)));
  if (!normalizeYouTubeAuth(auth).available || uniqueIds.length === 0) return map;

  for (let i = 0; i < uniqueIds.length; i += VIDEO_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + VIDEO_BATCH_SIZE);
    try {
      const json = await requestYouTubeApi<ChannelsListResponse>(
        'channels',
        {
          part: 'snippet,statistics,contentDetails,brandingSettings',
          id: chunk.join(','),
        },
        auth,
        'Failed to fetch channel batch stats',
        signal
      );
      for (const item of json.items ?? []) {
        const mapped = mapChannelApiItem(item);
        if (mapped) map.set(mapped.channelId, mapped);
      }
    } catch {
      continue;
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
  auth: YouTubeApiAuth,
  pageToken?: string,
  maxResults = 20,
  signal?: AbortSignal
): Promise<{ videos: ChannelFeedVideo[]; nextPageToken?: string }> {
  if (!normalizeYouTubeAuth(auth).available) {
    throw new Error('YouTube Data API v3 key is required to load channel videos.');
  }

  const json = await requestYouTubeApi<PlaylistItemsListResponse>(
    'playlistItems',
    {
      part: 'snippet,contentDetails',
      playlistId: uploadsPlaylistId,
      maxResults: Math.min(Math.max(maxResults, 1), 50),
      ...(pageToken ? { pageToken } : {}),
    },
    auth,
    'Failed to fetch channel videos',
    signal
  );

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
      thumbnailUrl:
        pickThumbnail(entry.snippet?.thumbnails) || getVideoThumbnailUrl(videoId, 'hqdefault'),
    });
  }

  const videoMap = await fetchVideosBatchMetadata(
    orderedEntries.map((e) => e.videoId),
    auth,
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
  auth: YouTubeApiAuth,
  pageToken?: string,
  maxResults = 24,
  signal?: AbortSignal
): Promise<{ playlists: ChannelFeedPlaylist[]; nextPageToken?: string }> {
  if (!normalizeYouTubeAuth(auth).available) {
    throw new Error('YouTube Data API v3 key is required to load channel playlists.');
  }

  const json = await requestYouTubeApi<ChannelPlaylistsListResponse>(
    'playlists',
    {
      part: 'snippet,contentDetails',
      channelId,
      maxResults: Math.min(Math.max(maxResults, 1), 50),
      ...(pageToken ? { pageToken } : {}),
    },
    auth,
    'Failed to fetch channel playlists',
    signal
  );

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
 * Fetches top viewed videos for a channel (`search.list` + `videos.list`).
 * MUST ONLY be called on-demand when the user clicks the Popular tab or refreshes it.
 */
export async function fetchChannelPopularVideos(
  channelId: string,
  auth: YouTubeApiAuth,
  maxResults = 16,
  signal?: AbortSignal
): Promise<ChannelFeedVideo[]> {
  if (!normalizeYouTubeAuth(auth).available) {
    throw new Error('YouTube Data API v3 key is required to load popular videos.');
  }

  const json = await requestYouTubeApi<{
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
  }>(
    'search',
    {
      part: 'snippet',
      channelId,
      order: 'viewCount',
      type: 'video',
      maxResults: Math.min(Math.max(maxResults, 1), 25),
    },
    auth,
    'Failed to fetch popular videos',
    signal
  );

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
    auth,
    signal
  );

  return rawEntries.map((entry) => {
    const rich = videoMap.get(entry.videoId);
    return {
      videoId: entry.videoId,
      title: rich?.title || entry.title,
      channelTitle: rich?.channelTitle || entry.channelTitle,
      channelId: rich?.channelId || entry.channelId,
      thumbnailUrl:
        rich?.thumbnailUrl || entry.thumbnailUrl || getVideoThumbnailUrl(entry.videoId, 'hqdefault'),
      publishedAt: rich?.publishedAt || entry.publishedAt,
      durationSeconds: rich?.durationSeconds ?? 0,
      durationFormatted: rich?.durationFormatted ?? '',
      viewCount: rich?.viewCount,
      description: rich?.description,
    };
  });
}

/**
 * Performs a lightweight 1-unit `videos.list` check directly against YouTube
 * to verify whether a personal BYOK API key is valid and permitted on this origin.
 */
export async function testYouTubeApiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  const key = apiKey.trim();
  if (!key) {
    return { ok: false, message: 'Please enter an API key first.' };
  }

  try {
    await requestYouTubeApi<VideosListResponse>(
      'videos',
      { part: 'id', id: 'dQw4w9WgXcQ' },
      key,
      'API key test failed'
    );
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
