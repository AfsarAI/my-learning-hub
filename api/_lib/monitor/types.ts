export type LiveStatus = 'watching' | 'paused' | 'idle' | 'offline';

export interface CurrentlyWatchingPayload {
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
}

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
  leetcode_username: string | null;
  github_username: string | null;
  codolio_username: string | null;
  live_status: LiveStatus;
  currently_watching: CurrentlyWatchingPayload | null;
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

export interface DailyActivityLogRow {
  id: string;
  profile_id: string;
  study_date: string;
  minutes_watched: number;
  lessons_completed: number;
  source: string;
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
