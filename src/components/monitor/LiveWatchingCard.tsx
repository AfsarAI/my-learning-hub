import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ExternalLink,
  Film,
  GraduationCap,
  Pause,
  Play,
  Radio,
  Tv,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CurrentlyWatchingInfo, LiveStatus } from '../../services/monitorService';
import { formatStudyMinutes, formatTimestamp } from '../../utils/format';

interface LiveWatchingCardProps {
  status: LiveStatus;
  watching: CurrentlyWatchingInfo;
  serverNow?: string;
}

export function LiveWatchingCard({ status, watching, serverNow }: LiveWatchingCardProps) {
  const isWatching = status === 'watching' && watching.isPlaying !== false;
  const isPaused = status === 'paused' || (status === 'watching' && watching.isPlaying === false);

  const isYouTubeCom = watching.source === 'youtube_com';
  const isShort = Boolean(watching.isShort || watching.classification === 'shorts');
  const classification =
    watching.classification === 'shorts' ||
    watching.classification === 'entertainment' ||
    watching.classification === 'study'
      ? watching.classification
      : isShort
        ? 'shorts'
        : 'study';
  const isDistraction = isYouTubeCom && (classification === 'entertainment' || classification === 'shorts');

  const duration =
    typeof watching.durationSeconds === 'number' && watching.durationSeconds > 0
      ? watching.durationSeconds
      : null;
  const playbackRate =
    typeof watching.playbackRate === 'number' && watching.playbackRate >= 0.25 && watching.playbackRate <= 4
      ? watching.playbackRate
      : 1;
  const basePosition = Math.max(0, Number(watching.positionSeconds) || 0);

  const [anchor, setAnchor] = useState<{
    key: string;
    localAtMs: number;
    basePos: number;
    elapsedOffsetSec: number;
    sessionStartMs: number;
  }>(() => {
    const serverMs = serverNow ? Date.parse(serverNow) : Date.now();
    const syncedMs = watching.syncedAt ? Date.parse(watching.syncedAt) : serverMs;
    const sessionMs = Date.parse(watching.sessionStartedAt || watching.startedAt);
    return {
      key: `${watching.videoId}:${watching.syncedAt ?? ''}:${basePosition}:${isWatching ? 1 : 0}`,
      localAtMs: Date.now(),
      basePos: basePosition,
      elapsedOffsetSec:
        isWatching && !Number.isNaN(serverMs) && !Number.isNaN(syncedMs)
          ? Math.max(0, Math.min(120, (serverMs - syncedMs) / 1000))
          : 0,
      sessionStartMs: Number.isNaN(sessionMs) ? Date.now() : sessionMs,
    };
  });

  const anchorKey = `${watching.videoId}:${watching.syncedAt ?? ''}:${basePosition}:${isWatching ? 1 : 0}`;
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

  const sessionElapsedMin = Math.max(
    1,
    Math.floor(Math.max(0, nowMs - anchor.sessionStartMs) / 60_000)
  );

  const ytUrl = watching.videoId
    ? isShort
      ? `https://www.youtube.com/shorts/${encodeURIComponent(watching.videoId)}`
      : `https://www.youtube.com/watch?v=${encodeURIComponent(watching.videoId)}&t=${Math.floor(livePos)}s`
    : watching.url || null;

  const thumbUrl =
    watching.thumbnailUrl ||
    (watching.videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(watching.videoId)}/hqdefault.jpg` : null);

  const cardSurfaceClass = isDistraction
    ? classification === 'shorts'
      ? 'border-rose-500/45 bg-rose-500/[0.06] dark:bg-rose-500/[0.08]'
      : 'border-amber-500/45 bg-amber-500/[0.06] dark:bg-amber-500/[0.08]'
    : isWatching
      ? 'border-red-500/35 bg-red-500/[0.04] dark:bg-red-500/[0.06]'
      : 'border-amber-500/35 bg-amber-500/[0.04] dark:bg-amber-500/[0.05]';

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${watching.source ?? 'hub'}:${watching.videoId || watching.title}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.2 }}
        className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${cardSurfaceClass}`}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          {/* 16:9 Thumbnail + LIVE Overlay + Live Red Progress Bar */}
          <div
            className="relative aspect-video w-full md:w-64 lg:w-72 shrink-0 overflow-hidden rounded-xl border bg-black"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={watching.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-zinc-900">
                <Play className="h-8 w-8 text-zinc-500" />
              </div>
            )}

            {/* Top-left LIVE / PAUSED Badge */}
            <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
              {isWatching ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-red-500/50 bg-black/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-red-400 uppercase">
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
              {playbackRate !== 1 && (
                <span className="font-mono-stats rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {playbackRate}x
                </span>
              )}
            </div>

            {/* Bottom-right Live Timestamp */}
            <span className="font-mono-stats absolute right-2 bottom-2.5 rounded bg-black/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {formatTimestamp(livePos)}
              {duration ? ` / ${formatTimestamp(duration)}` : ''}
            </span>

            {/* Bottom Edge Live Progress Bar */}
            {duration && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                <div
                  className={`h-full transition-[width] duration-700 ease-linear ${
                    isWatching
                      ? isDistraction
                        ? classification === 'shorts'
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                        : 'bg-red-500'
                      : 'bg-amber-400'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>

          {/* Right: Metadata + Source & Accountability Badges + Live Ticker */}
          <div className="flex flex-1 flex-col justify-between gap-3 min-w-0">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {isWatching ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/12 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-red-500 dark:text-red-400 uppercase">
                    <span className="live-dot-blink h-2 w-2 rounded-full bg-red-500" />
                    <Radio className="h-3 w-3" />
                    Now Watching
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-amber-600 dark:text-amber-400 uppercase">
                    <Pause className="h-3 w-3" />
                    {isPaused ? 'Paused' : 'Idle'}
                  </span>
                )}

                {/* Source Pill */}
                {isYouTubeCom ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Tv className="h-3 w-3 text-red-500" />
                    On YouTube.com
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-rose-500">
                    <GraduationCap className="h-3 w-3" />
                    On My Learning Hub
                  </span>
                )}

                {/* Accountability Classification Pill for YouTube.com */}
                {isYouTubeCom && classification === 'study' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <GraduationCap className="h-3 w-3" />
                    Study{watching.youtubeCategoryName ? ` • ${watching.youtubeCategoryName}` : ''}
                  </span>
                )}

                {isYouTubeCom && classification === 'entertainment' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="h-3 w-3" />
                    Entertainment • YouTube.com
                  </span>
                )}

                {isYouTubeCom && classification === 'shorts' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-500">
                    <Film className="h-3 w-3" />
                    YouTube Short
                  </span>
                )}

                <span className="font-mono-stats text-xs" style={{ color: 'var(--text-muted)' }}>
                  {isWatching
                    ? `Live for ${formatStudyMinutes(sessionElapsedMin)}`
                    : `Paused at ${formatTimestamp(livePos)}`}
                </span>
              </div>

              {ytUrl ? (
                <a
                  href={ytUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex max-w-full items-start gap-1.5 text-left"
                >
                  <h2
                    className="line-clamp-2 text-base sm:text-lg font-bold tracking-tight leading-snug group-hover:text-red-500 transition-colors"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {watching.title}
                  </h2>
                  <ExternalLink
                    className="mt-1 h-3.5 w-3.5 shrink-0 opacity-60 group-hover:text-red-500 group-hover:opacity-100"
                    style={{ color: 'var(--text-muted)' }}
                  />
                </a>
              ) : (
                <h2
                  className="line-clamp-2 text-base sm:text-lg font-bold tracking-tight leading-snug"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {watching.title}
                </h2>
              )}

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                {watching.subjectName && (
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
                {watching.channelName && <span className="font-medium">{watching.channelName}</span>}
                {watching.playlistTitle && (
                  <span className="truncate max-w-[260px]" style={{ color: 'var(--text-muted)' }}>
                    • {watching.playlistTitle}
                  </span>
                )}
              </div>
            </div>

            {/* Live Progress Bar & Readout */}
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono-stats flex items-center gap-2">
                  <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                    {formatTimestamp(livePos)}
                  </span>
                  {duration && (
                    <>
                      <span style={{ color: 'var(--text-muted)' }}>/ {formatTimestamp(duration)}</span>
                      <span
                        className={`font-semibold ${
                          isWatching
                            ? isDistraction
                              ? classification === 'shorts'
                                ? 'text-rose-500'
                                : 'text-amber-500'
                              : 'text-red-500'
                            : 'text-amber-500'
                        }`}
                      >
                        ({Math.round(progressPct)}%)
                      </span>
                    </>
                  )}
                </div>

                {ytUrl && (
                  <a
                    href={ytUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:underline"
                  >
                    {isShort ? 'Open Short' : `Open at ${formatTimestamp(livePos)}`}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {duration && (
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ease-linear ${
                      isWatching
                        ? isDistraction
                          ? classification === 'shorts'
                            ? 'bg-rose-500'
                            : 'bg-amber-500'
                          : 'bg-red-500'
                        : 'bg-amber-400'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
