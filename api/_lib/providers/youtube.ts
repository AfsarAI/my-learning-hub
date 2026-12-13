import type { ProxyProviderConfig } from './types.js';

export const youtubeProvider: ProxyProviderConfig = {
  id: 'youtube',
  envKey: 'YOUTUBE_API_KEY',
  baseUrl: 'https://www.googleapis.com/youtube/v3',
  auth: {
    type: 'query',
    paramName: 'key',
  },
  allowedMethods: ['GET'],
  allowedEndpoints: ['channels', 'playlistItems', 'playlists', 'videos', 'search'],
  allowedQueryParams: [
    'part',
    'id',
    'forHandle',
    'forUsername',
    'channelId',
    'playlistId',
    'q',
    'type',
    'order',
    'maxResults',
    'pageToken',
    'videoDuration',
    'relevanceLanguage',
    'safeSearch',
    'fields',
  ],
  getCacheControl: (endpoint: string) => {
    if (endpoint === 'search') {
      return 'public, s-maxage=180, stale-while-revalidate=300';
    }
    return 'public, s-maxage=300, stale-while-revalidate=600';
  },
};
