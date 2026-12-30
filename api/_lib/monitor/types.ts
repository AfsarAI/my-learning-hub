export type LiveStatus =
  | 'online'
  | 'active'
  | 'watching'
  | 'paused'
  | 'away'
  | 'idle'
  | 'offline';

export type WatchSource =
  | 'learning_hub'
  | 'youtube_com'
  | 'browser'
  | 'desktop'
  | 'mobile';

export type VideoClassification = 'study' | 'entertainment' | 'shorts';

export type BrowserSourceBucket =
  | 'iitm'
  | 'leetcode'
  | 'github'
  | 'chatgpt'
  | 'gemini'
  | 'other_ai'
  | 'coding_other'
  | 'docs_research'
  | 'desktop_ide'
  | 'desktop_dev'
  | 'desktop_docs'
  | 'desktop_other'
  | 'mobile_study'
  | 'mobile_other'
  | 'distraction'
  | 'other';

export type BrowserClassification = 'study' | 'distraction' | 'other';

export interface SourceBreakdownSeconds {
  hub?: number;
  iitm?: number;
  leetcode?: number;
  github?: number;
  chatgpt?: number;
  gemini?: number;
  other_ai?: number;
  coding_other?: number;
  docs_research?: number;
  desktop_ide?: number;
  desktop_dev?: number;
  desktop_docs?: number;
  desktop_other?: number;
  mobile_study?: number;
  mobile_other?: number;
  yt_study?: number;
  yt_entertainment?: number;
  yt_shorts?: number;
  distraction?: number;
  other?: number;
}

export interface BrowserActivityContextMeta {
  activityType?: 'lecture' | 'assignment' | 'quiz' | 'problem' | 'repo' | 'page' | 'app' | 'call';
  courseName?: string | null;
  difficulty?: 'Easy' | 'Medium' | 'Hard' | null;
  repo?: string | null;
  section?: string | null;
  appName?: string | null;
  appClass?: string | null;
  projectName?: string | null;
  device?: 'laptop' | 'mobile';
  packageName?: string | null;
  appCategory?: string | null;
  callType?: 'voice' | 'video' | 'incoming' | null;
  callApp?: string | null;
  incognitoOpen?: boolean;
  isShort?: boolean;
  videoId?: string | null;
  positionSeconds?: number | null;
  durationSeconds?: number | null;
  isPlaying?: boolean | null;
  hasVideoElement?: boolean | null;
  mediaState?: 'playing' | 'paused' | 'ended' | 'none' | null;
  playbackRate?: number | null;
  thumbnailUrl?: string | null;
  channelName?: string | null;
  browserDomain?: string | null;
  browserName?: string | null;
  youtubeCategoryName?: string | null;
  classificationReason?: string | null;
}

export interface MobileBackgroundMediaItem {
  packageName?: string | null;
  appName: string;
  title: string;
  channelName?: string | null;
  isPlaying: boolean;
  positionSeconds?: number | null;
  durationSeconds?: number | null;
  playbackRate?: number | null;
  positionUpdatedAt?: number | null;
  videoId?: string | null;
  thumbnailUrl?: string | null;
}

export interface MobileLiveState {
  status: 'active' | 'call' | 'video_call' | 'incoming_call' | 'screen_off' | 'idle' | 'offline';
  appName?: string | null;
  packageName?: string | null;
  category?: string | null;
  sourceBucket?: 'mobile_study' | 'mobile_other';
  classification?: BrowserClassification | VideoClassification;
  callType?: 'voice' | 'video' | 'incoming' | null;
  callApp?: string | null;
  callLabel?: string | null;
  incognitoOpen?: boolean;
  incognitoPackages?: string[];
  isPrivateWindow?: boolean;
  activeMediaTitle?: string | null;
  activeMediaApp?: string | null;
  currentDomain?: string | null;
  browserUrl?: string | null;
  videoId?: string | null;
  thumbnailUrl?: string | null;
  title?: string | null;
  channelName?: string | null;
  isShort?: boolean;
  youtubeCategoryName?: string | null;
  classificationReason?: string | null;
  isPlaying?: boolean | null;
  positionSeconds?: number | null;
  durationSeconds?: number | null;
  playbackRate?: number | null;
  positionUpdatedAt?: number | null;
  mobileBackgroundMedia?: MobileBackgroundMediaItem[];
  screenOn: boolean;
  usageAccessGranted?: boolean | null;
  notificationAccessGranted?: boolean | null;
  batteryPercent?: number | null;
  isCharging?: boolean | null;
  sessionStartedAt?: string | null;
  syncedAt?: string | null;
}

export interface WindowBounds {
  left: number;
  top: number;
  width: number;
  height: number;
  state?: 'normal' | 'maximized' | 'fullscreen' | 'minimized';
}

export interface OsVisibleWindow {
  wmClass: string;
  title?: string | null;
  rect: { x: number; y: number; width: number; height: number };
  maximized?: boolean;
  fullscreen?: boolean;
  focused?: boolean;
  browserKey?: string | null;
}

export interface CurrentlyWatchingPayload {
  source?: WatchSource;
  sourceBucket?: BrowserSourceBucket | 'hub' | 'yt_study' | 'yt_entertainment' | 'yt_shorts';
  classification?: VideoClassification | BrowserClassification;
  isShort?: boolean;
  youtubeCategoryName?: string | null;
  classificationReason?: string | null;
  domain?: string | null;
  pageKey?: string | null;
  contextMeta?: BrowserActivityContextMeta | null;
  url?: string | null;
  videoId: string;
  title: string;
  channelName?: string | null;
  subjectName?: string | null;
  playlistTitle?: string | null;
  thumbnailUrl?: string | null;
  positionSeconds: number;
  durationSeconds?: number | null;
  isPlaying: boolean;
  playbackRate: number;
  sessionStartedAt: string;
  startedAt: string;
  syncedAt: string;
  // Phase 17.5 multi-client & split-screen metadata
  clientId?: string | null;
  browserName?: string | null;
  browserKey?: string | null;
  isFocused?: boolean;
  isSideBySide?: boolean;
  isBackgroundMedia?: boolean;
  sessionStatus?: LiveStatus;
}

export interface ActiveSessionEntry {
  sessionKey: string;
  clientId: string;
  source: WatchSource;
  browserName?: string | null;
  browserKey?: string | null;
  status: LiveStatus;
  windowFocused: boolean;
  isBackgroundMedia?: boolean;
  windowBounds?: WindowBounds | null;
  backgroundMedia?: CurrentlyWatchingPayload[] | null;
  visibleWindows?: OsVisibleWindow[] | null;
  focusedAppClass?: string | null;
  focusedBrowserKey?: string | null;
  seq: number;
  lastFocusedAt: string | null;
  updatedAt: string;
  payload: CurrentlyWatchingPayload | null;
}

export type ActiveSessionsMap = Record<string, ActiveSessionEntry>;

export interface MonitoredProfileRow {
  id: string;
  user_sub: string;
  email: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  monitoring_enabled: boolean;
  share_lecture_titles: boolean;
  daily_goal_minutes: number;
  pin_enabled: boolean;
  pin_hash: string | null;
  pin_version: number;
  ext_token_hash: string | null;
  ext_token_prefix: string | null;
  ext_last_connected_at: string | null;
  device_online_at: string | null;
  desktop_last_connected_at: string | null;
  mobile_last_connected_at?: string | null;
  mobile_state?: MobileLiveState | null;
  active_device_source: 'hub' | 'browser' | 'desktop' | 'mobile' | null;
  leetcode_username: string | null;
  github_username: string | null;
  codolio_username: string | null;
  live_status: LiveStatus;
  currently_watching: CurrentlyWatchingPayload | null;
  active_sessions?: ActiveSessionsMap | null;
  current_streak: number;
  longest_streak: number;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthorizedViewerRow {
  id: string;
  profile_id: string;
  viewer_email: string;
  label: string | null;
  created_at: string;
}

export interface LectureLogRow {
  id: string;
  profile_id: string;
  study_date: string;
  video_id: string;
  title: string;
  channel_name: string | null;
  subject_name: string | null;
  playlist_title: string | null;
  thumbnail_url: string | null;
  minutes_watched: number;
  seconds_watched: number;
  duration_seconds: number | null;
  completed: boolean;
  started_at: string;
  last_watched_at: string;
}

export interface YouTubeActivityLogRow {
  id: string;
  profile_id: string;
  study_date: string;
  video_id: string;
  title: string;
  channel_name: string | null;
  thumbnail_url: string | null;
  url: string | null;
  is_short: boolean;
  classification: VideoClassification;
  youtube_category_id: string | null;
  youtube_category_name: string | null;
  classification_reason: string | null;
  seconds_watched: number;
  minutes_watched: number;
  duration_seconds: number | null;
  started_at: string;
  last_watched_at: string;
}

export interface BrowserActivityLogRow {
  id: string;
  profile_id: string;
  study_date: string;
  page_key: string;
  domain: string;
  source_bucket: BrowserSourceBucket;
  classification: BrowserClassification;
  title: string;
  url: string | null;
  context_meta: BrowserActivityContextMeta;
  seconds_watched: number;
  minutes_watched: number;
  started_at: string;
  last_watched_at: string;
}

export interface VideoClassificationCacheRow {
  video_id: string;
  youtube_category_id: string | null;
  youtube_category_name: string | null;
  classification: VideoClassification;
  classification_reason: string | null;
  channel_title: string | null;
  resolved_title: string | null;
  cached_at: string;
}

export interface DailyActivityLogRow {
  id: string;
  profile_id: string;
  study_date: string;
  minutes_watched: number;
  lessons_completed: number;
  source: string;
  source_breakdown?: SourceBreakdownSeconds;
  updated_at: string;
}

export interface QuizLogRow {
  id: string;
  profile_id: string;
  study_date: string;
  subject_name: string | null;
  quiz_title: string;
  score: number | null;
  max_score: number | null;
  duration_seconds: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ExternalPlatformSnapshotRow {
  id: string;
  profile_id: string;
  platform: 'leetcode' | 'github';
  username: string;
  stats_json: Record<string, unknown>;
  synced_at: string;
}

export interface VerifiedGoogleUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export interface ViewerSessionPayload {
  profileId: string;
  handle: string;
  grantType: 'pin' | 'email';
  pinVersion?: number;
  viewerEmail?: string;
  exp: number;
}
