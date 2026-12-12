export type ThemeMode = 'dark' | 'light' | 'system';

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
  durationSeconds?: number;
  durationFormatted?: string;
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
  categoryId: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailyActivity {
  opened: number;
  completed: number;
}

export interface VideoNote {
  content: string;
  updatedAt: string;
}

export interface PlayerPreferences {
  autoplay: boolean;
  showRelatedFromCategory: boolean;
}

export interface OnboardingPreferences {
  completedTour: boolean;
  dismissedAt?: string;
}

export type SyncMode = 'auto' | 'manual' | 'interval';

export type SyncIntervalMinutes = 1 | 5 | 15;

export interface Settings {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  defaultLandingPage: string;
  displayName?: string;
  youtubeApiKey: string;
  syncApiKeyToDrive: boolean;
  syncMode: SyncMode;
  syncIntervalMinutes: SyncIntervalMinutes;
  playerPreferences: PlayerPreferences;
  onboarding: OnboardingPreferences;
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
  thumbnailUrl: string;
  publishedAt: string;
  url: string;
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
