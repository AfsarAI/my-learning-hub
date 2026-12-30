import type {
  CurrentlyWatchingInfo,
  LiveStatus,
  MobileLiveState,
  MonitorViewResponse,
  SourceBreakdownData,
} from '../services/monitorService';
import { formatRelativeTime, formatStudyMinutes } from './format';

export function formatWatchDuration(seconds?: number, minutes?: number): string {
  const s =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      ? Math.round(seconds)
      : Math.max(0, Math.round((minutes ?? 0) * 60));
  if (s <= 0) return '0s';
  if (s < 60) return `${s}s`;
  if (s < 120) {
    const rem = s % 60;
    return rem > 0 ? `1m ${rem}s` : '1m';
  }
  return formatStudyMinutes(Math.round(s / 60));
}

export function isMobileStateLive(mobileState: MobileLiveState | null | undefined): boolean {
  if (!mobileState) return false;
  const pkg = (mobileState.packageName || '').toLowerCase();
  const isLauncher =
    mobileState.appName === 'Home Screen' ||
    pkg.includes('launcher3') ||
    pkg.includes('motorola.launcher') ||
    pkg.includes('nexuslauncher') ||
    pkg.includes('miui.home');
  if (
    isLauncher &&
    mobileState.status !== 'call' &&
    mobileState.status !== 'video_call' &&
    mobileState.status !== 'incoming_call'
  ) {
    return false;
  }
  return (
    mobileState.status === 'active' ||
    mobileState.status === 'call' ||
    mobileState.status === 'video_call' ||
    mobileState.status === 'incoming_call'
  );
}

export interface CombinedPresenceSummary {
  tone: 'online' | 'away' | 'offline';
  text: string;
}

export function buildCombinedPresence(params: {
  liveStatus: LiveStatus;
  visibleSessions?: CurrentlyWatchingInfo[];
  currentlyWatching?: CurrentlyWatchingInfo | null;
  mobileState?: MobileLiveState | null;
  lastActiveAt?: string | null;
  lastSeenAt?: string | null;
}): CombinedPresenceSummary {
  const sessions =
    params.visibleSessions && params.visibleSessions.length > 0
      ? params.visibleSessions
      : params.currentlyWatching
        ? [params.currentlyWatching]
        : [];
  const ls = params.liveStatus;
  const ms = params.mobileState;

  const hasHub = sessions.some((s) => s.source === 'learning_hub' || s.sourceBucket === 'hub');
  const hasLaptopSession = sessions.some((s) => s.source !== 'learning_hub' && s.source !== 'mobile');
  // Only report "Laptop active" when a real visible laptop session exists (avoid "Laptop active" vs IDLE contradiction when liveStatus === 'online')
  const laptopActive = hasLaptopSession;
  const laptopOnlineIdle = !laptopActive && (ls === 'online' || ls === 'watching' || ls === 'active');
  const laptopAway =
    !laptopActive && !laptopOnlineIdle && (ls === 'away' || ls === 'idle' || ls === 'paused');

  const mobileStatus = ms?.status ?? 'offline';
  const mobileActive = isMobileStateLive(ms);
  const mobileIdleOrLocked =
    mobileStatus === 'idle' ||
    mobileStatus === 'screen_off' ||
    (!mobileActive && ms?.appName === 'Home Screen' && mobileStatus !== 'offline');
  const mobileConnected = mobileActive || mobileIdleOrLocked;

  const anyOnline = hasHub || laptopActive || mobileActive;
  const anyAwayOnly = !anyOnline && (laptopOnlineIdle || laptopAway || mobileIdleOrLocked);
  const lastRef = params.lastSeenAt || params.lastActiveAt;

  if (hasHub && laptopActive && mobileActive) {
    return { tone: 'online', text: 'Online • Hub, Laptop & Mobile active' };
  }
  if (hasHub && !laptopActive && mobileActive) {
    return { tone: 'online', text: 'Online • Hub Playing • Mobile active' };
  }
  if (hasHub) {
    return {
      tone: 'online',
      text: mobileIdleOrLocked ? 'Online • Hub Playing • Mobile idle' : 'Online • Hub Playing',
    };
  }
  if (laptopActive && mobileActive) {
    return { tone: 'online', text: 'Online • Laptop & Mobile active' };
  }
  if (laptopActive && mobileIdleOrLocked) {
    return { tone: 'online', text: 'Online • Laptop active • Mobile idle' };
  }
  if (!laptopActive && mobileActive) {
    return {
      tone: 'online',
      text: laptopOnlineIdle
        ? 'Online • Mobile active • Laptop idle'
        : laptopAway
          ? 'Online • Mobile active • Laptop away'
          : 'Online • Mobile active',
    };
  }
  if (laptopActive && !mobileConnected) {
    return { tone: 'online', text: 'Online • Laptop active' };
  }
  if (anyAwayOnly) {
    if (laptopOnlineIdle && mobileIdleOrLocked) {
      return { tone: 'away', text: 'Online • Laptop idle • Mobile idle' };
    }
    if (laptopOnlineIdle) {
      return { tone: 'away', text: 'Online • Laptop idle' };
    }
    return {
      tone: 'away',
      text:
        !laptopActive && !laptopAway && mobileIdleOrLocked
          ? 'Online • Mobile connected (Idle)'
          : `Online • Away / Idle${params.lastActiveAt ? ` • Active ${formatRelativeTime(params.lastActiveAt)}` : ''}`,
    };
  }
  if (lastRef) {
    return { tone: 'offline', text: `Offline • Last seen ${formatRelativeTime(lastRef)}` };
  }
  return { tone: 'offline', text: 'Offline • No recent activity yet' };
}

export interface SourceBreakdownEntry {
  key: string;
  label: string;
  secs: number;
  color: string;
  text: string;
}

export interface SourceBreakdownSummary {
  hubSecs: number;
  laptopStudySecs: number;
  mobileStudySecs: number;
  laptopNonStudySecs: number;
  mobileNonStudySecs: number;
  totalStudySecs: number;
  sources: SourceBreakdownEntry[];
  activeSources: SourceBreakdownEntry[];
}

export function buildSourceBreakdownSummary(sb: SourceBreakdownData): SourceBreakdownSummary {
  const desktopIdeDevSecs = (sb.desktopIdeSeconds ?? 0) + (sb.desktopDevSeconds ?? 0);
  const desktopDocsSecs = sb.desktopDocsSeconds ?? 0;
  const mobileStudySecs = sb.mobileStudySeconds ?? 0;
  const laptopStudySecs =
    sb.iitmSeconds +
    sb.leetcodeSeconds +
    sb.codingOtherSeconds +
    sb.githubSeconds +
    desktopIdeDevSecs +
    desktopDocsSecs +
    sb.chatgptSeconds +
    sb.geminiSeconds +
    sb.otherAiSeconds +
    sb.docsResearchSeconds +
    sb.ytStudySeconds;
  const laptopNonStudySecs =
    (sb.distractionSeconds ?? 0) +
    (sb.ytEntertainmentSeconds ?? 0) +
    (sb.ytShortsSeconds ?? 0) +
    (sb.otherSeconds ?? 0);
  const mobileNonStudySecs = sb.mobileOtherSeconds ?? 0;

  const sources: SourceBreakdownEntry[] = [
    { key: 'hub', label: 'Hub (Google Drive)', secs: sb.hubSeconds, color: 'bg-rose-500', text: 'text-rose-500' },
    { key: 'iitm', label: 'IITM BS Portal', secs: sb.iitmSeconds, color: 'bg-indigo-500', text: 'text-indigo-400' },
    {
      key: 'leetcode',
      label: 'LeetCode & Coding',
      secs: sb.leetcodeSeconds + sb.codingOtherSeconds,
      color: 'bg-emerald-500',
      text: 'text-emerald-500',
    },
    { key: 'github', label: 'GitHub', secs: sb.githubSeconds, color: 'bg-violet-500', text: 'text-violet-400' },
    { key: 'desktop_ide', label: 'IDE & Dev', secs: desktopIdeDevSecs, color: 'bg-blue-500', text: 'text-blue-400' },
    { key: 'desktop_docs', label: 'Docs & PDFs', secs: desktopDocsSecs, color: 'bg-fuchsia-500', text: 'text-fuchsia-400' },
    { key: 'chatgpt', label: 'ChatGPT', secs: sb.chatgptSeconds, color: 'bg-teal-500', text: 'text-teal-400' },
    { key: 'gemini', label: 'Gemini', secs: sb.geminiSeconds, color: 'bg-sky-500', text: 'text-sky-400' },
    {
      key: 'other_ai',
      label: 'Other AI & Docs',
      secs: sb.otherAiSeconds + sb.docsResearchSeconds,
      color: 'bg-cyan-500',
      text: 'text-cyan-400',
    },
    { key: 'yt_study', label: 'YouTube Study', secs: sb.ytStudySeconds, color: 'bg-green-500', text: 'text-green-500' },
    ...(mobileStudySecs > 0
      ? [{ key: 'mobile_study', label: 'Mobile Study', secs: mobileStudySecs, color: 'bg-sky-500', text: 'text-sky-400' }]
      : []),
  ];

  return {
    hubSecs: sb.hubSeconds,
    laptopStudySecs,
    mobileStudySecs,
    laptopNonStudySecs,
    mobileNonStudySecs,
    totalStudySecs: sb.totalStudySeconds,
    sources,
    activeSources: sources.filter((s) => s.secs > 0),
  };
}

export interface TimelineEntry {
  id: string;
  device: 'Hub' | 'Laptop' | 'Mobile';
  isStudy: boolean;
  classification: 'study' | 'entertainment' | 'shorts' | 'distraction' | 'other';
  title: string;
  subtitle: string | null;
  sourceBucket: string;
  domain: string | null;
  url: string | null;
  thumbnailUrl: string | null;
  seconds: number;
  studyDate: string;
  timestampIso: string;
  isShort: boolean;
  isIncognito: boolean;
  isCall: boolean;
  completed?: boolean;
}

export function buildAllDayTimeline(report: MonitorViewResponse): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const seenKeys = new Set<string>();

  // 1. Hub lectures
  for (const log of report.lectureLogs ?? []) {
    const secs = log.secondsWatched ?? log.minutesWatched * 60;
    const key = `hub:${log.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    entries.push({
      id: key,
      device: 'Hub',
      isStudy: true,
      classification: 'study',
      title: log.title,
      subtitle: [log.subjectName, log.channelName].filter(Boolean).join(' • ') || 'My Learning Hub',
      sourceBucket: 'hub',
      domain: null,
      url: log.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(log.videoId)}` : null,
      thumbnailUrl: log.thumbnailUrl,
      seconds: Math.max(0, Math.round(secs)),
      studyDate: log.studyDate,
      timestampIso: log.lastWatchedAt,
      isShort: false,
      isIncognito: false,
      isCall: false,
      completed: log.completed,
    });
  }

  // 2. Laptop browser / YouTube / Desktop logs
  for (const log of report.browserActivity?.logs ?? []) {
    if (log.sourceKind === 'mobile') continue;
    const key = `laptop:${log.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    entries.push({
      id: key,
      device: 'Laptop',
      isStudy: log.classification === 'study',
      classification: log.classification,
      title: log.title || log.domain,
      subtitle: [log.domain, log.channelOrMeta].filter(Boolean).join(' • ') || null,
      sourceBucket: log.sourceBucket,
      domain: log.domain,
      url: log.url,
      thumbnailUrl: log.thumbnailUrl,
      seconds: Math.max(0, Math.round(log.secondsWatched)),
      studyDate: log.studyDate,
      timestampIso: log.lastWatchedAt,
      isShort: Boolean(log.isShort || log.classification === 'shorts'),
      isIncognito: false,
      isCall: false,
    });
  }

  // 3. Mobile app / browser / YouTube / call / Incognito logs
  for (const log of report.mobileActivity?.logs ?? []) {
    const key = `mobile:${log.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const displayTitle = log.title && log.title !== log.appName ? log.title : log.appName;
    entries.push({
      id: key,
      device: 'Mobile',
      isStudy: log.classification === 'study',
      classification: log.classification,
      title: displayTitle,
      subtitle: [log.browserDomain || log.appName, log.channelName || log.category].filter(Boolean).join(' • ') || null,
      sourceBucket: log.sourceBucket,
      domain: log.browserDomain || log.packageName,
      url: log.incognitoOpen ? null : log.url ?? null,
      thumbnailUrl: log.thumbnailUrl ?? null,
      seconds: Math.max(0, Math.round(log.secondsWatched)),
      studyDate: log.studyDate,
      timestampIso: log.lastWatchedAt,
      isShort: Boolean(log.isShort),
      isIncognito: Boolean(log.incognitoOpen),
      isCall: Boolean(log.isCall),
    });
  }

  entries.sort((a, b) => {
    const ta = Date.parse(a.timestampIso) || 0;
    const tb = Date.parse(b.timestampIso) || 0;
    return tb - ta;
  });

  return entries;
}
