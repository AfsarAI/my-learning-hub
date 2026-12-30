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
export type MonitorRange = 'today' | 'yesterday' | '7d' | '30d' | 'date';

export interface BrowserContextMeta {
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
  classification?: 'study' | 'entertainment' | 'shorts' | 'distraction' | 'other';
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

export interface MobileActivityLogView {
  id: string;
  studyDate: string;
  packageName: string | null;
  appName: string;
  category: string;
  classification: 'study' | 'distraction' | 'other';
  sourceBucket: 'mobile_study' | 'mobile_other';
  secondsWatched: number;
  minutesWatched: number;
  incognitoOpen: boolean;
  isShort: boolean;
  isCall: boolean;
  lastWatchedAt: string;
  videoId?: string | null;
  thumbnailUrl?: string | null;
  url?: string | null;
  title?: string | null;
  channelName?: string | null;
  browserDomain?: string | null;
  browserName?: string | null;
  youtubeCategoryName?: string | null;
  classificationReason?: string | null;
  durationSeconds?: number | null;
  isPlaying?: boolean | null;
}

export interface MobileActivityData {
  connected: boolean;
  lastConnectedAt: string | null;
  retentionDays: number;
  summary: {
    totalScreenSeconds: number;
    studySeconds: number;
    distractionSeconds: number;
    callsSeconds: number;
    incognitoAlerts: number;
    shortsCount: number;
    totalItems: number;
  };
  topApps: Array<{
    appName: string;
    packageName: string | null;
    category: string;
    classification: string;
    seconds: number;
  }>;
  dailyBreakdown: Array<{
    date: string;
    studyMinutes: number;
    distractionMinutes: number;
    otherMinutes: number;
  }>;
  logs: MobileActivityLogView[];
}

export interface MonitorRealtimeConfig {
  url: string;
  anonKey: string;
  topic: string;
}

export interface SourceBreakdownData {
  hubSeconds: number;
  iitmSeconds: number;
  leetcodeSeconds: number;
  githubSeconds: number;
  chatgptSeconds: number;
  geminiSeconds: number;
  otherAiSeconds: number;
  codingOtherSeconds: number;
  docsResearchSeconds: number;
  desktopIdeSeconds?: number;
  desktopDevSeconds?: number;
  desktopDocsSeconds?: number;
  desktopOtherSeconds?: number;
  mobileStudySeconds?: number;
  mobileOtherSeconds?: number;
  ytStudySeconds: number;
  ytEntertainmentSeconds: number;
  ytShortsSeconds: number;
  distractionSeconds: number;
  otherSeconds: number;
  totalStudySeconds: number;
  totalTrackedSeconds: number;
}

export interface CurrentlyWatchingInfo {
  source?: WatchSource;
  sourceBucket?: BrowserSourceBucket | 'hub' | 'yt_study' | 'yt_entertainment' | 'yt_shorts';
  classification?: VideoClassification | 'distraction' | 'other';
  isShort?: boolean;
  youtubeCategoryName?: string | null;
  classificationReason?: string | null;
  domain?: string | null;
  pageKey?: string | null;
  contextMeta?: BrowserContextMeta | null;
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
  syncedAt?: string;
  clientId?: string | null;
  browserName?: string | null;
  browserKey?: string | null;
  isFocused?: boolean;
  isSideBySide?: boolean;
  isBackgroundMedia?: boolean;
  sessionStatus?: LiveStatus;
}

export interface MonitorOwnerProfile {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  monitoringEnabled: boolean;
  shareLectureTitles: boolean;
  dailyGoalMinutes: number;
  pinEnabled: boolean;
  hasPin: boolean;
  pinVersion: number;
  extTokenConfigured?: boolean;
  extTokenPrefix?: string | null;
  extLastConnectedAt?: string | null;
  deviceOnlineAt?: string | null;
  desktopLastConnectedAt?: string | null;
  mobileLastConnectedAt?: string | null;
  mobileState?: MobileLiveState | null;
  activeDeviceSource?: 'hub' | 'browser' | 'desktop' | 'mobile' | null;
  lastSeenAt?: string | null;
  leetcodeUsername: string | null;
  githubUsername: string | null;
  codolioUsername: string | null;
  liveStatus: LiveStatus;
  currentlyWatching: CurrentlyWatchingInfo | null;
  currentStreak: number;
  longestStreak: number;
  lastActiveAt: string | null;
  updatedAt: string;
}

export interface MonitorViewer {
  id: string;
  email: string;
  label: string | null;
  createdAt: string;
}

export interface SharedProfileSummary {
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  label: string | null;
  liveStatus: LiveStatus;
  currentlyWatchingTitle: string | null;
  todayMinutes: number;
  dailyGoalMinutes: number;
  currentStreak: number;
  lastActiveAt: string | null;
  hasCoding: boolean;
}

export interface MonitorMeResponse {
  isAllowed: boolean;
  githubTokenEnabled?: boolean;
  profile: MonitorOwnerProfile | null;
  viewers: MonitorViewer[];
  sharedWithMe: SharedProfileSummary[];
}

export interface SetupProfilePayload {
  handle: string;
  displayName?: string;
  bio?: string | null;
  dailyGoalMinutes?: number;
  monitoringEnabled?: boolean;
  shareLectureTitles?: boolean;
  pinEnabled?: boolean;
  newPin?: string;
  leetcodeUsername?: string | null;
  githubUsername?: string | null;
  codolioUsername?: string | null;
}

export interface HeartbeatPayload {
  liveStatus: LiveStatus;
  currentlyWatching?: Partial<CurrentlyWatchingInfo> | null;
  videoId?: string;
  title?: string;
  channelName?: string | null;
  subjectName?: string | null;
  playlistTitle?: string | null;
  thumbnailUrl?: string | null;
  studyDate?: string;
  tzOffset?: number;
  secondsDelta?: number;
  minutesDelta?: number;
  durationSeconds?: number;
  completed?: boolean;
  explicitCompleted?: boolean;
  ifVideoIdMatches?: boolean;
  flushOnly?: boolean;
  isPlaying?: boolean;
  mediaState?: 'playing' | 'paused' | 'ended' | 'none';
  hasVideoElement?: boolean;
  currentStreak?: number;
  longestStreak?: number;
  windowFocused?: boolean;
  seq?: number;
  clientId?: string;
}

export interface MonitorLiveResponse {
  effectiveStatus: LiveStatus;
  currentlyWatching: CurrentlyWatchingInfo | null;
  visibleSessions?: CurrentlyWatchingInfo[];
  backgroundMedia?: CurrentlyWatchingInfo[];
  mobileState?: MobileLiveState | null;
  mobileLastConnectedAt?: string | null;
  lastActiveAt: string | null;
  deviceOnlineAt?: string | null;
  extLastConnectedAt?: string | null;
  desktopLastConnectedAt?: string | null;
  activeDeviceSource?: 'hub' | 'browser' | 'desktop' | 'mobile' | null;
  lastSeenAt?: string | null;
  currentStreak: number;
  longestStreak: number;
  totalSecondsToday: number;
  totalStudySecondsToday?: number;
  hubSecondsToday?: number;
  laptopStudySecondsToday?: number;
  mobileStudySecondsToday?: number;
  ytStudySecondsToday?: number;
  ytDistractionSecondsToday?: number;
  ytShortsCountToday?: number;
  browserDistractionSecondsToday?: number;
  sourceBreakdownToday?: SourceBreakdownData;
  totalMinutesToday: number;
  lecturesCountToday: number;
  completedCountToday: number;
  latestLogUpdatedAt: string | null;
  serverNow: string;
}

export interface LeetCodeTopicStat {
  tagName: string;
  solved: number;
  tier: 'Fundamental' | 'Intermediate' | 'Advanced';
}

export interface LeetCodeStatsData {
  username: string;
  realName: string | null;
  avatarUrl: string | null;
  ranking: number | null;
  reputation: number;
  totalSolved: number;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  totalQuestions: number;
  easyTotal: number;
  mediumTotal: number;
  hardTotal: number;
  totalSubmissions?: number;
  beats?: {
    easy: number | null;
    medium: number | null;
    hard: number | null;
  };
  contest?: {
    rating: number;
    globalRanking: number | null;
    attendedContestsCount: number;
    topPercentage: number | null;
  } | null;
  topicBreakdown?: LeetCodeTopicStat[];
  solvedToday?: boolean;
  submissionsToday?: number;
  submissionsPastYear?: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  submissionCalendar: Record<string, number>;
  recentSubmissions: Array<{
    title: string;
    titleSlug: string;
    timestamp: number;
    lang: string;
  }>;
}

export interface GitHubStatsData {
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  profileUrl: string;
  publicRepos: number;
  followers: number;
  following: number;
  totalStars: number;
  activeToday?: boolean;
  eventsToday?: number;
  hasContributionGraph?: boolean;
  totalContributionsYear?: number | null;
  currentStreak?: number | null;
  longestStreak?: number | null;
  contributionCalendar?: Record<string, number>;
  topLanguages: Array<{
    name: string;
    count: number;
    percent: number;
  }>;
  recentRepos: Array<{
    name: string;
    fullName: string;
    htmlUrl: string;
    description: string | null;
    language: string | null;
    stars: number;
    forks?: number;
    updatedAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    type: string;
    repo: string;
    summary: string;
    detail?: string | null;
    createdAt: string;
  }>;
}

export interface MonitorSnapshotEnvelope<T> {
  username: string;
  stats: T;
  syncedAt: string;
  cached?: boolean;
}

export interface LectureLogView {
  id: string;
  studyDate: string;
  videoId: string | null;
  title: string;
  channelName: string | null;
  subjectName: string;
  playlistTitle: string | null;
  thumbnailUrl: string | null;
  minutesWatched: number;
  secondsWatched?: number;
  durationSeconds: number | null;
  completed: boolean;
  startedAt: string;
  lastWatchedAt: string;
}

export interface YouTubeActivityLogView {
  id: string;
  studyDate: string;
  videoId: string | null;
  title: string;
  channelName: string | null;
  thumbnailUrl: string | null;
  url: string | null;
  isShort: boolean;
  classification: VideoClassification;
  youtubeCategoryName: string | null;
  classificationReason: string | null;
  secondsWatched: number;
  minutesWatched: number;
  durationSeconds: number | null;
  startedAt: string;
  lastWatchedAt: string;
}

export interface YouTubeActivityData {
  extConnected: boolean;
  extLastConnectedAt: string | null;
  summary: {
    totalSeconds: number;
    studySeconds: number;
    entertainmentSeconds: number;
    shortsSeconds: number;
    totalVideos: number;
    studyVideos: number;
    entertainmentVideos: number;
    shortsCount: number;
  };
  dailyBreakdown: Array<{
    date: string;
    studyMinutes: number;
    entertainmentMinutes: number;
    shortsMinutes: number;
  }>;
  logs: YouTubeActivityLogView[];
}

export interface BrowserActivityLogView {
  id: string;
  studyDate: string;
  sourceKind: 'youtube_com' | 'browser' | 'desktop' | 'mobile';
  sourceBucket: BrowserSourceBucket | 'yt_study' | 'yt_entertainment' | 'yt_shorts';
  classification: 'study' | 'entertainment' | 'shorts' | 'distraction' | 'other';
  domain: string;
  title: string;
  channelOrMeta: string | null;
  thumbnailUrl: string | null;
  url: string | null;
  isShort: boolean;
  contextBadge: string | null;
  secondsWatched: number;
  minutesWatched: number;
  durationSeconds: number | null;
  lastWatchedAt: string;
}

export interface BrowserActivityData {
  extConnected: boolean;
  extLastConnectedAt: string | null;
  desktopConnected?: boolean;
  desktopLastConnectedAt?: string | null;
  retentionDays: number;
  summary: {
    totalSeconds: number;
    studySeconds: number;
    distractionSeconds: number;
    shortsSeconds: number;
    otherSeconds: number;
    totalItems: number;
    studyItems: number;
    distractionItems: number;
    shortsCount: number;
    otherItems: number;
  };
  topSites: Array<{
    domain: string;
    sourceBucket: string;
    classification: string;
    seconds: number;
    items: number;
  }>;
  dailyBreakdown: Array<{
    date: string;
    studyMinutes: number;
    distractionMinutes: number;
    shortsMinutes: number;
    otherMinutes: number;
  }>;
  logs: BrowserActivityLogView[];
}

export interface QuizLogView {
  id: string;
  studyDate: string;
  subjectName: string | null;
  quizTitle: string;
  score: number | null;
  maxScore: number | null;
  durationSeconds: number | null;
  createdAt: string;
}

export interface MonitorViewResponse {
  serverNow?: string;
  realtime?: MonitorRealtimeConfig | null;
  access: {
    isOwner: boolean;
    grantType: 'owner' | 'email' | 'pin' | null;
  };
  profile: {
    handle: string;
    displayName: string;
    avatarUrl: string | null;
    bio: string | null;
    dailyGoalMinutes: number;
    shareLectureTitles: boolean;
    liveStatus: LiveStatus;
    currentlyWatching: CurrentlyWatchingInfo | null;
    visibleSessions?: CurrentlyWatchingInfo[];
    backgroundMedia?: CurrentlyWatchingInfo[];
    currentStreak: number;
    longestStreak: number;
    lastActiveAt: string | null;
    deviceOnlineAt?: string | null;
    extLastConnectedAt?: string | null;
    desktopLastConnectedAt?: string | null;
    mobileLastConnectedAt?: string | null;
    mobileState?: MobileLiveState | null;
    activeDeviceSource?: 'hub' | 'browser' | 'desktop' | 'mobile' | null;
    lastSeenAt?: string | null;
    leetcodeUsername: string | null;
    githubUsername: string | null;
    codolioUsername: string | null;
  };
  window: {
    range: MonitorRange;
    startDate: string;
    endDate: string;
    todayKey: string;
  };
  kpis: {
    totalMinutes: number;
    totalSeconds?: number;
    todayMinutes: number;
    todaySeconds?: number;
    dailyGoalMinutes: number;
    goalTargetMinutes: number;
    goalPercent: number;
    lecturesWatched: number;
    lecturesCompleted: number;
    currentStreak: number;
    longestStreak: number;
    studyBreakdown?: {
      hubSeconds: number;
      laptopStudySeconds?: number;
      mobileStudySeconds?: number;
      youtubeStudySeconds: number;
      totalStudySeconds: number;
    };
    todayStudyBreakdown?: {
      hubSeconds: number;
      laptopStudySeconds: number;
      mobileStudySeconds: number;
      totalStudySeconds: number;
    };
    windowTotals?: {
      hubSeconds: number;
      laptopStudySeconds: number;
      mobileStudySeconds: number;
      totalStudySeconds: number;
    };
    sourceBreakdown?: SourceBreakdownData;
  };
  subjectBreakdown: Array<{
    subject: string;
    minutes: number;
    lectures: number;
    completed: number;
  }>;
  dailyTrend: Array<{
    date: string;
    minutes: number;
    hubMinutes?: number;
    laptopMinutes?: number;
    mobileMinutes?: number;
    lectures: number;
    completed: number;
  }>;
  heatmap: Record<string, { minutes: number; lectures: number; completed: number }>;
  lectureLogs: LectureLogView[];
  browserActivity?: BrowserActivityData;
  mobileActivity?: MobileActivityData;
  youtubeActivity?: YouTubeActivityData;
  quizLogs: QuizLogView[];
  coding: {
    hasCoding: boolean;
    codolioUsername: string | null;
    leetcodeUsername: string | null;
    githubUsername: string | null;
    leetcode: MonitorSnapshotEnvelope<LeetCodeStatsData> | null;
    github: MonitorSnapshotEnvelope<GitHubStatsData> | null;
  };
}

export class MonitorApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly profileMeta?: {
    handle: string;
    pinEnabled: boolean;
  };

  constructor(
    status: number,
    code: string,
    message: string,
    profileMeta?: { handle: string; pinEnabled: boolean }
  ) {
    super(message);
    this.name = 'MonitorApiError';
    this.status = status;
    this.code = code;
    this.profileMeta = profileMeta;
  }
}

async function requestMonitorJson<T>(
  query: string,
  options: {
    method?: 'GET' | 'POST';
    token?: string | null;
    body?: unknown;
    keepalive?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let bodyStr: string | undefined;
  if (method !== 'GET' && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  const res = await fetch(`/api/monitor?${query}`, {
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    keepalive: options.keepalive,
    signal: options.signal,
    ...(bodyStr !== undefined ? { body: bodyStr } : {}),
  });

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new MonitorApiError(
      res.status || 502,
      'API_UNAVAILABLE',
      'Study Monitor API is unavailable in local Vite dev. Deploy to Vercel or run "vercel dev".'
    );
  }

  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const errObj =
      json.error && typeof json.error === 'object'
        ? (json.error as { code?: string; message?: string })
        : undefined;
    const metaObj =
      json.profileMeta && typeof json.profileMeta === 'object'
        ? (json.profileMeta as { handle?: string; pinEnabled?: boolean })
        : undefined;
    throw new MonitorApiError(
      res.status,
      errObj?.code || 'MONITOR_ERROR',
      errObj?.message || `Monitor request failed (${res.status}).`,
      metaObj?.handle
        ? { handle: metaObj.handle, pinEnabled: Boolean(metaObj.pinEnabled) }
        : undefined
    );
  }

  return json as T;
}

export function fetchMonitorMe(token: string): Promise<MonitorMeResponse> {
  const tzOffset = new Date().getTimezoneOffset();
  return requestMonitorJson<MonitorMeResponse>(`action=me&tzOffset=${encodeURIComponent(tzOffset)}`, {
    method: 'GET',
    token,
  });
}

export function setupMonitorProfile(
  token: string,
  payload: SetupProfilePayload
): Promise<{ profile: MonitorOwnerProfile; viewers: MonitorViewer[] }> {
  return requestMonitorJson('action=setup-profile', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function manageMonitorViewers(
  token: string,
  payload:
    | { operation: 'add'; email: string; label?: string }
    | { operation: 'remove'; viewerId?: string; email?: string }
): Promise<{ viewers: MonitorViewer[] }> {
  return requestMonitorJson('action=manage-viewers', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function sendMonitorHeartbeat(
  token: string,
  payload: HeartbeatPayload,
  options?: { keepalive?: boolean; signal?: AbortSignal }
): Promise<{ ok: boolean; skipped?: boolean; serverNow?: string }> {
  return requestMonitorJson('action=heartbeat', {
    method: 'POST',
    token,
    body: {
      ...payload,
      tzOffset: payload.tzOffset ?? new Date().getTimezoneOffset(),
    },
    keepalive: options?.keepalive,
    signal: options?.signal,
  });
}

export function unlockMonitorProfile(
  handle: string,
  params: { method: 'pin'; pin: string } | { method: 'google'; token: string }
): Promise<{ unlocked: boolean; grantType: 'pin' | 'email' | 'owner' }> {
  if (params.method === 'google') {
    return requestMonitorJson('action=unlock', {
      method: 'POST',
      token: params.token,
      body: { handle, method: 'google' },
    });
  }
  return requestMonitorJson('action=unlock', {
    method: 'POST',
    body: { handle, method: 'pin', pin: params.pin },
  });
}

export function fetchMonitorLive(
  handle: string,
  options?: { token?: string | null; signal?: AbortSignal }
): Promise<MonitorLiveResponse> {
  const qs = new URLSearchParams({
    action: 'live',
    handle,
    tzOffset: String(new Date().getTimezoneOffset()),
  });
  return requestMonitorJson<MonitorLiveResponse>(qs.toString(), {
    method: 'GET',
    token: options?.token,
    signal: options?.signal,
  });
}

export function fetchMonitorProfileView(
  handle: string,
  options: {
    range: MonitorRange;
    date?: string;
    token?: string | null;
    signal?: AbortSignal;
  }
): Promise<MonitorViewResponse> {
  const qs = new URLSearchParams({
    action: 'view',
    handle,
    range: options.range,
    tzOffset: String(new Date().getTimezoneOffset()),
  });
  if (options.range === 'date' && options.date) {
    qs.set('date', options.date);
  }
  return requestMonitorJson<MonitorViewResponse>(qs.toString(), {
    method: 'GET',
    token: options.token,
    signal: options.signal,
  });
}

export interface BackfillActivityDay {
  date: string;
  minutesWatched: number;
  lessonsCompleted: number;
}

export interface BackfillLectureItem {
  videoId: string;
  title: string;
  channelName?: string | null;
  subjectName?: string | null;
  playlistTitle?: string | null;
  thumbnailUrl?: string | null;
  studyDate: string;
  minutesWatched: number;
  durationSeconds?: number | null;
  completed: boolean;
  watchedAt: string;
}

export interface BackfillHistoryPayload {
  activityLog: BackfillActivityDay[];
  recentLectures: BackfillLectureItem[];
  currentStreak: number;
  longestStreak: number;
  tzOffset?: number;
}

export interface BackfillHistoryResponse {
  ok: boolean;
  syncedDays: number;
  updatedDays: number;
  syncedLectures: number;
  updatedLectures: number;
}

export function backfillMonitorHistory(
  token: string,
  payload: BackfillHistoryPayload
): Promise<BackfillHistoryResponse> {
  return requestMonitorJson<BackfillHistoryResponse>('action=backfill-history', {
    method: 'POST',
    token,
    body: {
      ...payload,
      tzOffset: payload.tzOffset ?? new Date().getTimezoneOffset(),
    },
  });
}

export function generateExtensionToken(token: string): Promise<{
  token: string;
  extTokenConfigured: boolean;
  extTokenPrefix: string;
  extLastConnectedAt: string | null;
}> {
  return requestMonitorJson('action=generate-ext-token', {
    method: 'POST',
    token,
    body: {},
  });
}

export function revokeExtensionToken(token: string): Promise<{
  ok: boolean;
  extTokenConfigured: boolean;
  extTokenPrefix: null;
}> {
  return requestMonitorJson('action=revoke-ext-token', {
    method: 'POST',
    token,
    body: {},
  });
}

export function syncExternalCodingStats(options: {
  handle?: string;
  token?: string | null;
  force?: boolean;
  auto?: boolean;
}): Promise<{
  leetcode: MonitorSnapshotEnvelope<LeetCodeStatsData> | null;
  github: MonitorSnapshotEnvelope<GitHubStatsData> | null;
  warnings: string[];
}> {
  return requestMonitorJson('action=sync-external', {
    method: 'POST',
    token: options.token,
    body: {
      ...(options.handle ? { handle: options.handle } : {}),
      ...(options.force ? { force: true } : {}),
      ...(options.auto ? { auto: true } : {}),
      tzOffset: new Date().getTimezoneOffset(),
    },
  });
}
