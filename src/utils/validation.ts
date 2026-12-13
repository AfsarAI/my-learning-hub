import { DEFAULT_SETTINGS, SCHEMA_VERSION } from '../data/defaultCategories';
import type {
  AppLanguage,
  Category,
  CategoryAccent,
  CategoryIconName,
  Channel,
  DailyActivity,
  LastPlayedItem,
  LearningHubData,
  OnboardingPreferences,
  Playlist,
  PlaylistItem,
  Settings,
  StudyReminderSettings,
  SyncIntervalMinutes,
  SyncMode,
  ThemeMode,
  Video,
  VideoNote,
} from '../types';
import { CATEGORY_ACCENTS } from './categoryAccents';
import { CATEGORY_ICON_MAP } from './icons';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidTheme(value: unknown): value is ThemeMode {
  return value === 'dark' || value === 'light' || value === 'system';
}

function isValidIcon(value: unknown): value is CategoryIconName {
  return isString(value) && value in CATEGORY_ICON_MAP;
}

function isValidAccent(value: unknown): value is CategoryAccent {
  return isString(value) && value in CATEGORY_ACCENTS;
}

export function validateCategory(raw: unknown): Category | null {
  if (!isObject(raw)) return null;
  if (!isString(raw.id) || !isString(raw.name) || !raw.name.trim()) return null;
  const now = new Date().toISOString();
  return {
    id: raw.id,
    name: raw.name.trim(),
    icon: isValidIcon(raw.icon) ? raw.icon : 'BookOpen',
    accent: isValidAccent(raw.accent) ? raw.accent : undefined,
    description: isString(raw.description) ? raw.description : '',
    createdAt: isString(raw.createdAt) ? raw.createdAt : now,
    updatedAt: isString(raw.updatedAt) ? raw.updatedAt : now,
    order: isNumber(raw.order) ? raw.order : 0,
  };
}

export function validatePlaylistItem(raw: unknown, fallbackIndex = 0): PlaylistItem | null {
  if (!isObject(raw)) return null;
  if (!isString(raw.videoId) || !raw.videoId.trim()) return null;
  return {
    id: isString(raw.id) && raw.id ? raw.id : raw.videoId,
    videoId: raw.videoId.trim(),
    title: isString(raw.title) && raw.title.trim() ? raw.title.trim() : `Video (${raw.videoId})`,
    channelTitle: isString(raw.channelTitle) ? raw.channelTitle : '',
    thumbnailUrl: isString(raw.thumbnailUrl) ? raw.thumbnailUrl : '',
    durationSeconds: isNumber(raw.durationSeconds) ? raw.durationSeconds : 0,
    durationFormatted: isString(raw.durationFormatted) ? raw.durationFormatted : '',
    position: isNumber(raw.position) ? raw.position : fallbackIndex,
    completed: isBoolean(raw.completed) ? raw.completed : false,
  };
}

export function validatePlaylist(raw: unknown): Playlist | null {
  if (!isObject(raw)) return null;
  if (!isString(raw.id) || !isString(raw.playlistId) || !isString(raw.categoryId)) return null;
  const now = new Date().toISOString();
  const items = Array.isArray(raw.items)
    ? raw.items
        .map((item, idx) => validatePlaylistItem(item, idx))
        .filter((item): item is PlaylistItem => item !== null)
    : undefined;

  return {
    id: raw.id,
    title: isString(raw.title) && raw.title.trim() ? raw.title.trim() : `Playlist (${raw.playlistId})`,
    playlistId: raw.playlistId.trim(),
    thumbnailUrl: isString(raw.thumbnailUrl) && raw.thumbnailUrl.trim() ? raw.thumbnailUrl.trim() : undefined,
    channelTitle: isString(raw.channelTitle) && raw.channelTitle.trim() ? raw.channelTitle.trim() : undefined,
    videoCount: isNumber(raw.videoCount) ? raw.videoCount : items?.length,
    items,
    skippedUnavailableCount: isNumber(raw.skippedUnavailableCount) ? raw.skippedUnavailableCount : undefined,
    lastSyncedAt: isString(raw.lastSyncedAt) ? raw.lastSyncedAt : undefined,
    lastWatchedVideoId: isString(raw.lastWatchedVideoId) ? raw.lastWatchedVideoId : undefined,
    categoryId: raw.categoryId,
    description: isString(raw.description) ? raw.description : '',
    isFavorite: isBoolean(raw.isFavorite) ? raw.isFavorite : false,
    createdAt: isString(raw.createdAt) ? raw.createdAt : now,
    updatedAt: isString(raw.updatedAt) ? raw.updatedAt : now,
    lastAccessedAt: isString(raw.lastAccessedAt) ? raw.lastAccessedAt : undefined,
  };
}

export function validateVideo(raw: unknown): Video | null {
  if (!isObject(raw)) return null;
  if (!isString(raw.id) || !isString(raw.videoId) || !isString(raw.categoryId)) return null;
  const now = new Date().toISOString();
  return {
    id: raw.id,
    title: isString(raw.title) && raw.title.trim() ? raw.title.trim() : `Video (${raw.videoId})`,
    videoId: raw.videoId.trim(),
    channelTitle: isString(raw.channelTitle) && raw.channelTitle.trim() ? raw.channelTitle.trim() : undefined,
    channelId: isString(raw.channelId) && raw.channelId.trim() ? raw.channelId.trim() : undefined,
    durationSeconds: isNumber(raw.durationSeconds) ? raw.durationSeconds : undefined,
    durationFormatted: isString(raw.durationFormatted) && raw.durationFormatted.trim() ? raw.durationFormatted.trim() : undefined,
    viewCount: isNumber(raw.viewCount) && raw.viewCount >= 0 ? raw.viewCount : undefined,
    publishedAt: isString(raw.publishedAt) && raw.publishedAt.trim() ? raw.publishedAt.trim() : undefined,
    completed: isBoolean(raw.completed) ? raw.completed : false,
    categoryId: raw.categoryId,
    description: isString(raw.description) ? raw.description : '',
    isFavorite: isBoolean(raw.isFavorite) ? raw.isFavorite : false,
    isWatchLater: isBoolean(raw.isWatchLater) ? raw.isWatchLater : false,
    createdAt: isString(raw.createdAt) ? raw.createdAt : now,
    updatedAt: isString(raw.updatedAt) ? raw.updatedAt : now,
    lastAccessedAt: isString(raw.lastAccessedAt) ? raw.lastAccessedAt : undefined,
  };
}

export function validateChannel(raw: unknown): Channel | null {
  if (!isObject(raw)) return null;
  if (!isString(raw.id) || !isString(raw.name) || !isString(raw.channelUrl) || !isString(raw.categoryId)) return null;
  const now = new Date().toISOString();
  return {
    id: raw.id,
    name: raw.name.trim(),
    channelUrl: raw.channelUrl.trim(),
    channelId: isString(raw.channelId) && raw.channelId.trim() ? raw.channelId.trim() : undefined,
    handle: isString(raw.handle) && raw.handle.trim() ? raw.handle.trim() : undefined,
    avatarUrl: isString(raw.avatarUrl) && raw.avatarUrl.trim() ? raw.avatarUrl.trim() : undefined,
    bannerUrl: isString(raw.bannerUrl) && raw.bannerUrl.trim() ? raw.bannerUrl.trim() : undefined,
    subscriberCount: isNumber(raw.subscriberCount) && raw.subscriberCount >= 0 ? raw.subscriberCount : undefined,
    videoCount: isNumber(raw.videoCount) && raw.videoCount >= 0 ? raw.videoCount : undefined,
    uploadsPlaylistId: isString(raw.uploadsPlaylistId) && raw.uploadsPlaylistId.trim() ? raw.uploadsPlaylistId.trim() : undefined,
    lastMetadataSyncAt: isString(raw.lastMetadataSyncAt) && raw.lastMetadataSyncAt.trim() ? raw.lastMetadataSyncAt.trim() : undefined,
    categoryId: raw.categoryId,
    description: isString(raw.description) ? raw.description : '',
    createdAt: isString(raw.createdAt) ? raw.createdAt : now,
    updatedAt: isString(raw.updatedAt) ? raw.updatedAt : now,
  };
}

export function validateActivityLog(raw: unknown): Record<string, DailyActivity> {
  if (!isObject(raw)) return {};
  const result: Record<string, DailyActivity> = {};
  for (const [dateKey, entry] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !isObject(entry)) continue;
    result[dateKey] = {
      opened: isNumber(entry.opened) && entry.opened >= 0 ? entry.opened : 0,
      completed: isNumber(entry.completed) && entry.completed >= 0 ? entry.completed : 0,
      ...(isNumber(entry.studyMinutes) && entry.studyMinutes >= 0
        ? { studyMinutes: Math.round(entry.studyMinutes) }
        : {}),
    };
  }
  return result;
}

export function validateVideoNotes(raw: unknown): Record<string, VideoNote> {
  if (!isObject(raw)) return {};
  const result: Record<string, VideoNote> = {};
  const now = new Date().toISOString();
  for (const [videoId, entry] of Object.entries(raw)) {
    if (!videoId.trim() || !isObject(entry) || !isString(entry.content)) continue;
    if (!entry.content.trim()) continue;
    result[videoId] = {
      content: entry.content,
      updatedAt: isString(entry.updatedAt) ? entry.updatedAt : now,
    };
  }
  return result;
}

export function validateOnboarding(raw: unknown): OnboardingPreferences {
  if (!isObject(raw)) return { completedTour: false };
  return {
    completedTour: isBoolean(raw.completedTour) ? raw.completedTour : false,
    dismissedAt: isString(raw.dismissedAt) ? raw.dismissedAt : undefined,
    ...(isBoolean(raw.apiWelcomeDismissed)
      ? { apiWelcomeDismissed: raw.apiWelcomeDismissed }
      : {}),
  };
}

function isValidLanguage(val: unknown): val is AppLanguage {
  return val === 'en' || val === 'hi' || val === 'hinglish';
}

function validateStudyReminder(raw: unknown): StudyReminderSettings {
  if (!isObject(raw)) return { enabled: false, time: '20:00' };
  const validTime =
    isString(raw.time) && /^([01]\d|2[0-3]):([0-5]\d)$/.test(raw.time)
      ? raw.time
      : '20:00';
  return {
    enabled: isBoolean(raw.enabled) ? raw.enabled : false,
    time: validTime,
  };
}

export function validateLastPlayed(raw: unknown): LastPlayedItem | undefined {
  if (!isObject(raw)) return undefined;
  if ((raw.type !== 'playlist' && raw.type !== 'video') || !isString(raw.id) || !raw.id.trim()) {
    return undefined;
  }
  const now = new Date().toISOString();
  return {
    type: raw.type,
    id: raw.id.trim(),
    videoId: isString(raw.videoId) ? raw.videoId.trim() : '',
    title: isString(raw.title) && raw.title.trim() ? raw.title.trim() : 'Lesson',
    thumbnailUrl: isString(raw.thumbnailUrl) && raw.thumbnailUrl.trim() ? raw.thumbnailUrl.trim() : undefined,
    positionSeconds: isNumber(raw.positionSeconds) && raw.positionSeconds >= 0 ? Math.floor(raw.positionSeconds) : 0,
    durationSeconds: isNumber(raw.durationSeconds) && raw.durationSeconds >= 0 ? Math.floor(raw.durationSeconds) : undefined,
    updatedAt: isString(raw.updatedAt) ? raw.updatedAt : now,
  };
}

export function validatePlaybackPositions(raw: unknown): Record<string, number> {
  if (!isObject(raw)) return {};
  const result: Record<string, number> = {};
  for (const [videoId, val] of Object.entries(raw)) {
    if (!videoId.trim() || !isNumber(val) || val < 0) continue;
    result[videoId.trim()] = Math.floor(val);
  }
  return result;
}

function isValidSyncMode(val: unknown): val is SyncMode {
  return val === 'auto' || val === 'manual' || val === 'interval';
}

function isValidSyncInterval(val: unknown): val is SyncIntervalMinutes {
  return val === 1 || val === 5 || val === 15;
}

export function validateSettings(raw: unknown): Settings {
  if (!isObject(raw)) {
    return {
      ...DEFAULT_SETTINGS,
      playerPreferences: { ...DEFAULT_SETTINGS.playerPreferences },
      onboarding: { ...DEFAULT_SETTINGS.onboarding },
      studyReminder: { enabled: false, time: '20:00' },
    };
  }
  const playerPrefs = isObject(raw.playerPreferences) ? raw.playerPreferences : {};
  return {
    theme: isValidTheme(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme,
    language: isValidLanguage(raw.language) ? raw.language : DEFAULT_SETTINGS.language,
    sidebarCollapsed: isBoolean(raw.sidebarCollapsed) ? raw.sidebarCollapsed : DEFAULT_SETTINGS.sidebarCollapsed,
    defaultLandingPage: isString(raw.defaultLandingPage) ? raw.defaultLandingPage : DEFAULT_SETTINGS.defaultLandingPage,
    displayName: isString(raw.displayName) && raw.displayName.trim() ? raw.displayName.trim() : undefined,
    youtubeApiKey: isString(raw.youtubeApiKey) ? raw.youtubeApiKey : '',
    syncApiKeyToDrive: isBoolean(raw.syncApiKeyToDrive) ? raw.syncApiKeyToDrive : true,
    syncMode: isValidSyncMode(raw.syncMode) ? raw.syncMode : DEFAULT_SETTINGS.syncMode,
    syncIntervalMinutes: isValidSyncInterval(raw.syncIntervalMinutes)
      ? raw.syncIntervalMinutes
      : DEFAULT_SETTINGS.syncIntervalMinutes,
    playerPreferences: {
      autoplay: isBoolean(playerPrefs.autoplay) ? playerPrefs.autoplay : false,
      showRelatedFromCategory: isBoolean(playerPrefs.showRelatedFromCategory)
        ? playerPrefs.showRelatedFromCategory
        : true,
      ambientMode: isBoolean(playerPrefs.ambientMode) ? playerPrefs.ambientMode : false,
    },
    onboarding: validateOnboarding(raw.onboarding),
    studyReminder: validateStudyReminder(raw.studyReminder),
  };
}

export interface ValidationResult {
  valid: boolean;
  data?: LearningHubData;
  error?: string;
}

export function validateImportedData(raw: unknown): ValidationResult {
  if (!isObject(raw)) {
    return { valid: false, error: 'Backup file must be a JSON object.' };
  }

  if (!Array.isArray(raw.categories)) {
    return { valid: false, error: 'Backup file is missing a valid "categories" array.' };
  }

  const categories = raw.categories
    .map(validateCategory)
    .filter((c): c is Category => c !== null)
    .sort((a, b) => a.order - b.order);

  const playlists = Array.isArray(raw.playlists)
    ? raw.playlists.map(validatePlaylist).filter((p): p is Playlist => p !== null)
    : [];

  const videos = Array.isArray(raw.videos)
    ? raw.videos.map(validateVideo).filter((v): v is Video => v !== null)
    : [];

  const channels = Array.isArray(raw.channels)
    ? raw.channels.map(validateChannel).filter((c): c is Channel => c !== null)
    : [];

  const activityLog = validateActivityLog(raw.activityLog);
  const videoNotes = validateVideoNotes(raw.videoNotes);
  const lastPlayed = validateLastPlayed(raw.lastPlayed);
  const playbackPositions = validatePlaybackPositions(raw.playbackPositions);
  const settings = validateSettings(raw.settings);
  const updatedAt = isString(raw.updatedAt) ? raw.updatedAt : new Date().toISOString();

  return {
    valid: true,
    data: {
      schemaVersion: SCHEMA_VERSION,
      updatedAt,
      categories,
      playlists,
      videos,
      channels,
      activityLog,
      videoNotes,
      ...(lastPlayed ? { lastPlayed } : {}),
      playbackPositions,
      settings,
    },
  };
}
