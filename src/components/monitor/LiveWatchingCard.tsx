import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BatteryCharging,
  BatteryMedium,
  ExternalLink,
  EyeOff,
  Film,
  GraduationCap,
  Laptop,
  Pause,
  PhoneCall,
  Radio,
  Smartphone,
  Video,
  Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  CurrentlyWatchingInfo,
  LiveStatus,
  MobileLiveState,
} from '../../services/monitorService';
import { formatStudyMinutes, formatTimestamp } from '../../utils/format';
import { PlatformLogo } from './PlatformLogo';

interface LiveWatchingCardProps {
  status: LiveStatus;
  watching?: CurrentlyWatchingInfo | null;
  visibleSessions?: CurrentlyWatchingInfo[];
  backgroundMedia?: CurrentlyWatchingInfo[];
  mobileState?: MobileLiveState | null;
  serverNow?: string;
}

const BUCKET_LABELS: Record<string, string> = {
  hub: 'My Learning Hub',
  iitm: 'IITM BS Portal',
  leetcode: 'LeetCode',
  coding_other: 'Coding Practice',
  github: 'GitHub',
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  other_ai: 'AI / Cloud Tool',
  docs_research: 'Docs & Research',
  desktop_ide: 'Desktop IDE',
  desktop_dev: 'Terminal & Dev',
  desktop_docs: 'Docs & PDFs',
  desktop_other: 'Desktop App',
  mobile_study: 'Mobile Study',
  mobile_other: 'Mobile App',
  yt_study: 'YouTube.com',
  yt_entertainment: 'YouTube.com',
  yt_shorts: 'YouTube.com',
  distraction: 'Distraction',
  other: 'Web',
};

const DIFF_BADGE: Record<'Easy' | 'Medium' | 'Hard', string> = {
  Easy: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500',
  Medium: 'border-amber-500/35 bg-amber-500/12 text-amber-500',
  Hard: 'border-rose-500/35 bg-rose-500/12 text-rose-500',
};

export function snapLivePlayhead(params: {
  currentDisplayedPos: number;
  incomingPos: number;
  incomingUpdatedMs: number;
  localUpdatedMs: number;
  isPlaying: boolean;
  playbackRate: number;
  durationSeconds: number | null;
  nowMs: number;
}): { nextBasePos: number; nextAnchorMs: number; didSnap: boolean; displayPos: number } {
  const dur =
    typeof params.durationSeconds === 'number' && Number.isFinite(params.durationSeconds) && params.durationSeconds > 0
      ? params.durationSeconds
      : null;
  const rate =
    typeof params.playbackRate === 'number' && Number.isFinite(params.playbackRate) && params.playbackRate >= 0.25 && params.playbackRate <= 4
      ? params.playbackRate
      : 1;
  const safeIncoming = Math.max(0, Number.isFinite(params.incomingPos) ? params.incomingPos : 0);
  const clampedIncoming = dur !== null ? Math.min(dur, safeIncoming) : safeIncoming;
  const isNewerSample = params.incomingUpdatedMs > params.localUpdatedMs;
  const hasBigJump = Math.abs(clampedIncoming - params.currentDisplayedPos) >= 2;
  const didSnap = isNewerSample || hasBigJump || !params.isPlaying;
  const elapsedSec =
    params.isPlaying && params.incomingUpdatedMs > 0
      ? Math.max(0, Math.min(120, (params.nowMs - params.incomingUpdatedMs) / 1000))
      : 0;
  const rawDisplay = params.isPlaying ? clampedIncoming + elapsedSec * rate : clampedIncoming;
  const displayPos = dur !== null ? Math.min(dur, Math.max(0, rawDisplay)) : Math.max(0, rawDisplay);
  return {
    nextBasePos: clampedIncoming,
    nextAnchorMs: params.incomingUpdatedMs > 0 ? params.incomingUpdatedMs : params.nowMs,
    didSnap,
    displayPos,
  };
}

export function isMobileActivelyLive(mobileState: MobileLiveState | null | undefined): boolean {
  if (!mobileState) return false;
  const pkg = (mobileState.packageName || '').toLowerCase();
  const isLauncher =
    mobileState.appName === 'Home Screen' ||
    pkg.includes('launcher3') ||
    pkg.includes('motorola.launcher') ||
    pkg.includes('nexuslauncher') ||
    pkg.includes('miui.home');
  if (isLauncher && mobileState.status !== 'call' && mobileState.status !== 'video_call' && mobileState.status !== 'incoming_call') {
    return false;
  }
  return (
    mobileState.status === 'active' ||
    mobileState.status === 'call' ||
    mobileState.status === 'video_call' ||
    mobileState.status === 'incoming_call'
  );
}

function MobileLiveCard({
  mobileState,
  serverNow,
  compact = false,
}: {
  mobileState: MobileLiveState;
  serverNow?: string;
  compact?: boolean;
}) {
  const isCall =
    mobileState.status === 'call' ||
    mobileState.status === 'video_call' ||
    mobileState.status === 'incoming_call';
  const isVideoCall = mobileState.status === 'video_call';
  const isIncoming = mobileState.status === 'incoming_call';

  const pkgLow = (mobileState.packageName || '').toLowerCase();
  const isBrowserApp =
    pkgLow.includes('brave') ||
    pkgLow.includes('chrome') ||
    pkgLow.includes('firefox') ||
    pkgLow.includes('emmx') ||
    pkgLow.includes('opera') ||
    pkgLow.includes('sbrowser');
  const isPrivateBrowser =
    !isCall &&
    isBrowserApp &&
    Boolean(mobileState.isPrivateWindow || (mobileState.incognitoOpen && !mobileState.currentDomain && !mobileState.videoId));
  const isMobileYt =
    !isCall &&
    !isPrivateBrowser &&
    (Boolean(mobileState.videoId) ||
      Boolean(mobileState.isShort) ||
      pkgLow.includes('youtube') ||
      Boolean(mobileState.currentDomain?.toLowerCase().includes('youtube.com')));
  const isShort = isMobileYt && Boolean(mobileState.isShort || mobileState.classification === 'shorts');
  const isStudy = !isPrivateBrowser && mobileState.classification === 'study';
  const isYtEntertainment = isMobileYt && !isStudy && !isShort;
  const isDistraction =
    !isCall &&
    !isPrivateBrowser &&
    (isYtEntertainment || isShort || mobileState.classification === 'distraction' || mobileState.classification === 'entertainment');

  const isVideoPlaying = isMobileYt ? mobileState.isPlaying !== false : true;
  const playbackRate =
    typeof mobileState.playbackRate === 'number' && mobileState.playbackRate >= 0.25 && mobileState.playbackRate <= 4
      ? mobileState.playbackRate
      : 1;
  const duration =
    typeof mobileState.durationSeconds === 'number' && mobileState.durationSeconds > 0
      ? mobileState.durationSeconds
      : null;
  const basePos = Math.max(0, Number(mobileState.positionSeconds) || 0);
  const incomingUpdatedMs =
    typeof mobileState.positionUpdatedAt === 'number' && mobileState.positionUpdatedAt > 0
      ? mobileState.positionUpdatedAt
      : mobileState.syncedAt
        ? Date.parse(mobileState.syncedAt)
        : 0;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [playhead, setPlayhead] = useState(() => ({
    basePos,
    anchorMs: Date.now(),
    updatedMs: incomingUpdatedMs,
    videoKey: `${mobileState.videoId ?? ''}:${mobileState.title ?? ''}:${isShort ? 1 : 0}`,
  }));

  useEffect(() => {
    const now = Date.now();
    const videoKey = `${mobileState.videoId ?? ''}:${mobileState.title ?? ''}:${isShort ? 1 : 0}`;
    const serverMs = serverNow ? Date.parse(serverNow) : now;
    const sampleOffsetMs =
      isVideoPlaying && !Number.isNaN(serverMs) && incomingUpdatedMs > 0
        ? Math.max(0, Math.min(120_000, serverMs - incomingUpdatedMs))
        : 0;
    setPlayhead((prev) => {
      const currentDisplayed =
        prev.videoKey === videoKey && isVideoPlaying
          ? prev.basePos + Math.max(0, (now - prev.anchorMs) / 1000) * playbackRate
          : prev.basePos;
      const snap = snapLivePlayhead({
        currentDisplayedPos: currentDisplayed,
        incomingPos: basePos,
        incomingUpdatedMs,
        localUpdatedMs: prev.videoKey === videoKey ? prev.updatedMs : 0,
        isPlaying: isVideoPlaying,
        playbackRate,
        durationSeconds: duration,
        nowMs: serverMs || now,
      });
      if (snap.didSnap || prev.videoKey !== videoKey) {
        return {
          basePos: snap.nextBasePos,
          anchorMs: now - sampleOffsetMs,
          updatedMs: incomingUpdatedMs || now,
          videoKey,
        };
      }
      return prev;
    });
  }, [mobileState.videoId, mobileState.title, isShort, basePos, incomingUpdatedMs, isVideoPlaying, playbackRate, duration, serverNow]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const deltaSec = isMobileYt && !isShort && isVideoPlaying
    ? Math.max(0, (nowMs - playhead.anchorMs) / 1000) * playbackRate
    : 0;
  const rawLivePos = isMobileYt && !isShort ? (isVideoPlaying ? playhead.basePos + deltaSec : basePos) : 0;
  const livePos = duration ? Math.min(duration, Math.max(0, rawLivePos)) : Math.max(0, rawLivePos);
  const progressPct = duration ? Math.min(100, Math.max(0, (livePos / duration) * 100)) : 0;

  const startMs = mobileState.sessionStartedAt ? Date.parse(mobileState.sessionStartedAt) : NaN;
  const elapsedSec = Number.isNaN(startMs) ? 0 : Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const elapsedMin = Math.max(1, Math.floor(elapsedSec / 60));

  const cardSurfaceClass = isCall
    ? isIncoming
      ? 'border-amber-500/55 bg-amber-500/[0.08]'
      : 'border-emerald-500/50 bg-emerald-500/[0.07]'
    : isPrivateBrowser || mobileState.incognitoOpen || isShort
      ? 'border-rose-500/50 bg-rose-500/[0.07]'
      : isDistraction
        ? 'border-amber-500/45 bg-amber-500/[0.06]'
        : isStudy
          ? 'border-emerald-500/40 bg-emerald-500/[0.05]'
          : 'border-sky-500/40 bg-sky-500/[0.05]';

  const logoDomain = isCall
    ? mobileState.callApp === 'whatsapp'
      ? 'whatsapp'
      : mobileState.callApp === 'meet'
        ? 'meet.google.com'
        : mobileState.callApp === 'telegram'
          ? 'telegram'
          : 'phone'
    : isPrivateBrowser
      ? mobileState.packageName || mobileState.appName
      : isMobileYt
        ? pkgLow.includes('music')
          ? 'youtube.music'
          : 'youtube.com'
        : mobileState.currentDomain || mobileState.packageName || mobileState.appName;

  const isBrowserSite =
    !isCall && !isPrivateBrowser && !isMobileYt && Boolean(mobileState.currentDomain) && isBrowserApp;

  const browserBadge =
    isBrowserSite || (isMobileYt && isBrowserApp)
      ? pkgLow.includes('brave')
        ? 'Brave'
        : pkgLow.includes('firefox')
          ? 'Firefox'
          : pkgLow.includes('emmx')
            ? 'Edge'
            : 'Chrome'
      : null;

  const title = isCall
    ? mobileState.callLabel || mobileState.appName || 'Active Call'
    : isPrivateBrowser
      ? mobileState.appName || (pkgLow.includes('brave') ? 'Brave' : 'Chrome')
      : isMobileYt
        ? mobileState.title || mobileState.activeMediaTitle || (isShort ? 'YouTube Short' : 'YouTube')
        : isBrowserSite
          ? mobileState.title && mobileState.title !== mobileState.appName
            ? mobileState.title
            : mobileState.currentDomain || mobileState.appName || 'Browser'
          : mobileState.appName || 'Android App';

  const thumbUrl =
    isMobileYt && !isShort
      ? mobileState.thumbnailUrl ||
        (mobileState.videoId
          ? `https://i.ytimg.com/vi/${encodeURIComponent(mobileState.videoId)}/hqdefault.jpg`
          : null)
      : null;

  const targetUrl =
    isCall || isPrivateBrowser
      ? null
      : isMobileYt && mobileState.videoId
        ? isShort
          ? `https://www.youtube.com/shorts/${encodeURIComponent(mobileState.videoId)}`
          : `https://www.youtube.com/watch?v=${encodeURIComponent(mobileState.videoId)}&t=${Math.floor(livePos)}s`
        : mobileState.browserUrl || (mobileState.currentDomain ? `https://${mobileState.currentDomain}` : null);

  return (
    <motion.div
      key={`mobile:${mobileState.status}:${mobileState.packageName ?? ''}:${mobileState.videoId ?? mobileState.title ?? ''}:${mobileState.callType ?? ''}`}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -3 }}
      transition={{ duration: 0.16 }}
      className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${cardSurfaceClass}`}
    >
      <div className={`flex flex-col gap-3.5 ${compact ? 'sm:flex-row sm:items-center' : 'md:flex-row md:items-center md:gap-4'}`}>
        {thumbUrl ? (
          <div
            className={`relative aspect-video shrink-0 overflow-hidden rounded-xl border bg-black ${
              compact ? 'w-full sm:w-44' : 'w-full md:w-64 lg:w-72'
            }`}
            style={{ borderColor: 'var(--border-strong)' }}
          >
            <img src={thumbUrl} alt={title} className="h-full w-full object-cover" />
            <div className="absolute left-2 top-2 flex items-center gap-1.5">
              {isVideoPlaying ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-red-500/50 bg-black/80 px-2 py-0.5 text-[9px] font-bold tracking-wider text-red-400 uppercase">
                  <span className="live-dot-blink h-1.5 w-1.5 rounded-full bg-red-500" />
                  LIVE
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/45 bg-black/80 px-2 py-0.5 text-[9px] font-bold tracking-wider text-amber-400 uppercase">
                  <Pause className="h-2.5 w-2.5 fill-current" />
                  PAUSED
                </span>
              )}
              {isShort && (
                <span className="rounded-md bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                  Short
                </span>
              )}
            </div>
            {(duration || livePos > 0) && (
              <span className="font-mono-stats absolute right-2 bottom-2.5 rounded bg-black/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {formatTimestamp(livePos)}
                {duration ? ` / ${formatTimestamp(duration)}` : ''}
              </span>
            )}
            {duration && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                <div
                  className={`h-full transition-[width] duration-700 ease-linear ${
                    !isVideoPlaying
                      ? 'bg-amber-400'
                      : isShort
                        ? 'bg-rose-500'
                        : isYtEntertainment
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="relative shrink-0">
            <PlatformLogo
              sourceBucket={isCall ? 'call' : isMobileYt ? 'yt_entertainment' : mobileState.sourceBucket || 'mobile_other'}
              domain={logoDomain}
              source={isMobileYt ? 'youtube_com' : 'mobile'}
              size="hero"
              label={
                isCall
                  ? mobileState.callLabel || 'Call'
                  : isMobileYt
                    ? pkgLow.includes('music')
                      ? 'YT Music'
                      : 'YouTube'
                    : isBrowserSite
                      ? mobileState.currentDomain || 'Browser'
                      : mobileState.appName || 'Mobile'
              }
            />
            <div className="absolute left-2 top-2">
              <span
                className={`inline-flex items-center gap-1 rounded-md border bg-black/80 px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                  isCall
                    ? isIncoming
                      ? 'border-amber-500/50 text-amber-400'
                      : 'border-emerald-500/50 text-emerald-400'
                    : isMobileYt && !isVideoPlaying
                      ? 'border-amber-500/50 text-amber-400'
                      : 'border-sky-500/50 text-sky-400'
                }`}
              >
                {isMobileYt && !isVideoPlaying ? (
                  <Pause className="h-2.5 w-2.5 fill-current" />
                ) : (
                  <span className={`live-dot-blink h-1.5 w-1.5 rounded-full ${isCall ? (isIncoming ? 'bg-amber-400' : 'bg-emerald-400') : 'bg-sky-400'}`} />
                )}
                {isCall ? (isIncoming ? 'RINGING' : 'CALL') : isMobileYt && !isVideoPlaying ? 'PAUSED' : 'MOBILE'}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-1 flex-col justify-between gap-2 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <Smartphone className="h-2.5 w-2.5 text-sky-400" />
                Mobile
              </span>

              {browserBadge && (
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {browserBadge}
                </span>
              )}

              {isMobileYt && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                    isShort
                      ? 'border-rose-500/45 bg-rose-500/15 text-rose-500'
                      : isVideoPlaying
                        ? 'border-red-500/35 bg-red-500/12 text-red-500 dark:text-red-400'
                        : 'border-amber-500/35 bg-amber-500/12 text-amber-500'
                  }`}
                >
                  {isShort ? <Film className="h-2.5 w-2.5" /> : isVideoPlaying ? <Radio className="h-2.5 w-2.5" /> : <Pause className="h-2.5 w-2.5" />}
                  {isShort ? 'Watching Short' : isVideoPlaying ? 'Watching' : 'Paused'}
                </span>
              )}

              {isCall ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                    isIncoming
                      ? 'border-amber-500/45 bg-amber-500/15 text-amber-500'
                      : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-500'
                  }`}
                >
                  {isVideoCall ? <Video className="h-2.5 w-2.5" /> : <PhoneCall className="h-2.5 w-2.5" />}
                  {isIncoming ? 'Incoming Call' : isVideoCall ? 'Video Call' : 'Voice Call'}
                </span>
              ) : isShort ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500">
                  <Film className="h-2.5 w-2.5" />
                  YouTube Short
                </span>
              ) : isPrivateBrowser ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500">
                  <EyeOff className="h-2.5 w-2.5" />
                  Incognito Tab Open
                </span>
              ) : isStudy ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                  <GraduationCap className="h-2.5 w-2.5" />
                  {isMobileYt ? `Study${mobileState.youtubeCategoryName ? ` • ${mobileState.youtubeCategoryName}` : ''}` : 'Mobile Study'}
                </span>
              ) : isDistraction ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  {isYtEntertainment ? 'Entertainment' : mobileState.category || 'Distraction'}
                </span>
              ) : mobileState.category ? (
                <span
                  className="rounded-md border px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {mobileState.category}
                </span>
              ) : null}

              {mobileState.incognitoOpen && !isPrivateBrowser && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500">
                  <EyeOff className="h-2.5 w-2.5" />
                  Incognito Tab Open
                </span>
              )}

              {typeof mobileState.batteryPercent === 'number' && (
                <span
                  className="font-mono-stats inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {mobileState.isCharging ? (
                    <BatteryCharging className="h-2.5 w-2.5 text-emerald-500" />
                  ) : (
                    <BatteryMedium className="h-2.5 w-2.5" />
                  )}
                  {mobileState.batteryPercent}%
                </span>
              )}

              <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {elapsedSec < 60
                  ? `${isCall ? 'On call' : 'Active'} ${elapsedSec}s`
                  : `${isCall ? 'On call' : 'Active'} ${formatStudyMinutes(elapsedMin)}`}
              </span>
            </div>

            {targetUrl ? (
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex max-w-full items-start gap-1.5 text-left"
              >
                <h2
                  className={`line-clamp-2 font-bold tracking-tight leading-snug group-hover:text-rose-500 transition-colors ${
                    compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                  }`}
                  style={{ color: 'var(--text-primary)' }}
                >
                  {title}
                </h2>
                <ExternalLink
                  className="mt-1 h-3.5 w-3.5 shrink-0 opacity-60 group-hover:text-rose-500 group-hover:opacity-100"
                  style={{ color: 'var(--text-muted)' }}
                />
              </a>
            ) : (
              <h2
                className={`line-clamp-2 font-bold tracking-tight leading-snug ${
                  compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                {title}
              </h2>
            )}

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {isPrivateBrowser && (
                <span className="font-medium text-rose-400">Private browsing — site hidden</span>
              )}
              {!isPrivateBrowser && isMobileYt && mobileState.channelName && (
                <span className="font-medium">{mobileState.channelName}</span>
              )}
              {!isPrivateBrowser && mobileState.currentDomain && !isMobileYt && (
                <span className="font-mono text-[11px]">{mobileState.currentDomain}</span>
              )}
              {!isPrivateBrowser && !isMobileYt && mobileState.activeMediaTitle && (
                <span className="inline-flex items-center gap-1 truncate max-w-[320px]">
                  <Volume2 className="h-3 w-3 shrink-0 text-emerald-500" />
                  {mobileState.activeMediaTitle}
                  {mobileState.activeMediaApp ? ` • ${mobileState.activeMediaApp}` : ''}
                </span>
              )}
            </div>
          </div>

          {isMobileYt && duration && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="font-mono-stats flex items-center gap-1.5">
                  <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                    {formatTimestamp(livePos)}
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>/ {formatTimestamp(duration)}</span>
                  <span className={`font-semibold ${isShort ? 'text-rose-500' : isYtEntertainment ? 'text-amber-500' : 'text-emerald-500'}`}>
                    ({Math.round(progressPct)}%)
                  </span>
                </div>
                {targetUrl && (
                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:underline"
                  >
                    {isShort ? 'Open Short' : `Open at ${formatTimestamp(livePos)}`}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-surface)' }}>
                <div
                  className={`h-full rounded-full transition-[width] duration-700 ease-linear ${
                    !isVideoPlaying
                      ? 'bg-amber-400'
                      : isShort
                        ? 'bg-rose-500'
                        : isYtEntertainment
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function SingleSessionCard({
  status,
  watching,
  serverNow,
  compact = false,
  showSideBySideBadge = false,
  showDeviceBadge = false,
}: {
  status: LiveStatus;
  watching: CurrentlyWatchingInfo;
  serverNow?: string;
  compact?: boolean;
  showSideBySideBadge?: boolean;
  showDeviceBadge?: boolean;
}) {
  const effectiveItemStatus = watching.sessionStatus ?? status;
  const isBrowser = watching.source === 'browser';
  const isDesktop = watching.source === 'desktop';
  const isYouTubeCom = watching.source === 'youtube_com';
  const isShort = Boolean(watching.isShort || watching.classification === 'shorts');
  const sourceBucket =
    watching.sourceBucket ||
    (isYouTubeCom
      ? isShort
        ? 'yt_shorts'
        : watching.classification === 'study'
          ? 'yt_study'
          : 'yt_entertainment'
      : isDesktop
        ? 'desktop_other'
        : isBrowser
          ? 'other'
          : 'hub');

  const hasEmbeddedVideo = Boolean(watching.videoId);
  const isVideoLike = (!isBrowser && !isDesktop) || hasEmbeddedVideo;

  const isWatching =
    (effectiveItemStatus === 'watching' || effectiveItemStatus === 'active') &&
    (!isVideoLike || watching.isPlaying !== false);
  const isPaused =
    effectiveItemStatus === 'paused' ||
    (isVideoLike && (effectiveItemStatus === 'watching' || effectiveItemStatus === 'active') && watching.isPlaying === false);

  const isDistraction =
    (isYouTubeCom && (watching.classification === 'entertainment' || watching.classification === 'shorts')) ||
    (isBrowser && watching.classification === 'distraction');
  const isShortsAlert = isYouTubeCom && (watching.classification === 'shorts' || isShort);

  const duration =
    typeof watching.durationSeconds === 'number' && watching.durationSeconds > 0
      ? watching.durationSeconds
      : null;
  const playbackRate =
    typeof watching.playbackRate === 'number' && watching.playbackRate >= 0.25 && watching.playbackRate <= 4
      ? watching.playbackRate
      : 1;
  const basePosition = Math.max(0, Number(watching.positionSeconds) || 0);

  const anchorKey = `${watching.clientId ?? watching.source ?? 'hub'}:${watching.pageKey ?? watching.videoId}:${watching.syncedAt ?? ''}:${basePosition}:${isWatching ? 1 : 0}`;

  const [anchor, setAnchor] = useState(() => {
    const serverMs = serverNow ? Date.parse(serverNow) : Date.now();
    const syncedMs = watching.syncedAt ? Date.parse(watching.syncedAt) : serverMs;
    const sessionMs = Date.parse(watching.sessionStartedAt || watching.startedAt);
    return {
      key: anchorKey,
      localAtMs: Date.now(),
      basePos: basePosition,
      elapsedOffsetSec:
        isWatching && !Number.isNaN(serverMs) && !Number.isNaN(syncedMs)
          ? Math.max(0, Math.min(120, (serverMs - syncedMs) / 1000))
          : 0,
      sessionStartMs: Number.isNaN(sessionMs) ? Date.now() : sessionMs,
    };
  });

  useEffect(() => {
    const now = Date.now();
    const serverMs = serverNow ? Date.parse(serverNow) : now;
    const syncedMs = watching.syncedAt ? Date.parse(watching.syncedAt) : serverMs;
    const sessionMs = Date.parse(watching.sessionStartedAt || watching.startedAt);
    const sampleOffsetSec =
      isWatching && !Number.isNaN(serverMs) && !Number.isNaN(syncedMs)
        ? Math.max(0, Math.min(120, (serverMs - syncedMs) / 1000))
        : 0;
    setAnchor((prev) => {
      const sameKey = prev.key.split(':')[0] + ':' + prev.key.split(':')[1] === anchorKey.split(':')[0] + ':' + anchorKey.split(':')[1];
      const currentDisplayed =
        sameKey && isWatching
          ? prev.basePos + (Math.max(0, (now - prev.localAtMs) / 1000) + prev.elapsedOffsetSec) * playbackRate
          : prev.basePos;
      const snap = snapLivePlayhead({
        currentDisplayedPos: currentDisplayed,
        incomingPos: basePosition,
        incomingUpdatedMs: Number.isNaN(syncedMs) ? now : syncedMs,
        localUpdatedMs: sameKey ? prev.localAtMs : 0,
        isPlaying: isWatching,
        playbackRate,
        durationSeconds: duration,
        nowMs: serverMs || now,
      });
      if (snap.didSnap || prev.key !== anchorKey) {
        return {
          key: anchorKey,
          localAtMs: now,
          basePos: snap.nextBasePos,
          elapsedOffsetSec: sampleOffsetSec,
          sessionStartMs: Number.isNaN(sessionMs) ? now : sessionMs,
        };
      }
      return prev;
    });
  }, [anchorKey, basePosition, isWatching, serverNow, watching.syncedAt, watching.sessionStartedAt, watching.startedAt, playbackRate, duration]);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isWatching) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [isWatching]);

  const deltaSec = isWatching
    ? Math.max(0, (nowMs - anchor.localAtMs) / 1000) + anchor.elapsedOffsetSec
    : 0;
  const rawLivePos = isWatching ? anchor.basePos + deltaSec * playbackRate : basePosition;
  const livePos = duration ? Math.min(duration, Math.max(0, rawLivePos)) : Math.max(0, rawLivePos);
  const progressPct = duration ? Math.min(100, Math.max(0, (livePos / duration) * 100)) : 0;

  const sessionElapsedSec = Math.max(0, Math.floor((nowMs - anchor.sessionStartMs) / 1000));
  const sessionElapsedMin = Math.max(1, Math.floor(sessionElapsedSec / 60));

  const targetUrl =
    isDesktop
      ? null
      : isBrowser
        ? watching.url || (watching.domain ? `https://${watching.domain}` : null)
        : watching.videoId
          ? isShort
            ? `https://www.youtube.com/shorts/${encodeURIComponent(watching.videoId)}`
            : `https://www.youtube.com/watch?v=${encodeURIComponent(watching.videoId)}&t=${Math.floor(livePos)}s`
          : watching.url || null;

  const thumbUrl =
    watching.thumbnailUrl ||
    (watching.videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(watching.videoId)}/hqdefault.jpg` : null);

  const cardSurfaceClass = isDistraction
    ? isShortsAlert
      ? 'border-rose-500/45 bg-rose-500/[0.06] dark:bg-rose-500/[0.08]'
      : 'border-amber-500/45 bg-amber-500/[0.06] dark:bg-amber-500/[0.08]'
    : sourceBucket === 'iitm'
      ? 'border-indigo-500/35 bg-indigo-500/[0.05] dark:bg-indigo-500/[0.07]'
      : showSideBySideBadge && watching.isFocused
        ? 'border-emerald-500/45 bg-emerald-500/[0.04] ring-1 ring-emerald-500/20'
        : isWatching
          ? 'border-red-500/35 bg-red-500/[0.04] dark:bg-red-500/[0.06]'
          : 'border-amber-500/35 bg-amber-500/[0.04] dark:bg-amber-500/[0.05]';

  const diff = watching.contextMeta?.difficulty;
  const browserTag =
    watching.browserName &&
    watching.browserName !== 'Browser' &&
    watching.source !== 'desktop'
      ? watching.browserName
      : null;

  const displayTitle =
    watching.title || watching.domain || BUCKET_LABELS[sourceBucket] || 'Active Tab';

  return (
    <motion.div
      key={`${watching.clientId ?? watching.source ?? 'hub'}:${(watching.pageKey ?? watching.videoId) || displayTitle}`}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -3 }}
      transition={{ duration: 0.16 }}
      className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${cardSurfaceClass}`}
    >
      <div className={`flex flex-col gap-3.5 ${compact ? 'sm:flex-row sm:items-center' : 'md:flex-row md:items-center md:gap-4'}`}>
        {/* Left: Real Video Thumbnail OR Crisp Brand Logo Tile */}
        {thumbUrl && isVideoLike ? (
          <div
            className={`relative aspect-video shrink-0 overflow-hidden rounded-xl border bg-black ${
              compact ? 'w-full sm:w-44' : 'w-full md:w-64 lg:w-72'
            }`}
            style={{ borderColor: 'var(--border-strong)' }}
          >
            <img src={thumbUrl} alt={displayTitle} className="h-full w-full object-cover" />

            <div className="absolute left-2 top-2 flex items-center gap-1.5">
              {isWatching ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-red-500/50 bg-black/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-red-400 uppercase">
                  <span className="live-dot-blink h-1.5 w-1.5 rounded-full bg-red-500" />
                  LIVE
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/45 bg-black/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-400 uppercase">
                  <Pause className="h-2.5 w-2.5 fill-current" />
                  PAUSED
                </span>
              )}
              {isShort && (
                <span className="rounded-md bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                  Short
                </span>
              )}
            </div>

            <span className="font-mono-stats absolute right-2 bottom-2.5 rounded bg-black/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {formatTimestamp(livePos)}
              {duration ? ` / ${formatTimestamp(duration)}` : ''}
            </span>

            {duration && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                <div
                  className={`h-full transition-[width] duration-700 ease-linear ${
                    isWatching
                      ? isDistraction
                        ? isShortsAlert
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                        : sourceBucket === 'iitm'
                          ? 'bg-indigo-500'
                          : 'bg-red-500'
                      : 'bg-amber-400'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="relative shrink-0">
            <PlatformLogo
              sourceBucket={sourceBucket}
              domain={watching.domain}
              source={watching.source}
              appKey={watching.contextMeta?.appClass ?? watching.domain}
              size="hero"
              difficulty={diff}
              label={
                isDesktop
                  ? watching.contextMeta?.appName || watching.channelName || BUCKET_LABELS[sourceBucket]
                  : watching.domain?.includes('whatsapp')
                    ? 'WhatsApp Web'
                    : watching.domain?.includes('telegram')
                      ? 'Telegram Web'
                      : sourceBucket === 'other' && watching.domain
                        ? watching.domain
                        : BUCKET_LABELS[sourceBucket] || watching.domain || 'Web'
              }
            />
            <div className="absolute left-2 top-2">
              {isWatching ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-red-500/45 bg-black/80 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-red-400 uppercase">
                  <span className="live-dot-blink h-1.5 w-1.5 rounded-full bg-red-500" />
                  LIVE
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/45 bg-black/80 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-amber-400 uppercase">
                  <Pause className="h-2.5 w-2.5 fill-current" />
                  PAUSED
                </span>
              )}
            </div>
          </div>
        )}

        {/* Right: Metadata + Source Badges + Browser Tag + Live Timer */}
        <div className="flex flex-1 flex-col justify-between gap-2.5 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {showDeviceBadge && (
                <span
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Laptop className="h-2.5 w-2.5 text-rose-500" />
                  Laptop
                </span>
              )}

              {isWatching ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-red-500/35 bg-red-500/12 px-2 py-0.5 text-[10px] font-bold tracking-wide text-red-500 dark:text-red-400 uppercase">
                  <span className="live-dot-blink h-1.5 w-1.5 rounded-full bg-red-500" />
                  <Radio className="h-2.5 w-2.5" />
                  {isVideoLike ? 'Watching' : 'Active'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-600 dark:text-amber-400 uppercase">
                  <Pause className="h-2.5 w-2.5" />
                  {isPaused ? 'Paused' : 'Away'}
                </span>
              )}

              {showSideBySideBadge && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    watching.isFocused
                      ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-500'
                      : 'border-zinc-500/30 bg-zinc-500/10 text-zinc-400'
                  }`}
                >
                  {watching.isFocused ? 'Focused' : 'Side-by-side'}
                </span>
              )}

              {browserTag && (
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {browserTag}
                </span>
              )}

              {isDistraction && isBrowser && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  {watching.contextMeta?.section === 'Messaging' ? 'Messaging' : 'Distraction'}
                </span>
              )}

              {isBrowser && sourceBucket === 'other' && (
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Web • Other
                </span>
              )}

              {isYouTubeCom && watching.classification === 'study' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  <GraduationCap className="h-2.5 w-2.5" />
                  Study{watching.youtubeCategoryName ? ` • ${watching.youtubeCategoryName}` : ''}
                </span>
              )}
              {isYouTubeCom && watching.classification === 'entertainment' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  Entertainment
                </span>
              )}
              {isShortsAlert && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500">
                  <Film className="h-2.5 w-2.5" />
                  Short
                </span>
              )}

              {diff && (
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${DIFF_BADGE[diff]}`}>
                  {diff}
                </span>
              )}
              {(isBrowser || isDesktop) &&
                watching.contextMeta?.section &&
                watching.contextMeta.section !== diff &&
                watching.contextMeta.section !== 'Browsing' &&
                watching.contextMeta.section !== 'Messaging' &&
                watching.contextMeta.section !== 'Distraction' && (
                  <span
                    className="rounded-md border px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {watching.contextMeta.section}
                  </span>
                )}

              <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {isWatching
                  ? sessionElapsedSec < 60
                    ? `Live for ${sessionElapsedSec}s`
                    : `Live for ${formatStudyMinutes(sessionElapsedMin)}`
                  : isVideoLike
                    ? `Paused at ${formatTimestamp(livePos)}`
                    : 'Away'}
              </span>
            </div>

            {targetUrl ? (
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex max-w-full items-start gap-1.5 text-left"
              >
                <h2
                  className={`line-clamp-2 font-bold tracking-tight leading-snug group-hover:text-rose-500 transition-colors ${
                    compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                  }`}
                  style={{ color: 'var(--text-primary)' }}
                >
                  {displayTitle}
                </h2>
                <ExternalLink
                  className="mt-1 h-3.5 w-3.5 shrink-0 opacity-60 group-hover:text-rose-500 group-hover:opacity-100"
                  style={{ color: 'var(--text-muted)' }}
                />
              </a>
            ) : (
              <h2
                className={`line-clamp-2 font-bold tracking-tight leading-snug ${
                  compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                {displayTitle}
              </h2>
            )}

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {watching.subjectName && !isBrowser && !isDesktop && (
                <span
                  className="rounded-md border px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {watching.subjectName}
                </span>
              )}
              {watching.channelName &&
                watching.channelName.toLowerCase() !== 'leetcode.com' &&
                watching.channelName.toLowerCase() !== 'gemini.google.com' &&
                watching.channelName.toLowerCase() !== 'chatgpt.com' && (
                  <span className={sourceBucket === 'other' ? 'font-mono text-[11px]' : 'font-medium'}>
                    {watching.channelName}
                  </span>
                )}
              {!watching.channelName && watching.domain && isBrowser && (
                <span className="font-mono text-[11px]">{watching.domain}</span>
              )}
              {watching.playlistTitle && (
                <span className="truncate max-w-[240px]" style={{ color: 'var(--text-muted)' }}>
                  • {watching.playlistTitle}
                </span>
              )}
            </div>
          </div>

          {isVideoLike && duration && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono-stats flex items-center gap-1.5">
                  <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                    {formatTimestamp(livePos)}
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>/ {formatTimestamp(duration)}</span>
                  <span
                    className={`font-semibold ${
                      isWatching
                        ? isDistraction
                          ? isShortsAlert
                            ? 'text-rose-500'
                            : 'text-amber-500'
                          : sourceBucket === 'iitm'
                            ? 'text-indigo-500'
                            : 'text-red-500'
                        : 'text-amber-500'
                    }`}
                  >
                    ({Math.round(progressPct)}%)
                  </span>
                </div>

                {targetUrl && (
                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:underline"
                  >
                    {isShort ? 'Open Short' : isBrowser ? 'Open Lecture' : `Open at ${formatTimestamp(livePos)}`}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-surface)' }}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-700 ease-linear ${
                    isWatching
                      ? isDistraction
                        ? isShortsAlert
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                        : sourceBucket === 'iitm'
                          ? 'bg-indigo-500'
                          : 'bg-red-500'
                      : 'bg-amber-400'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function LiveWatchingCard({
  status,
  watching,
  visibleSessions,
  backgroundMedia,
  mobileState,
  serverNow,
}: LiveWatchingCardProps) {
  const sessions =
    visibleSessions && visibleSessions.length > 0
      ? visibleSessions
      : watching
        ? [watching]
        : [];
  const showMobileHero = isMobileActivelyLive(mobileState);
  const isHomeScreenIdle = Boolean(
    mobileState &&
      (mobileState.status === 'idle' || mobileState.appName === 'Home Screen') &&
      mobileState.status !== 'offline' &&
      mobileState.status !== 'screen_off'
  );
  const showMobileCompactPill =
    Boolean(mobileState) &&
    (mobileState?.status === 'screen_off' ||
      (isHomeScreenIdle && (sessions.length > 0 || (mobileState?.mobileBackgroundMedia?.length ?? 0) > 0)));

  // Merge Laptop backgroundMedia[] + Mobile mobileBackgroundMedia[] cleanly (deduplicated!)
  const combinedBackgroundMedia: CurrentlyWatchingInfo[] = [];
  const seenBg = new Set<string>();
  for (const bg of backgroundMedia ?? []) {
    const key = bg.videoId ? `vid:${bg.videoId}` : `pk:${bg.pageKey || bg.url || bg.title}`;
    if (seenBg.has(key)) continue;
    seenBg.add(key);
    combinedBackgroundMedia.push(bg);
  }
  for (const mbg of mobileState?.mobileBackgroundMedia ?? []) {
    if (!mbg || !mbg.title) continue;
    const key = mbg.videoId ? `vid:${mbg.videoId}` : `mob:${mbg.packageName || mbg.appName}:${mbg.title.toLowerCase()}`;
    if (seenBg.has(key)) continue;
    seenBg.add(key);
    const isYt = Boolean(mbg.videoId || (mbg.packageName || '').toLowerCase().includes('youtube') || mbg.appName.toLowerCase().includes('youtube'));
    combinedBackgroundMedia.push({
      source: 'mobile',
      sourceBucket: isYt ? 'yt_entertainment' : 'mobile_other',
      domain: mbg.packageName || mbg.appName,
      videoId: mbg.videoId || '',
      title: mbg.title,
      channelName: mbg.channelName || null,
      thumbnailUrl: mbg.thumbnailUrl || (mbg.videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(mbg.videoId)}/hqdefault.jpg` : null),
      positionSeconds: mbg.positionSeconds ?? 0,
      durationSeconds: mbg.durationSeconds ?? null,
      isPlaying: mbg.isPlaying !== false,
      playbackRate: 1,
      sessionStartedAt: mobileState?.syncedAt || new Date().toISOString(),
      startedAt: mobileState?.syncedAt || new Date().toISOString(),
      browserName: `Mobile • ${mbg.appName}`,
      clientId: 'mobile-bg',
      isBackgroundMedia: true,
    });
  }

  if (sessions.length === 0 && !showMobileHero && !showMobileCompactPill && combinedBackgroundMedia.length === 0) {
    return null;
  }

  const totalHeroCards = sessions.length + (showMobileHero ? 1 : 0);
  const isMultiCard = totalHeroCards > 1;
  const hasBothDevices = sessions.length > 0 && showMobileHero;

  return (
    <div className="space-y-3">
      {isMultiCard && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tracking-wide uppercase text-red-500 dark:text-red-400">
          <span className="live-dot-blink h-2 w-2 rounded-full bg-red-500" />
          <span>
            {hasBothDevices
              ? `LIVE • Laptop (${sessions.length}) + Mobile Active Simultaneously`
              : `LIVE • ${sessions.length} windows side-by-side`}
          </span>
        </div>
      )}

      {totalHeroCards > 0 && (
        <AnimatePresence mode="popLayout">
          <div className={isMultiCard ? 'grid grid-cols-1 gap-3.5 lg:grid-cols-2' : ''}>
            {sessions.map((session) => (
              <SingleSessionCard
                key={session.clientId ? `${session.clientId}:${session.pageKey ?? session.videoId}` : `${session.source ?? 'hub'}:${session.title}`}
                status={session.sessionStatus ?? status}
                watching={session}
                serverNow={serverNow}
                compact={isMultiCard}
                showSideBySideBadge={sessions.length > 1}
                showDeviceBadge={hasBothDevices}
              />
            ))}
            {showMobileHero && mobileState && (
              <MobileLiveCard mobileState={mobileState} serverNow={serverNow} compact={isMultiCard} />
            )}
          </div>
        </AnimatePresence>
      )}

      {/* Calm Mobile Screen-Off / Idle Pill when paired alongside Laptop */}
      {showMobileCompactPill && mobileState && (
        <div
          className="inline-flex flex-wrap items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-medium"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-secondary)',
          }}
        >
          <Smartphone
            className={`h-3.5 w-3.5 ${
              mobileState.status === 'idle' && mobileState.usageAccessGranted === false
                ? 'text-amber-500'
                : 'text-zinc-400'
            }`}
          />
          <span>
            {mobileState.status === 'screen_off'
              ? 'Mobile • Screen locked (Idle)'
              : mobileState.usageAccessGranted === false
                ? 'Mobile • Connected (Grant Usage Access)'
                : mobileState.appName === 'Home Screen'
                  ? 'Mobile • Home Screen (Idle)'
                  : 'Mobile • Connected (Idle)'}
          </span>
          {mobileState.incognitoOpen && (
            <span className="inline-flex items-center gap-1 font-semibold text-rose-500">
              • <EyeOff className="h-3 w-3" /> Incognito open
            </span>
          )}
          {typeof mobileState.batteryPercent === 'number' && (
            <span className="font-mono-stats" style={{ color: 'var(--text-muted)' }}>
              • {mobileState.batteryPercent}%{mobileState.isCharging ? ' ⚡' : ''}
            </span>
          )}
        </div>
      )}

      {/* Compact "Playing in Background" Strip (same-browser audio tabs + occluded browsers + mobile background media) */}
      {combinedBackgroundMedia.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            <Volume2 className="h-3.5 w-3.5 text-emerald-500" />
            <span>Playing in Background</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {combinedBackgroundMedia.map((bg, i) => {
              const bgHref =
                bg.url ||
                (bg.videoId
                  ? `https://www.youtube.com/watch?v=${encodeURIComponent(bg.videoId)}`
                  : bg.source !== 'mobile' && bg.domain
                    ? `https://${bg.domain}`
                    : null);
              const inner = (
                <>
                  {bg.thumbnailUrl ? (
                    <img
                      src={bg.thumbnailUrl}
                      alt={bg.title}
                      loading="lazy"
                      className="h-10 w-16 shrink-0 rounded-lg object-cover border"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    />
                  ) : (
                    <PlatformLogo
                      sourceBucket={bg.sourceBucket}
                      domain={bg.domain}
                      source={bg.source}
                      size="sm"
                      label={bg.browserName}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-xs font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {bg.title}
                    </p>
                    <p className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {bg.browserName || 'Browser'}
                      {bg.source !== 'mobile' && bg.domain ? ` • ${bg.domain}` : ''}
                      {bg.channelName && bg.channelName !== bg.domain ? ` • ${bg.channelName}` : ''}
                    </p>
                  </div>
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                </>
              );
              return bgHref ? (
                <a
                  key={`${bg.clientId ?? i}:${bg.videoId || bg.pageKey || bg.url || i}`}
                  href={bgHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 rounded-xl border px-3 py-2 transition-colors hover:border-emerald-500/40"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {inner}
                </a>
              ) : (
                <div
                  key={`${bg.clientId ?? i}:${bg.videoId || bg.pageKey || i}`}
                  className="flex items-center gap-2.5 rounded-xl border px-3 py-2"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {inner}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
