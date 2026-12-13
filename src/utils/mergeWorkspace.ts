import { SCHEMA_VERSION } from '../data/defaultCategories';
import type {
  Category,
  Channel,
  DailyActivity,
  LearningHubData,
  Playlist,
  Video,
  VideoNote,
} from '../types';

/**
 * Checks whether a workspace has user-added content beyond the empty default categories.
 */
export function hasUserContent(data: LearningHubData): boolean {
  return (
    data.categories.length > 0 ||
    data.playlists.length > 0 ||
    data.videos.length > 0 ||
    data.channels.length > 0 ||
    Object.keys(data.activityLog).length > 0 ||
    Object.keys(data.videoNotes).length > 0 ||
    Boolean(data.lastPlayed) ||
    Boolean(data.settings.youtubeApiKey.trim())
  );
}

/**
 * Merges a local/guest workspace into an existing cloud workspace without duplicating
 * playlists (by playlistId), videos (by videoId), channels (by channelUrl), or categories.
 */
export function mergeWorkspaces(
  cloud: LearningHubData,
  local: LearningHubData
): LearningHubData {
  // 1. Merge categories by id (and track name->id mapping for remapping local items)
  const categoriesMap = new Map<string, Category>();
  const categoryNameToId = new Map<string, string>();

  for (const cat of cloud.categories) {
    categoriesMap.set(cat.id, cat);
    categoryNameToId.set(cat.name.toLowerCase(), cat.id);
  }

  const localCatIdRemap = new Map<string, string>();
  let nextOrder = cloud.categories.reduce((m, c) => Math.max(m, c.order), -1) + 1;

  for (const localCat of local.categories) {
    if (categoriesMap.has(localCat.id)) {
      localCatIdRemap.set(localCat.id, localCat.id);
      continue;
    }
    const existingSameNameId = categoryNameToId.get(localCat.name.toLowerCase());
    if (existingSameNameId) {
      localCatIdRemap.set(localCat.id, existingSameNameId);
      continue;
    }
    categoriesMap.set(localCat.id, { ...localCat, order: nextOrder++ });
    categoryNameToId.set(localCat.name.toLowerCase(), localCat.id);
    localCatIdRemap.set(localCat.id, localCat.id);
  }

  const mapCatId = (id: string) => localCatIdRemap.get(id) ?? id;

  // 2. Merge playlists by playlistId
  const playlistsByExternalId = new Map<string, Playlist>();
  for (const pl of cloud.playlists) {
    playlistsByExternalId.set(pl.playlistId, pl);
  }
  for (const localPl of local.playlists) {
    const existing = playlistsByExternalId.get(localPl.playlistId);
    if (!existing) {
      playlistsByExternalId.set(localPl.playlistId, {
        ...localPl,
        categoryId: mapCatId(localPl.categoryId),
      });
    } else if ((localPl.items?.length ?? 0) > (existing.items?.length ?? 0)) {
      playlistsByExternalId.set(localPl.playlistId, {
        ...existing,
        items: localPl.items,
        videoCount: localPl.videoCount ?? existing.videoCount,
      });
    }
  }

  // 3. Merge videos by videoId
  const videosByExternalId = new Map<string, Video>();
  for (const vid of cloud.videos) {
    videosByExternalId.set(vid.videoId, vid);
  }
  for (const localVid of local.videos) {
    const existing = videosByExternalId.get(localVid.videoId);
    if (!existing) {
      videosByExternalId.set(localVid.videoId, {
        ...localVid,
        categoryId: mapCatId(localVid.categoryId),
      });
    } else {
      videosByExternalId.set(localVid.videoId, {
        ...existing,
        channelTitle: existing.channelTitle || localVid.channelTitle,
        channelId: existing.channelId || localVid.channelId,
        durationSeconds: existing.durationSeconds ?? localVid.durationSeconds,
        durationFormatted: existing.durationFormatted || localVid.durationFormatted,
        viewCount: existing.viewCount ?? localVid.viewCount,
        publishedAt: existing.publishedAt || localVid.publishedAt,
        completed: Boolean(existing.completed || localVid.completed),
        isFavorite: existing.isFavorite || localVid.isFavorite,
        isWatchLater: existing.isWatchLater || localVid.isWatchLater,
      });
    }
  }

  // 4. Merge channels by channelId or normalized URL
  const channelsByUrl = new Map<string, Channel>();
  const channelsByExternalId = new Map<string, string>();
  for (const ch of cloud.channels) {
    const key = ch.channelUrl.toLowerCase();
    channelsByUrl.set(key, ch);
    if (ch.channelId) {
      channelsByExternalId.set(ch.channelId, key);
    }
  }
  for (const localCh of local.channels) {
    const urlKey = localCh.channelUrl.toLowerCase();
    const matchedUrlKey =
      (localCh.channelId ? channelsByExternalId.get(localCh.channelId) : undefined) ?? urlKey;
    const existing = channelsByUrl.get(matchedUrlKey);
    if (!existing) {
      channelsByUrl.set(urlKey, {
        ...localCh,
        categoryId: mapCatId(localCh.categoryId),
      });
      if (localCh.channelId) {
        channelsByExternalId.set(localCh.channelId, urlKey);
      }
    } else {
      channelsByUrl.set(matchedUrlKey, {
        ...existing,
        channelId: existing.channelId || localCh.channelId,
        handle: existing.handle || localCh.handle,
        avatarUrl: existing.avatarUrl || localCh.avatarUrl,
        bannerUrl: existing.bannerUrl || localCh.bannerUrl,
        subscriberCount: existing.subscriberCount ?? localCh.subscriberCount,
        videoCount: existing.videoCount ?? localCh.videoCount,
        uploadsPlaylistId: existing.uploadsPlaylistId || localCh.uploadsPlaylistId,
        lastMetadataSyncAt: existing.lastMetadataSyncAt || localCh.lastMetadataSyncAt,
      });
    }
  }

  // 5. Merge activityLog by date
  const activityLog: Record<string, DailyActivity> = { ...cloud.activityLog };
  for (const [dateKey, entry] of Object.entries(local.activityLog)) {
    const prev = activityLog[dateKey];
    activityLog[dateKey] = prev
      ? {
          opened: Math.max(prev.opened, entry.opened),
          completed: Math.max(prev.completed, entry.completed),
          ...(Math.max(prev.studyMinutes ?? 0, entry.studyMinutes ?? 0) > 0
            ? { studyMinutes: Math.max(prev.studyMinutes ?? 0, entry.studyMinutes ?? 0) }
            : {}),
        }
      : entry;
  }

  // 6. Merge videoNotes keeping newest updatedAt
  const videoNotes: Record<string, VideoNote> = { ...cloud.videoNotes };
  for (const [videoId, localNote] of Object.entries(local.videoNotes)) {
    const cloudNote = videoNotes[videoId];
    if (
      !cloudNote ||
      new Date(localNote.updatedAt).getTime() > new Date(cloudNote.updatedAt).getTime()
    ) {
      videoNotes[videoId] = localNote;
    }
  }

  // 7. Merge playbackPositions & pick newest lastPlayed (remapping playlist/video id if needed)
  const playbackPositions: Record<string, number> = {
    ...(cloud.playbackPositions ?? {}),
  };
  for (const [vid, pos] of Object.entries(local.playbackPositions ?? {})) {
    const cloudPos = playbackPositions[vid];
    if (cloudPos === undefined || pos > cloudPos) {
      playbackPositions[vid] = pos;
    }
  }

  let lastPlayed = cloud.lastPlayed;
  if (local.lastPlayed) {
    if (
      !lastPlayed ||
      new Date(local.lastPlayed.updatedAt).getTime() > new Date(lastPlayed.updatedAt).getTime()
    ) {
      lastPlayed = local.lastPlayed;
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    categories: Array.from(categoriesMap.values()).sort((a, b) => a.order - b.order),
    playlists: Array.from(playlistsByExternalId.values()),
    videos: Array.from(videosByExternalId.values()),
    channels: Array.from(channelsByUrl.values()),
    activityLog,
    videoNotes,
    ...(lastPlayed ? { lastPlayed } : {}),
    playbackPositions,
    settings: {
      ...cloud.settings,
      youtubeApiKey: cloud.settings.youtubeApiKey || local.settings.youtubeApiKey,
      displayName: cloud.settings.displayName || local.settings.displayName,
      language: cloud.settings.language || local.settings.language || 'en',
    },
  };
}
