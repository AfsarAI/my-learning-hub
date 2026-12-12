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

export function normalizeChannelUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('@') && trimmed.length > 1) {
    return `https://www.youtube.com/${trimmed}`;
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
    if (!url.pathname || url.pathname === '/') {
      return null;
    }
    return `https://www.youtube.com${url.pathname}`;
  } catch {
    return null;
  }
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

export function getYouTubeVideoEmbedUrl(videoId: string, autoplay = false): string {
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    autoplay: autoplay ? '1' : '0',
    enablejsapi: '1',
  });
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function getYouTubePlaylistEmbedUrl(playlistId: string, autoplay = false): string {
  const params = new URLSearchParams({
    listType: 'playlist',
    list: playlistId,
    rel: '0',
    modestbranding: '1',
    autoplay: autoplay ? '1' : '0',
    enablejsapi: '1',
  });
  return `https://www.youtube.com/embed?${params.toString()}`;
}
