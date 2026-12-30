import { AlertCircle, ExternalLink } from 'lucide-react';
import { useEffect, useRef, type MutableRefObject } from 'react';
import { loadYouTubeIframeApi, type YTPlayerInstance } from '../../utils/youtubeIframeApi';
import {
  getVideoThumbnailUrl,
  getYouTubePlaylistEmbedUrl,
  getYouTubePlaylistUrl,
  getYouTubeVideoEmbedUrl,
  getYouTubeVideoUrl,
} from '../../utils/youtubeUrlParser';

export interface YouTubeLiveSnapshot {
  positionSeconds: number;
  durationSeconds?: number;
  playbackRate: number;
  isPlaying: boolean;
}

interface YouTubePlayerProps {
  type: 'video' | 'playlist';
  externalId: string;
  title: string;
  autoplay?: boolean;
  startSeconds?: number;
  externalOpenUrl?: string;
  ambientMode?: boolean;
  ambientThumbnailUrl?: string;
  onProgress?: (positionSeconds: number, durationSeconds?: number) => void;
  onEnded?: () => void;
  onPlaybackStateChange?: (
    state: 'playing' | 'paused' | 'ended' | 'buffering' | 'unstarted' | 'cued',
    snapshot?: YouTubeLiveSnapshot
  ) => void;
  onSeek?: (snapshot: YouTubeLiveSnapshot) => void;
  snapshotGetterRef?: MutableRefObject<(() => YouTubeLiveSnapshot | null) | null>;
}

const PROGRESS_POLL_INTERVAL_MS = 10_000;
const SEEK_CHECK_INTERVAL_MS = 1_500;
const SEEK_THRESHOLD_SECONDS = 4;
const SEEK_DEBOUNCE_MS = 850;

export function YouTubePlayer({
  type,
  externalId,
  title,
  autoplay = false,
  startSeconds = 0,
  externalOpenUrl,
  ambientMode = false,
  ambientThumbnailUrl,
  onProgress,
  onEnded,
  onPlaybackStateChange,
  onSeek,
  snapshotGetterRef,
}: YouTubePlayerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);
  const onPlaybackStateChangeRef = useRef(onPlaybackStateChange);
  const onSeekRef = useRef(onSeek);
  const startSecondsRef = useRef(startSeconds);
  const titleRef = useRef(title);

  onProgressRef.current = onProgress;
  onEndedRef.current = onEnded;
  onPlaybackStateChangeRef.current = onPlaybackStateChange;
  onSeekRef.current = onSeek;
  startSecondsRef.current = startSeconds;
  titleRef.current = title;

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !externalId) return;

    let cancelled = false;
    let player: YTPlayerInstance | null = null;
    let pollTimer: number | null = null;
    let seekTimer: number | null = null;
    let seekDebounceTimer: number | null = null;
    let hasStartedPlaying = false;
    let isCurrentlyPlaying = false;
    let lastSamplePos: number | null = null;
    let lastSampleAtMs = 0;

    const initialStart = Math.max(0, Math.floor(startSecondsRef.current || 0));
    const origin =
      typeof window !== 'undefined' && window.location.origin ? window.location.origin : undefined;

    const embedSrc =
      type === 'video'
        ? getYouTubeVideoEmbedUrl(externalId, autoplay, initialStart, origin)
        : getYouTubePlaylistEmbedUrl(externalId, autoplay, origin);

    container.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.src = embedSrc;
    iframe.title = titleRef.current || 'YouTube Study Player';
    iframe.className = 'h-full w-full border-0';
    iframe.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allowFullscreen = true;
    container.appendChild(iframe);

    const readLiveSnapshot = (forcePlaying?: boolean): YouTubeLiveSnapshot | null => {
      if (!player || typeof player.getCurrentTime !== 'function') return null;
      try {
        const currentTime = player.getCurrentTime();
        if (!Number.isFinite(currentTime) || currentTime < 0) return null;
        const duration =
          typeof player.getDuration === 'function' ? player.getDuration() : undefined;
        const rawRate =
          typeof player.getPlaybackRate === 'function' ? player.getPlaybackRate() : 1;
        const playbackRate =
          Number.isFinite(rawRate) && rawRate >= 0.25 && rawRate <= 4 ? rawRate : 1;
        return {
          positionSeconds: Math.round(currentTime * 10) / 10,
          durationSeconds:
            duration && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : undefined,
          playbackRate,
          isPlaying: forcePlaying !== undefined ? forcePlaying : isCurrentlyPlaying,
        };
      } catch {
        return null;
      }
    };

    if (snapshotGetterRef) {
      snapshotGetterRef.current = () => readLiveSnapshot();
    }

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (seekTimer !== null) {
        window.clearInterval(seekTimer);
        seekTimer = null;
      }
      if (seekDebounceTimer !== null) {
        window.clearTimeout(seekDebounceTimer);
        seekDebounceTimer = null;
      }
    };

    const emitCurrentTime = (forceIfStarted = false) => {
      const snap = readLiveSnapshot();
      if (!snap) return;
      if (snap.positionSeconds > 1 || (forceIfStarted && hasStartedPlaying)) {
        onProgressRef.current?.(snap.positionSeconds, snap.durationSeconds);
      }
    };

    const scheduleSeekEmit = (snap: YouTubeLiveSnapshot) => {
      if (seekDebounceTimer !== null) {
        window.clearTimeout(seekDebounceTimer);
      }
      seekDebounceTimer = window.setTimeout(() => {
        seekDebounceTimer = null;
        if (!cancelled) {
          onSeekRef.current?.(readLiveSnapshot() ?? snap);
        }
      }, SEEK_DEBOUNCE_MS);
    };

    const checkForSeekJump = () => {
      if (document.visibilityState !== 'visible') return;
      const snap = readLiveSnapshot();
      if (!snap) return;
      const now = Date.now();
      if (lastSamplePos !== null && lastSampleAtMs > 0) {
        const elapsedSec = Math.max(0, (now - lastSampleAtMs) / 1000);
        const expected = isCurrentlyPlaying
          ? lastSamplePos + elapsedSec * snap.playbackRate
          : lastSamplePos;
        if (Math.abs(snap.positionSeconds - expected) > SEEK_THRESHOLD_SECONDS) {
          scheduleSeekEmit(snap);
        }
      }
      lastSamplePos = snap.positionSeconds;
      lastSampleAtMs = now;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        emitCurrentTime(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || typeof YT.Player !== 'function' || !iframe.isConnected) {
        return;
      }

      try {
        const playingCode = YT.PlayerState?.PLAYING ?? 1;
        const pausedCode = YT.PlayerState?.PAUSED ?? 2;
        const endedCode = YT.PlayerState?.ENDED ?? 0;
        const bufferingCode = YT.PlayerState?.BUFFERING ?? 3;
        const cuedCode = YT.PlayerState?.CUED ?? 5;
        const unstartedCode = YT.PlayerState?.UNSTARTED ?? -1;

        player = new YT.Player(iframe, {
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              if (initialStart > 0 && type === 'video') {
                try {
                  const t = ev.target.getCurrentTime?.() ?? 0;
                  if (t < initialStart - 2) {
                    ev.target.seekTo?.(initialStart, true);
                  }
                } catch {
                  // Ignore
                }
              }
              const snap = readLiveSnapshot(false);
              if (snap) {
                lastSamplePos = snap.positionSeconds;
                lastSampleAtMs = Date.now();
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const state = ev.data;
              if (state === playingCode) {
                hasStartedPlaying = true;
                isCurrentlyPlaying = true;
                const snap = readLiveSnapshot(true) ?? undefined;
                if (snap) {
                  lastSamplePos = snap.positionSeconds;
                  lastSampleAtMs = Date.now();
                }
                onPlaybackStateChangeRef.current?.('playing', snap);
                stopPolling();
                pollTimer = window.setInterval(() => {
                  emitCurrentTime(true);
                }, PROGRESS_POLL_INTERVAL_MS);
                seekTimer = window.setInterval(checkForSeekJump, SEEK_CHECK_INTERVAL_MS);
              } else if (state === pausedCode) {
                isCurrentlyPlaying = false;
                const snap = readLiveSnapshot(false) ?? undefined;
                if (snap) {
                  lastSamplePos = snap.positionSeconds;
                  lastSampleAtMs = Date.now();
                }
                onPlaybackStateChangeRef.current?.('paused', snap);
                stopPolling();
                emitCurrentTime(true);
              } else if (state === endedCode) {
                isCurrentlyPlaying = false;
                const snap = readLiveSnapshot(false) ?? undefined;
                onPlaybackStateChangeRef.current?.('ended', snap);
                stopPolling();
                onEndedRef.current?.();
              } else {
                // BUFFERING (3), UNSTARTED (-1), CUED (5) -> strictly pause study timers!
                isCurrentlyPlaying = false;
                const reason =
                  state === bufferingCode
                    ? 'buffering'
                    : state === cuedCode
                      ? 'cued'
                      : state === unstartedCode
                        ? 'unstarted'
                        : 'paused';
                const snap = readLiveSnapshot(false) ?? undefined;
                onPlaybackStateChangeRef.current?.(reason, snap);
                stopPolling();
              }
            },
          },
        });
      } catch {
        // Fallback standard iframe continues working seamlessly
      }
    });

    return () => {
      cancelled = true;
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      emitCurrentTime(true);
      if (snapshotGetterRef) {
        snapshotGetterRef.current = null;
      }
      try {
        player?.destroy?.();
      } catch {
        // Ignore cleanup error
      }
      if (container) {
        container.innerHTML = '';
      }
    };
  }, [type, externalId, autoplay, snapshotGetterRef]);

  if (!externalId) {
    return (
      <div className="surface-card flex aspect-video w-full flex-col items-center justify-center rounded-xl p-6 text-center">
        <AlertCircle className="h-8 w-8 text-amber-500 mb-2" />
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          Invalid media identifier
        </p>
        <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
          This resource does not have a valid YouTube ID.
        </p>
      </div>
    );
  }

  const watchUrl =
    externalOpenUrl ||
    (type === 'video' ? getYouTubeVideoUrl(externalId) : getYouTubePlaylistUrl(externalId));

  const glowThumb =
    ambientThumbnailUrl || (type === 'video' ? getVideoThumbnailUrl(externalId, 'hqdefault') : '');

  return (
    <div className="space-y-2.5">
      <div className="relative isolate">
        {/* Lightweight Optional Ambient Cinema Glow (disabled by default for battery/iGPU) */}
        {ambientMode && glowThumb && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 sm:-inset-4 z-0 opacity-35 dark:opacity-50"
            style={{
              WebkitMaskImage: 'radial-gradient(ellipse 75% 75% at 50% 50%, black 35%, transparent 78%)',
              maskImage: 'radial-gradient(ellipse 75% 75% at 50% 50%, black 35%, transparent 78%)',
            }}
          >
            <img
              src={glowThumb}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover blur-lg"
            />
          </div>
        )}

        <div
          className="relative z-10 aspect-video w-full overflow-hidden rounded-2xl border bg-black shadow-2xl"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div ref={mountRef} className="h-full w-full" />
        </div>
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>
          Distraction-free embed — if blocked by the uploader, use Open on YouTube.
        </span>
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium hover:underline"
          style={{ color: 'var(--text-secondary)' }}
        >
          Open on YouTube
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
