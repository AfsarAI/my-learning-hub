const YOUTUBE_VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_PLAYLIST_ID_REGEX = /^[a-zA-Z0-9_-]{10,64}$/;

export function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    const hostname = url.hostname.replace(/^www\./, '').toLowerCase();

    if (hostname === 'youtu.be') {
      const candidate = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return YOUTUBE_VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }

    const isYouTube =
      hostname === 'youtube.com' ||
      hostname === 'm.youtube.com' ||
      hostname === 'music.youtube.com' ||
      hostname === 'youtube-nocookie.com';

    if (!isYouTube) return null;

    const vParam = url.searchParams.get('v');
    if (vParam && YOUTUBE_VIDEO_ID_REGEX.test(vParam)) {
      return vParam;
    }

    const segments = url.pathname.split('/').filter(Boolean);
    if (
      segments.length >= 2 &&
      ['shorts', 'embed', 'live', 'v'].includes(segments[0])
    ) {
      const candidate = segments[1];
      return YOUTUBE_VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }

    return null;
  } catch {
    return null;
  }
}

export function extractPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_PLAYLIST_ID_REGEX.test(trimmed) && !trimmed.includes('/') && !trimmed.includes('.')) {
    return trimmed;
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    const hostname = url.hostname.replace(/^www\./, '').toLowerCase();
    const isYouTube =
      hostname === 'youtube.com' ||
      hostname === 'm.youtube.com' ||
      hostname === 'music.youtube.com' ||
      hostname === 'youtube-nocookie.com' ||
      hostname === 'youtu.be';

    if (!isYouTube) return null;

    const listParam = url.searchParams.get('list');
    if (listParam && YOUTUBE_PLAYLIST_ID_REGEX.test(listParam)) {
      return listParam;
    }

    return null;
  } catch {
    return null;
  }
}

const YOUTUBE_CHANNEL_ID_REGEX = /^UC[a-zA-Z0-9_-]{22}$/;
const CHANNEL_SUBTABS = new Set(['featured', 'videos', 'shorts', 'streams', 'playlists', 'community', 'channels', 'about', 'releases', 'podcasts', 'store']);

export interface ParsedChannelIdentifier {
  type: 'id' | 'handle' | 'username' | 'custom';
  value: string;
  normalizedUrl: string;
}

export function parseChannelIdentifier(input: string): ParsedChannelIdentifier | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_CHANNEL_ID_REGEX.test(trimmed)) {
    return {
      type: 'id',
      value: trimmed,
      normalizedUrl: `https://www.youtube.com/channel/${trimmed}`,
    };
  }

  if (trimmed.startsWith('@') && trimmed.length > 1 && !trimmed.includes('/')) {
    const cleanHandle = trimmed.replace(/\/+$/, '');
    return {
      type: 'handle',
      value: cleanHandle,
      normalizedUrl: `https://www.youtube.com/${cleanHandle}`,
    };
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    const hostname = url.hostname.replace(/^www\./, '').toLowerCase();
    if (hostname !== 'youtube.com' && hostname !== 'm.youtube.com') {
      return null;
    }

    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return null;

    if (segments[0].startsWith('@') && segments[0].length > 1) {
      const handle = segments[0];
      return {
        type: 'handle',
        value: handle,
        normalizedUrl: `https://www.youtube.com/${handle}`,
      };
    }

    if (segments[0] === 'channel' && segments[1] && YOUTUBE_CHANNEL_ID_REGEX.test(segments[1])) {
      return {
        type: 'id',
        value: segments[1],
        normalizedUrl: `https://www.youtube.com/channel/${segments[1]}`,
      };
    }

    if (segments[0] === 'c' && segments[1]) {
      return {
        type: 'custom',
        value: segments[1],
        normalizedUrl: `https://www.youtube.com/c/${segments[1]}`,
      };
    }

    if (segments[0] === 'user' && segments[1]) {
      return {
        type: 'username',
        value: segments[1],
        normalizedUrl: `https://www.youtube.com/user/${segments[1]}`,
      };
    }

    // Legacy vanity path youtube.com/SomeChannelName(/videos)
    const first = segments[0];
    if (!['watch', 'playlist', 'shorts', 'results', 'feed', 'embed', 'live', 'clip'].includes(first.toLowerCase())) {
      const second = segments[1]?.toLowerCase();
      if (!second || CHANNEL_SUBTABS.has(second)) {
        return {
          type: 'custom',
          value: first,
          normalizedUrl: `https://www.youtube.com/${first}`,
        };
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function normalizeChannelUrl(input: string): string | null {
  const parsed = parseChannelIdentifier(input);
  if (parsed) return parsed.normalizedUrl;

  const trimmed = input.trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    const hostname = url.hostname.replace(/^www\./, '').toLowerCase();
    if (hostname !== 'youtube.com' && hostname !== 'm.youtube.com') {
      return null;
    }
    if (!url.pathname || url.pathname === '/') {
      return null;
    }
    return `https://www.youtube.com${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export function getYouTubeChannelUrl(channelId: string): string {
  return `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;
}

export function getVideoThumbnailUrl(videoId: string, quality: 'mqdefault' | 'hqdefault' | 'maxresdefault' = 'hqdefault'): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${quality}.jpg`;
}

export function getYouTubeVideoUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function getYouTubePlaylistUrl(playlistId: string): string {
  return `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
}

export function getYouTubeVideoEmbedUrl(
  videoId: string,
  autoplay = false,
  startSeconds = 0,
  origin?: string
): string {
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    autoplay: autoplay ? '1' : '0',
    enablejsapi: '1',
  });
  if (startSeconds > 0) {
    params.set('start', String(Math.floor(startSeconds)));
  }
  if (origin) {
    params.set('origin', origin);
  }
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function getYouTubePlaylistEmbedUrl(
  playlistId: string,
  autoplay = false,
  origin?: string
): string {
  const params = new URLSearchParams({
    listType: 'playlist',
    list: playlistId,
    rel: '0',
    modestbranding: '1',
    autoplay: autoplay ? '1' : '0',
    enablejsapi: '1',
  });
  if (origin) {
    params.set('origin', origin);
  }
  return `https://www.youtube.com/embed?${params.toString()}`;
}
