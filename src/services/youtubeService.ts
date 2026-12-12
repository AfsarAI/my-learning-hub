import type { YouTubeSearchType } from '../types';
import {
  extractPlaylistId,
  extractVideoId,
  getVideoThumbnailUrl,
  getYouTubePlaylistEmbedUrl,
  getYouTubePlaylistUrl,
  getYouTubeVideoEmbedUrl,
  getYouTubeVideoUrl,
  normalizeChannelUrl,
} from '../utils/youtubeUrlParser';

export const youtubeService = {
  extractVideoId,
  extractPlaylistId,
  normalizeChannelUrl,
  getVideoThumbnailUrl,
  getYouTubeVideoUrl,
  getYouTubePlaylistUrl,
  getYouTubeVideoEmbedUrl,
  getYouTubePlaylistEmbedUrl,

  buildSearchUrl(query: string, type: YouTubeSearchType = 'all'): string {
    const params = new URLSearchParams({ search_query: query.trim() });
    if (type === 'playlist') {
      params.set('sp', 'EgIQAw%3D%3D');
    } else if (type === 'channel') {
      params.set('sp', 'EgIQAg%3D%3D');
    } else if (type === 'video') {
      params.set('sp', 'EgIQAQ%3D%3D');
    }
    return `https://www.youtube.com/results?${params.toString()}`.replace(/%253D/g, '%3D');
  },

  openExternalSearch(query: string, type: YouTubeSearchType = 'all'): void {
    const trimmed = query.trim();
    if (!trimmed) return;
    const url = youtubeService.buildSearchUrl(trimmed, type);
    window.open(url, '_blank', 'noopener,noreferrer');
  },
};
