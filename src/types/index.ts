export type ThemeMode = 'dark' | 'light' | 'system';

export type AppLanguage = 'en' | 'hi' | 'hinglish';

export type ApiKeyMode = 'personal' | 'shared' | 'none';

export interface StudyReminderSettings {
  enabled: boolean;
  time: string; // HH:MM 24h local time
}

export interface LastPlayedItem {
  type: 'playlist' | 'video';
  id: string;
  videoId: string;
  title: string;
  thumbnailUrl?: string;
  positionSeconds: number;
  durationSeconds?: number;
  updatedAt: string;
}

export type CategoryAccent = 'emerald' | 'amber' | 'violet' | 'cyan' | 'rose' | 'zinc';

export type CategoryIconName =
  | 'Code2'
  | 'Terminal'
  | 'Database'
  | 'BrainCircuit'
  | 'Globe'
  | 'Cpu'
  | 'BookOpen'
  | 'Layers'
  | 'Server'
  | 'Shield'
  | 'Smartphone'
  | 'GitBranch'
  | 'Sparkles'
  | 'FolderKanban'
  | 'GraduationCap'
  | 'Compass';

export interface GoogleUserProfile {
  sub: string;
  name: string;
  given_name?: string;
  email: string;
  picture?: string;
}

export type AuthMode = 'unauthenticated' | 'guest' | 'authenticated';

export type SyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'paused_token_expired'
  | 'error'
  | 'guest';

export interface Category {
  id: string;
  name: string;
  icon: CategoryIconName;
  accent?: CategoryAccent;
  description: string;
  createdAt: string;
  updatedAt: string;
  order: number;
}

export interface PlaylistItem {
  id: string;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number;
  durationFormatted: string;
  position: number;
  completed: boolean;
}

export interface Playlist {
  id: string;
  title: string;
  playlistId: string;
  thumbnailUrl?: string;
  channelTitle?: string;
  videoCount?: number;
  items?: PlaylistItem[];
  skippedUnavailableCount?: number;
  lastSyncedAt?: string;
  lastWatchedVideoId?: string;
  categoryId: string;
  description: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastAccessedAt?: string;
}

export interface Video {
  id: string;
  title: string;
  videoId: string;
  channelTitle?: string;
  channelId?: string;
  durationSeconds?: number;
  durationFormatted?: string;
  viewCount?: number;
  publishedAt?: string;
  completed?: boolean;
  categoryId: string;
  description: string;
  isFavorite: boolean;
  isWatchLater: boolean;
  createdAt: string;
  updatedAt: string;
  lastAccessedAt?: string;
}

export interface Channel {
  id: string;
  name: string;
  channelUrl: string;
  channelId?: string;
  handle?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  subscriberCount?: number;
  videoCount?: number;
  uploadsPlaylistId?: string;
  lastMetadataSyncAt?: string;
  categoryId: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailyActivity {
  opened: number;
  completed: number;
  studyMinutes?: number;
}

export interface VideoNote {
  content: string;
  updatedAt: string;
}

export interface PlayerPreferences {
  autoplay: boolean;
  showRelatedFromCategory: boolean;
  ambientMode: boolean;
}

export interface OnboardingPreferences {
  completedTour: boolean;
  dismissedAt?: string;
  apiWelcomeDismissed?: boolean;
}

export type SyncMode = 'auto' | 'manual' | 'interval';

export type SyncIntervalMinutes = 1 | 5 | 15;

export interface Settings {
  theme: ThemeMode;
  language?: AppLanguage;
  sidebarCollapsed: boolean;
  defaultLandingPage: string;
  displayName?: string;
  youtubeApiKey: string;
  syncApiKeyToDrive: boolean;
  syncMode: SyncMode;
  syncIntervalMinutes: SyncIntervalMinutes;
  playerPreferences: PlayerPreferences;
  onboarding: OnboardingPreferences;
  studyReminder?: StudyReminderSettings;
}

export interface LearningHubData {
  schemaVersion: number;
  updatedAt: string;
  categories: Category[];
  playlists: Playlist[];
  videos: Video[];
  channels: Channel[];
  activityLog: Record<string, DailyActivity>;
  videoNotes: Record<string, VideoNote>;
  lastPlayed?: LastPlayedItem;
  playbackPositions?: Record<string, number>;
  settings: Settings;
}

export interface CloudConflictState {
  sourceLabel: string;
  localData: LearningHubData;
  cloudData: LearningHubData;
  cloudFileId: string;
}

export type YouTubeSearchType = 'all' | 'video' | 'playlist' | 'channel';

export interface YouTubeSearchResult {
  id: string;
  type: 'video' | 'playlist' | 'channel';
  title: string;
  description: string;
  channelTitle: string;
  channelId?: string;
  thumbnailUrl: string;
  publishedAt: string;
  url: string;
  durationSeconds?: number;
  durationFormatted?: string;
  viewCount?: number;
  subscriberCount?: number;
  videoCount?: number;
}

export interface ChannelDetails {
  channelId: string;
  title: string;
  handle?: string;
  customUrl?: string;
  description: string;
  avatarUrl: string;
  bannerUrl?: string;
  subscriberCount?: number;
  videoCount?: number;
  viewCount?: number;
  uploadsPlaylistId?: string;
}

export interface ChannelFeedVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  thumbnailUrl: string;
  publishedAt: string;
  durationSeconds: number;
  durationFormatted: string;
  viewCount?: number;
  description?: string;
}

export interface ChannelFeedPlaylist {
  playlistId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  thumbnailUrl: string;
  itemCount: number;
  description?: string;
  publishedAt?: string;
}

export interface RecentItem {
  id: string;
  itemType: 'video' | 'playlist';
  title: string;
  subtitle?: string;
  categoryId: string;
  thumbnailUrl: string;
  lastAccessedAt: string;
  externalId: string;
  activeVideoId?: string;
  progressPercent?: number;
}

export type SortOption = 'recentAdded' | 'recentAccessed' | 'title';
