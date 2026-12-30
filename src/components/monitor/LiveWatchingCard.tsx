import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ExternalLink,
  Film,
  GraduationCap,
  Pause,
  Radio,
  Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CurrentlyWatchingInfo, LiveStatus } from '../../services/monitorService';
import { formatStudyMinutes, formatTimestamp } from '../../utils/format';
import { PlatformLogo } from './PlatformLogo';

interface LiveWatchingCardProps {
  status: LiveStatus;
  watching?: CurrentlyWatchingInfo | null;
  visibleSessions?: CurrentlyWatchingInfo[];
  backgroundMedia?: CurrentlyWatchingInfo[];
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
  other: 'Browser',
};

const DIFF_BADGE: Record<'Easy' | 'Medium' | 'Hard', string> = {
  Easy: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500',
  Medium: 'border-amber-500/35 bg-amber-500/12 text-amber-500',
  Hard: 'border-rose-500/35 bg-rose-500/12 text-rose-500',
};

function SingleSessionCard({
  status,
  watching,
  serverNow,
  compact = false,
  showSideBySideBadge = false,
}: {
  status: LiveStatus;
  watching: CurrentlyWatchingInfo;
  serverNow?: string;
  compact?: boolean;
  showSideBySideBadge?: boolean;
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
    const serverMs = serverNow ? Date.parse(serverNow) : Date.now();
    const syncedMs = watching.syncedAt ? Date.parse(watching.syncedAt) : serverMs;
    const sessionMs = Date.parse(watching.sessionStartedAt || watching.startedAt);
    setAnchor({
      key: anchorKey,
      localAtMs: Date.now(),
      basePos: basePosition,
      elapsedOffsetSec:
        isWatching && !Number.isNaN(serverMs) && !Number.isNaN(syncedMs)
          ? Math.max(0, Math.min(120, (serverMs - syncedMs) / 1000))
          : 0,
      sessionStartMs: Number.isNaN(sessionMs) ? Date.now() : sessionMs,
    });
  }, [anchorKey, basePosition, isWatching, serverNow, watching.syncedAt, watching.sessionStartedAt, watching.startedAt]);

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

  return (
    <motion.div
      key={`${watching.clientId ?? watching.source ?? 'hub'}:${(watching.pageKey ?? watching.videoId) || watching.title}`}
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
            <img src={thumbUrl} alt={watching.title} className="h-full w-full object-cover" />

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
                  : BUCKET_LABELS[sourceBucket] || watching.domain || 'Browser'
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
                  Distraction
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
              {(isBrowser || isDesktop) && watching.contextMeta?.section && watching.contextMeta.section !== diff && (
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
                  {watching.title}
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
                {watching.title}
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
                  <span className="font-medium">{watching.channelName}</span>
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
  serverNow,
}: LiveWatchingCardProps) {
  const sessions =
    visibleSessions && visibleSessions.length > 0
      ? visibleSessions
      : watching
        ? [watching]
        : [];

  if (sessions.length === 0) return null;
  const isSplitScreen = sessions.length > 1;

  return (
    <div className="space-y-2.5">
      {isSplitScreen && (
        <div className="flex items-center gap-2 text-[11px] font-bold tracking-wide uppercase text-red-500 dark:text-red-400">
          <span className="live-dot-blink h-2 w-2 rounded-full bg-red-500" />
          <span>LIVE • {sessions.length} windows side-by-side</span>
        </div>
      )}

      <AnimatePresence mode="popLayout">
        <div className={isSplitScreen ? 'grid grid-cols-1 gap-3.5 lg:grid-cols-2' : ''}>
          {sessions.map((session) => (
            <SingleSessionCard
              key={session.clientId ? `${session.clientId}:${session.pageKey ?? session.videoId}` : `${session.source ?? 'hub'}:${session.title}`}
              status={session.sessionStatus ?? status}
              watching={session}
              serverNow={serverNow}
              compact={isSplitScreen}
              showSideBySideBadge={isSplitScreen}
            />
          ))}
        </div>
      </AnimatePresence>

      {backgroundMedia && backgroundMedia.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-secondary)',
          }}
        >
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
          <span className="font-semibold">Also playing in background:</span>
          {backgroundMedia.map((bg, i) => (
            <span key={`${bg.clientId ?? i}:${bg.videoId}`} className="truncate max-w-[320px]">
              {bg.title}
              {bg.browserName ? ` • ${bg.browserName}` : ''}
              {i < backgroundMedia.length - 1 ? ',' : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
