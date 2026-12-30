import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Heart,
  KeyRound,
  ListVideo,
  Loader2,
  Maximize2,
  Minimize2,
  NotebookPen,
  Play,
  PlaySquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CategorySelectWithCreate } from '../components/common/CategorySelectWithCreate';
import { EmptyState } from '../components/common/EmptyState';
import { YouTubePlayer, type YouTubeLiveSnapshot } from '../components/player/YouTubePlayer';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import { useMonitor } from '../context/MonitorContext';
import { sendMonitorHeartbeat } from '../services/monitorService';
import { fetchPlaylistWithItems, fetchVideoMetadata } from '../services/youtubeApiService';
import type { PlaylistItem } from '../types';
import {
  formatPublishedRelative,
  formatTimestamp,
  formatViewCount,
  getLocalDateKey,
} from '../utils/format';
import { calculateStreakStats } from '../utils/streaks';
import {
  getVideoThumbnailUrl,
  getYouTubePlaylistUrl,
  getYouTubeVideoUrl,
} from '../utils/youtubeUrlParser';

interface ExternalLocationState {
  title?: string;
  channelTitle?: string;
  channelId?: string;
  thumbnailUrl?: string;
  description?: string;
  durationSeconds?: number;
  durationFormatted?: string;
  viewCount?: number;
  publishedAt?: string;
  fromChannelPath?: string;
  fromChannelName?: string;
}

export function PlayerPage() {
  const { type, id } = useParams<{ type: string; id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const {
    data,
    sortedCategories,
    resolvedApi,
    tourOpen,
    commandPaletteOpen,
    shortcutsOpen,
    getCategoryById,
    findSavedChannel,
    markVideoAccessed,
    markPlaylistAccessed,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
    togglePlaylistFavorite,
    togglePlaylistItemCompleted,
    syncPlaylistById,
    saveVideoNote,
    recordStudyMinutes,
    savePlaybackProgress,
    markLastPlayed,
    addVideo,
    addPlaylist,
    updateSettings,
  } = useLearning();
  const { authMode, getValidToken } = useAuth();
  const { isAllowed: isMonitorAllowed, profile: monitorProfile } = useMonitor();
  const { t, tf } = useLanguage();

  // Support both saved routes (`/watch/video/:id`, `/watch/playlist/:id`)
  // and external search preview routes (`/watch/external-video/:id`, `/watch/external-playlist/:id`)
  const isSavedVideo = type === 'video';
  const isSavedPlaylist = type === 'playlist';
  const isExternalVideo = type === 'external-video';
  const isExternalPlaylist = type === 'external-playlist';

  const savedVideo = isSavedVideo ? data.videos.find((v) => v.id === id) : undefined;
  const savedPlaylist = isSavedPlaylist ? data.playlists.find((p) => p.id === id) : undefined;

  const locationState = (location.state as ExternalLocationState | null) ?? null;

  // External preview state (for unsaved Play Now from Search / Channel)
  const [extTitle, setExtTitle] = useState(locationState?.title ?? '');
  const [extChannel, setExtChannel] = useState(locationState?.channelTitle ?? '');
  const [extChannelId, setExtChannelId] = useState(locationState?.channelId ?? '');
  const [extDuration, setExtDuration] = useState(locationState?.durationFormatted ?? '');
  const [extDurationSec, setExtDurationSec] = useState(locationState?.durationSeconds ?? 0);
  const [extViewCount, setExtViewCount] = useState<number | undefined>(locationState?.viewCount);
  const [extPublishedAt, setExtPublishedAt] = useState<string | undefined>(locationState?.publishedAt);
  const [extItems, setExtItems] = useState<PlaylistItem[]>([]);
  const [extThumb, setExtThumb] = useState(locationState?.thumbnailUrl ?? '');
  const [extLoading, setExtLoading] = useState(false);

  const [queueFilter, setQueueFilter] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [saveCategoryId, setSaveCategoryId] = useState(sortedCategories[0]?.id ?? '');
  const [savedNowId, setSavedNowId] = useState<string | null>(null);
  const [zenMode, setZenMode] = useState(false);
  const [rightTab, setRightTab] = useState<'queue' | 'notes'>('queue');
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);

  const category = savedVideo
    ? getCategoryById(savedVideo.categoryId)
    : savedPlaylist
      ? getCategoryById(savedPlaylist.categoryId)
      : undefined;

  // Check if external item happens to already exist in library
  const alreadySavedVideo = isExternalVideo
    ? data.videos.find((v) => v.videoId === id)
    : undefined;
  const alreadySavedPlaylist = isExternalPlaylist
    ? data.playlists.find((p) => p.playlistId === id)
    : undefined;

  // Fetch metadata for unsaved external preview if API key is present
  useEffect(() => {
    if (!id || (!isExternalVideo && !isExternalPlaylist)) return;
    setSavedNowId(null);

    if (!resolvedApi.available) return;
    let cancelled = false;
    setExtLoading(true);

    if (isExternalVideo) {
      fetchVideoMetadata(id, resolvedApi)
        .then((meta) => {
          if (cancelled || !meta) return;
          setExtTitle(meta.title);
          setExtChannel(meta.channelTitle);
          if (meta.channelId) setExtChannelId(meta.channelId);
          setExtDuration(meta.durationFormatted);
          setExtDurationSec(meta.durationSeconds);
          if (meta.viewCount !== undefined) setExtViewCount(meta.viewCount);
          if (meta.publishedAt) setExtPublishedAt(meta.publishedAt);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setExtLoading(false);
        });
    } else if (isExternalPlaylist) {
      fetchPlaylistWithItems(id, resolvedApi)
        .then((bundle) => {
          if (cancelled) return;
          setExtTitle(bundle.title);
          setExtChannel(bundle.channelTitle);
          setExtThumb(bundle.thumbnailUrl);
          setExtItems(bundle.items);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setExtLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [type, id, isExternalVideo, isExternalPlaylist, resolvedApi]);

  // Active playlist items (saved or external preview)
  const playlistItems = useMemo<PlaylistItem[]>(() => {
    if (isSavedPlaylist && savedPlaylist?.items) return savedPlaylist.items;
    if (isExternalPlaylist) return extItems;
    return [];
  }, [isSavedPlaylist, savedPlaylist, isExternalPlaylist, extItems]);

  // Active videoId inside playlist
  const requestedVideoParam = searchParams.get('v');
  const savedLastWatchedId = savedPlaylist?.lastWatchedVideoId;
  const activePlaylistVideoId = useMemo(() => {
    if (playlistItems.length === 0) return null;
    if (requestedVideoParam && playlistItems.some((item) => item.videoId === requestedVideoParam)) {
      return requestedVideoParam;
    }
    if (
      savedLastWatchedId &&
      playlistItems.some((item) => item.videoId === savedLastWatchedId)
    ) {
      return savedLastWatchedId;
    }
    return playlistItems[0]?.videoId ?? null;
  }, [playlistItems, requestedVideoParam, savedLastWatchedId]);

  const activePlaylistIndex = useMemo(() => {
    if (!activePlaylistVideoId) return -1;
    return playlistItems.findIndex((item) => item.videoId === activePlaylistVideoId);
  }, [playlistItems, activePlaylistVideoId]);

  const activePlaylistItem = activePlaylistIndex >= 0 ? playlistItems[activePlaylistIndex] : null;

  // Record real study minutes strictly while video is actively PLAYING (YT.PlayerState.PLAYING === 1)
  const isPlayableRoute = Boolean(
    id &&
      ((isSavedVideo && savedVideo) ||
        (isSavedPlaylist && savedPlaylist) ||
        isExternalVideo ||
        isExternalPlaylist)
  );
  const localPlayAccumMsRef = useRef<number>(0);
  const localPlaySinceMsRef = useRef<number | null>(null);
  const localIsPlayingRef = useRef<boolean>(false);
  const lastVerifiedPlayPosRef = useRef<number | null>(null);

  const harvestLocalPlayMinutes = useCallback((isUnmount = false) => {
    const now = Date.now();
    if (localPlaySinceMsRef.current !== null && localIsPlayingRef.current) {
      const dt = Math.max(0, Math.min(45_000, now - localPlaySinceMsRef.current));
      localPlayAccumMsRef.current += dt;
      localPlaySinceMsRef.current =
        document.visibilityState === 'visible' && !isUnmount ? now : null;
    } else {
      localPlaySinceMsRef.current = null;
    }
    if (localPlayAccumMsRef.current >= 60_000) {
      const wholeMinutes = Math.floor(localPlayAccumMsRef.current / 60_000);
      localPlayAccumMsRef.current -= wholeMinutes * 60_000;
      recordStudyMinutes(wholeMinutes);
    } else if (isUnmount && localPlayAccumMsRef.current >= 30_000) {
      localPlayAccumMsRef.current = 0;
      recordStudyMinutes(1);
    }
  }, [recordStudyMinutes]);

  useEffect(() => {
    if (!isPlayableRoute) return;
    localPlayAccumMsRef.current = 0;
    localPlaySinceMsRef.current = null;
    localIsPlayingRef.current = false;
    lastVerifiedPlayPosRef.current = null;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (localIsPlayingRef.current) {
          localPlaySinceMsRef.current = Date.now();
        }
      } else {
        harvestLocalPlayMinutes(false);
        localPlaySinceMsRef.current = null;
      }
    };

    const intervalId = window.setInterval(() => {
      if (localIsPlayingRef.current && document.visibilityState === 'visible') {
        harvestLocalPlayMinutes(false);
      }
    }, 15_000);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      harvestLocalPlayMinutes(true);
      localIsPlayingRef.current = false;
      localPlaySinceMsRef.current = null;
    };
  }, [isPlayableRoute, id, harvestLocalPlayMinutes]);

  // Record access timestamp & lastPlayed strictly ONCE per (type, id, activePlaylistVideoId) change
  const lastRecordedAccessKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!id) return;
    const accessKey =
      isSavedVideo && savedVideo
        ? `video:${savedVideo.id}`
        : isSavedPlaylist && savedPlaylist
          ? `playlist:${savedPlaylist.id}:${activePlaylistVideoId ?? ''}`
          : '';
    if (!accessKey || lastRecordedAccessKeyRef.current === accessKey) return;
    lastRecordedAccessKeyRef.current = accessKey;

    if (isSavedVideo && savedVideo) {
      markVideoAccessed(savedVideo.id);
      markLastPlayed({
        type: 'video',
        id: savedVideo.id,
        videoId: savedVideo.videoId,
        title: savedVideo.title,
        thumbnailUrl: getVideoThumbnailUrl(savedVideo.videoId),
        positionSeconds: data.playbackPositions?.[savedVideo.videoId] ?? 0,
        durationSeconds: savedVideo.durationSeconds,
      });
    } else if (isSavedPlaylist && savedPlaylist) {
      markPlaylistAccessed(savedPlaylist.id, activePlaylistVideoId ?? undefined);
      const activeItem = savedPlaylist.items?.find((it) => it.videoId === activePlaylistVideoId);
      const vidId = activeItem?.videoId || activePlaylistVideoId || '';
      markLastPlayed({
        type: 'playlist',
        id: savedPlaylist.id,
        videoId: vidId,
        title: activeItem?.title || savedPlaylist.title,
        thumbnailUrl:
          activeItem?.thumbnailUrl ||
          savedPlaylist.thumbnailUrl ||
          (vidId ? getVideoThumbnailUrl(vidId) : undefined),
        positionSeconds: vidId ? data.playbackPositions?.[vidId] ?? 0 : 0,
        durationSeconds: activeItem?.durationSeconds,
      });
    }
  }, [
    id,
    isSavedVideo,
    savedVideo,
    isSavedPlaylist,
    savedPlaylist,
    activePlaylistVideoId,
    data.playbackPositions,
    markVideoAccessed,
    markPlaylistAccessed,
    markLastPlayed,
  ]);

  // Category siblings (used when watching a single saved video)
  const siblingVideos = useMemo(() => {
    if (!category) return [];
    return data.videos.filter((v) => v.categoryId === category.id);
  }, [data.videos, category]);

  const siblingPlaylists = useMemo(() => {
    if (!category) return [];
    return data.playlists.filter((p) => p.categoryId === category.id);
  }, [data.playlists, category]);

  // Filtered queue items for playlist search
  const filteredQueueItems = useMemo(() => {
    const q = queueFilter.trim().toLowerCase();
    if (!q) return playlistItems;
    return playlistItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.channelTitle.toLowerCase().includes(q)
    );
  }, [playlistItems, queueFilter]);

  const handleSelectPlaylistVideo = (videoId: string) => {
    setSearchParams({ v: videoId }, { replace: true });
    if (isSavedPlaylist && savedPlaylist) {
      markPlaylistAccessed(savedPlaylist.id, videoId);
    }
  };

  // Compute active study-note key safely above early returns
  const isPlaylistModeComputed = isSavedPlaylist || isExternalPlaylist;
  const activeNoteKey = isSavedVideo && savedVideo
    ? savedVideo.videoId
    : isExternalVideo && id
      ? id
      : isPlaylistModeComputed
        ? activePlaylistItem
          ? activePlaylistItem.videoId
          : id
            ? `playlist:${savedPlaylist?.playlistId ?? id}`
            : ''
        : '';

  const savedNote = activeNoteKey ? data.videoNotes[activeNoteKey] : undefined;
  const [noteDraft, setNoteDraft] = useState(savedNote?.content ?? '');
  const [noteSaveState, setNoteSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  // Sync draft when switching videos/resources
  useEffect(() => {
    setNoteDraft(savedNote?.content ?? '');
    setNoteSaveState('idle');
  }, [activeNoteKey, savedNote?.content]);

  // Debounced autosave for per-video study notes
  useEffect(() => {
    if (!activeNoteKey) return;
    const storedContent = savedNote?.content ?? '';
    if (noteDraft === storedContent) return;

    setNoteSaveState('saving');
    const timer = window.setTimeout(() => {
      saveVideoNote(activeNoteKey, noteDraft);
      setNoteSaveState('saved');
    }, 600);
    return () => window.clearTimeout(timer);
  }, [activeNoteKey, noteDraft, savedNote?.content, saveVideoNote]);

  // Zen Mode hotkeys: Z toggles Zen Focus Mode, Esc exits Zen Mode
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && zenMode && !tourOpen && !commandPaletteOpen && !shortcutsOpen) {
        event.preventDefault();
        setZenMode(false);
        return;
      }

      if (
        event.key.toLowerCase() === 'z' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !tourOpen &&
        !commandPaletteOpen &&
        !shortcutsOpen
      ) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        setZenMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zenMode, tourOpen, commandPaletteOpen, shortcutsOpen]);

  const handleInsertNoteMarker = () => {
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const prefix = noteDraft.length === 0 || noteDraft.endsWith('\n') ? '' : '\n';
    const insertion = `${prefix}[${stamp}] `;
    setNoteDraft((prev) => `${prev}${insertion}`);
    requestAnimationFrame(() => {
      const el = noteTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  };

  const handleCopyNotes = async () => {
    if (!noteDraft.trim()) return;
    try {
      await navigator.clipboard.writeText(noteDraft);
      toast.success('Study notes copied to clipboard');
    } catch {
      toast.error('Unable to copy to clipboard');
    }
  };

  const handleSyncPlaylist = async () => {
    if (!savedPlaylist) return;
    setSyncing(true);
    try {
      await syncPlaylistById(savedPlaylist.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to sync playlist');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveExternal = () => {
    const targetCat = saveCategoryId || sortedCategories[0]?.id;
    if (!targetCat || !id) return;

    if (isExternalVideo) {
      const res = addVideo({
        videoId: id,
        title: extTitle || `Video (${id})`,
        channelTitle: extChannel || undefined,
        channelId: extChannelId || undefined,
        durationSeconds: extDurationSec || undefined,
        durationFormatted: extDuration || undefined,
        viewCount: extViewCount,
        publishedAt: extPublishedAt,
        categoryId: targetCat,
        description: locationState?.description ?? '',
      });
      if (res.video) {
        setSavedNowId(res.video.id);
        toast.success(`Saved to ${getCategoryById(targetCat)?.name ?? 'category'}`);
      } else if (res.duplicate) {
        toast.info('Already saved in your library');
      }
    } else if (isExternalPlaylist) {
      const res = addPlaylist({
        playlistId: id,
        title: extTitle || `Playlist (${id})`,
        channelTitle: extChannel || undefined,
        thumbnailUrl: extThumb || undefined,
        videoCount: extItems.length || undefined,
        items: extItems.length > 0 ? extItems : undefined,
        lastSyncedAt: extItems.length > 0 ? new Date().toISOString() : undefined,
        categoryId: targetCat,
        description: locationState?.description ?? '',
      });
      if (res.playlist) {
        setSavedNowId(res.playlist.id);
        toast.success(`Saved playlist to ${getCategoryById(targetCat)?.name ?? 'category'}`);
      } else if (res.duplicate) {
        toast.info('Already saved in your library');
      }
    }
  };

  const isPlaylistMode = isSavedPlaylist || isExternalPlaylist;

  let embedType: 'video' | 'playlist' = 'video';
  let embedId = id ?? '';
  let playerTitle = '';
  let playerChannel = '';
  let playerChannelId = '';
  let playerDuration = '';
  let playerDurationSeconds: number | undefined;
  let playerViewCount: number | undefined;
  let playerPublishedAt: string | undefined;
  let openOnYouTubeUrl = '';

  if (isSavedVideo && savedVideo) {
    embedType = 'video';
    embedId = savedVideo.videoId;
    playerTitle = savedVideo.title;
    playerChannel = savedVideo.channelTitle ?? '';
    playerChannelId = savedVideo.channelId ?? '';
    playerDuration = savedVideo.durationFormatted ?? '';
    playerDurationSeconds = savedVideo.durationSeconds;
    playerViewCount = savedVideo.viewCount;
    playerPublishedAt = savedVideo.publishedAt;
    openOnYouTubeUrl = getYouTubeVideoUrl(savedVideo.videoId);
  } else if (isExternalVideo && id) {
    embedType = 'video';
    embedId = id;
    playerTitle = extTitle || `YouTube Video (${id})`;
    playerChannel = extChannel;
    playerChannelId = extChannelId;
    playerDuration = extDuration;
    playerDurationSeconds = extDurationSec || undefined;
    playerViewCount = extViewCount;
    playerPublishedAt = extPublishedAt;
    openOnYouTubeUrl = getYouTubeVideoUrl(id);
  } else if (isPlaylistMode && id) {
    const playlistExternalId = savedPlaylist?.playlistId ?? id;
    if (activePlaylistItem) {
      embedType = 'video';
      embedId = activePlaylistItem.videoId;
      playerTitle = activePlaylistItem.title;
      playerChannel = activePlaylistItem.channelTitle || savedPlaylist?.channelTitle || extChannel;
      playerChannelId = extChannelId;
      playerDuration = activePlaylistItem.durationFormatted;
      playerDurationSeconds = activePlaylistItem.durationSeconds;
      openOnYouTubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(
        activePlaylistItem.videoId
      )}&list=${encodeURIComponent(playlistExternalId)}`;
    } else {
      embedType = 'playlist';
      embedId = playlistExternalId;
      playerTitle = savedPlaylist?.title || extTitle || `YouTube Playlist (${playlistExternalId})`;
      playerChannel = savedPlaylist?.channelTitle || extChannel;
      playerChannelId = extChannelId;
      openOnYouTubeUrl = getYouTubePlaylistUrl(playlistExternalId);
    }
  }

  // Compute exact-second resume offset (5s before stopped) ONCE per opened video session
  const sessionMediaKey = `${embedType}:${embedId}`;
  const rawSavedSeconds =
    embedType === 'video' && embedId ? (data.playbackPositions?.[embedId] ?? 0) : 0;
  const computedStartSeconds =
    rawSavedSeconds > 5 ? Math.max(0, Math.floor(rawSavedSeconds) - 5) : 0;

  const [frozenResume, setFrozenResume] = useState<{ key: string; startSeconds: number }>({
    key: '',
    startSeconds: 0,
  });

  useEffect(() => {
    if (!embedId) return;
    if (frozenResume.key !== sessionMediaKey) {
      setFrozenResume({
        key: sessionMediaKey,
        startSeconds: computedStartSeconds,
      });
    }
  }, [embedId, sessionMediaKey, frozenResume.key, computedStartSeconds]);

  const activeStartSeconds =
    frozenResume.key === sessionMediaKey ? frozenResume.startSeconds : computedStartSeconds;

  const ambientThumb =
    embedType === 'video'
      ? getVideoThumbnailUrl(embedId, 'hqdefault')
      : savedPlaylist?.thumbnailUrl || extThumb || '';

  const handlePlayerProgress = useCallback(
    (positionSeconds: number, durationSeconds?: number) => {
      if (!embedId || embedType !== 'video') return;
      savePlaybackProgress({
        type: isSavedPlaylist ? 'playlist' : isSavedVideo ? 'video' : undefined,
        id: isSavedPlaylist ? savedPlaylist?.id : isSavedVideo ? savedVideo?.id : undefined,
        videoId: embedId,
        title: playerTitle,
        thumbnailUrl: ambientThumb,
        positionSeconds,
        durationSeconds: durationSeconds ?? playerDurationSeconds,
      });
    },
    [
      embedId,
      embedType,
      savePlaybackProgress,
      isSavedPlaylist,
      isSavedVideo,
      savedPlaylist?.id,
      savedVideo?.id,
      playerTitle,
      ambientThumb,
      playerDurationSeconds,
    ]
  );

  const handlePlayerEnded = useCallback(() => {
    if (!embedId || embedType !== 'video') return;
    savePlaybackProgress({
      type: isSavedPlaylist ? 'playlist' : isSavedVideo ? 'video' : undefined,
      id: isSavedPlaylist ? savedPlaylist?.id : isSavedVideo ? savedVideo?.id : undefined,
      videoId: embedId,
      title: playerTitle,
      thumbnailUrl: ambientThumb,
      positionSeconds: 0,
      durationSeconds: playerDurationSeconds,
      ended: true,
    });
  }, [
    embedId,
    embedType,
    savePlaybackProgress,
    isSavedPlaylist,
    isSavedVideo,
    savedPlaylist?.id,
    savedVideo?.id,
    playerTitle,
    ambientThumb,
    playerDurationSeconds,
  ]);

  // ── Phase 13: Instant Real-Time Study Monitor Telemetry ───────────────────
  // Strictly gated to allowlisted owners with monitoring enabled (never runs in Guest Mode
  // and never touches LearningContext or triggers Google Drive sync).
  const isTelemetryEnabled = Boolean(
    authMode === 'authenticated' &&
      isMonitorAllowed &&
      monitorProfile?.monitoringEnabled &&
      isPlayableRoute &&
      embedType === 'video' &&
      embedId
  );

  const telemetryMetaRef = useRef({
    videoId: embedId,
    title: playerTitle,
    channelName: playerChannel,
    subjectName: category?.name ?? 'General',
    playlistTitle: isSavedPlaylist ? savedPlaylist?.title ?? null : null,
    thumbnailUrl: ambientThumb || (embedId ? getVideoThumbnailUrl(embedId, 'hqdefault') : ''),
    durationSeconds: playerDurationSeconds,
    fallbackStartSeconds: activeStartSeconds,
    activityLog: data.activityLog,
  });
  telemetryMetaRef.current = {
    videoId: embedId,
    title: playerTitle || `YouTube Video (${embedId})`,
    channelName: playerChannel,
    subjectName: category?.name ?? 'General',
    playlistTitle: isSavedPlaylist ? savedPlaylist?.title ?? null : null,
    thumbnailUrl: ambientThumb || (embedId ? getVideoThumbnailUrl(embedId, 'hqdefault') : ''),
    durationSeconds: playerDurationSeconds,
    fallbackStartSeconds: activeStartSeconds,
    activityLog: data.activityLog,
  };

  const playerSnapshotGetterRef = useRef<(() => YouTubeLiveSnapshot | null) | null>(null);
  const sessionStartedAtRef = useRef<string>(new Date().toISOString());
  const telemetryPlayingRef = useRef<boolean>(false);
  const telemetryAccumMsRef = useRef<number>(0);
  const telemetryActiveSinceRef = useRef<number | null>(null);
  const telemetrySeqRef = useRef<number>(0);
  const activeHeartbeatAbortRef = useRef<AbortController | null>(null);
  const getValidTokenRef = useRef(getValidToken);
  getValidTokenRef.current = getValidToken;

  const harvestElapsedSeconds = useCallback((isClosing = false): number => {
    const now = Date.now();
    if (telemetryActiveSinceRef.current !== null && telemetryPlayingRef.current) {
      const dtMs = Math.max(0, Math.min(45_000, now - telemetryActiveSinceRef.current));
      // Verify playhead actually moved when player API snapshot is available (stalled buffers add 0s!)
      const liveSnap = playerSnapshotGetterRef.current?.() ?? null;
      let isAdvancing = true;
      if (liveSnap && Number.isFinite(liveSnap.positionSeconds)) {
        if (lastVerifiedPlayPosRef.current !== null) {
          if (dtMs >= 2_500 && liveSnap.positionSeconds <= lastVerifiedPlayPosRef.current + 0.05) {
            isAdvancing = false;
          }
        }
        lastVerifiedPlayPosRef.current = liveSnap.positionSeconds;
      }
      if (isAdvancing) {
        telemetryAccumMsRef.current += dtMs;
      }
      telemetryActiveSinceRef.current =
        document.visibilityState === 'visible' && !isClosing && telemetryPlayingRef.current
          ? now
          : null;
    } else {
      telemetryActiveSinceRef.current = null;
    }
    const wholeSec = Math.min(45, Math.floor(telemetryAccumMsRef.current / 1000));
    if (wholeSec > 0) {
      telemetryAccumMsRef.current = Math.max(0, telemetryAccumMsRef.current - wholeSec * 1000);
    }
    return wholeSec;
  }, []);

  const flushMonitorHeartbeat = useCallback(
    (opts: {
      liveStatus: 'watching' | 'paused' | 'idle' | 'offline';
      secondsDelta?: number;
      completed?: boolean;
      explicitCompleted?: boolean;
      keepalive?: boolean;
      ifVideoIdMatches?: boolean;
      flushOnly?: boolean;
      isPlayingOverride?: boolean;
      snapshot?: YouTubeLiveSnapshot;
      overrideVideo?: {
        videoId: string;
        title: string;
        durationSeconds?: number;
      };
    }) => {
      if (!isTelemetryEnabled) return;
      const meta = telemetryMetaRef.current;
      const vid = opts.overrideVideo?.videoId || meta.videoId;
      const title = opts.overrideVideo?.title || meta.title;
      if (!vid || !title) return;

      const isOverride = Boolean(opts.overrideVideo && opts.overrideVideo.videoId !== meta.videoId);
      const liveSnap = isOverride
        ? null
        : opts.snapshot ?? playerSnapshotGetterRef.current?.() ?? null;
      const posSec = liveSnap?.positionSeconds ?? (isOverride ? 0 : meta.fallbackStartSeconds);
      const durSec =
        opts.overrideVideo?.durationSeconds ??
        liveSnap?.durationSeconds ??
        meta.durationSeconds ??
        null;
      const playbackRate = liveSnap?.playbackRate ?? 1;
      const isPlaying =
        opts.isPlayingOverride !== undefined
          ? opts.isPlayingOverride
          : opts.liveStatus === 'watching';
      const thumbFallback = `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg`;

      // Cancel stale in-flight non-keepalive heartbeat so rapid lecture switches always land latest!
      const mySeq = ++telemetrySeqRef.current;
      let signal: AbortSignal | undefined;
      if (!opts.keepalive && !opts.flushOnly) {
        activeHeartbeatAbortRef.current?.abort();
        const controller = new AbortController();
        activeHeartbeatAbortRef.current = controller;
        signal = controller.signal;
      }

      void getValidTokenRef.current().then((token) => {
        if (!token) return;
        if (!opts.keepalive && !opts.flushOnly && mySeq !== telemetrySeqRef.current) return;
        const streakStats = calculateStreakStats(meta.activityLog);
        void sendMonitorHeartbeat(
          token,
          {
            liveStatus: opts.liveStatus,
            ...(opts.flushOnly ? { flushOnly: true } : {}),
            isPlaying,
            mediaState: isPlaying ? 'playing' : 'paused',
            hasVideoElement: true,
            currentlyWatching:
              opts.liveStatus === 'watching' || opts.liveStatus === 'paused'
                ? {
                    videoId: vid,
                    title,
                    channelName: meta.channelName || null,
                    subjectName: meta.subjectName || 'General',
                    playlistTitle: meta.playlistTitle,
                    thumbnailUrl: meta.thumbnailUrl || thumbFallback,
                    positionSeconds: posSec,
                    durationSeconds: durSec,
                    isPlaying,
                    playbackRate,
                    sessionStartedAt: sessionStartedAtRef.current,
                    startedAt: sessionStartedAtRef.current,
                  }
                : null,
            videoId: vid,
            title,
            channelName: meta.channelName || null,
            subjectName: meta.subjectName || 'General',
            playlistTitle: meta.playlistTitle,
            thumbnailUrl: meta.thumbnailUrl || thumbFallback,
            studyDate: getLocalDateKey(),
            secondsDelta: isPlaying ? Math.max(0, Math.min(45, Math.round(opts.secondsDelta ?? 0))) : 0,
            durationSeconds: durSec ?? undefined,
            ...(opts.ifVideoIdMatches ? { ifVideoIdMatches: true } : {}),
            ...(opts.completed !== undefined ? { completed: opts.completed } : {}),
            ...(opts.explicitCompleted ? { explicitCompleted: true } : {}),
            currentStreak: streakStats.currentStreak,
            longestStreak: streakStats.longestStreak,
            clientId: 'hub',
            windowFocused: document.visibilityState === 'visible' && document.hasFocus(),
            seq: Date.now(),
          },
          { keepalive: opts.keepalive, signal }
        ).catch(() => {});
      });
    },
    [isTelemetryEnabled]
  );

  const handlePlaybackStateChange = useCallback(
    (
      state: 'playing' | 'paused' | 'ended' | 'buffering' | 'unstarted' | 'cued',
      snapshot?: YouTubeLiveSnapshot
    ) => {
      const now = Date.now();
      if (state === 'playing') {
        localIsPlayingRef.current = true;
        if (document.visibilityState === 'visible') {
          localPlaySinceMsRef.current = now;
        }
        if (snapshot && Number.isFinite(snapshot.positionSeconds)) {
          lastVerifiedPlayPosRef.current = snapshot.positionSeconds;
        }
        if (!isTelemetryEnabled) return;
        telemetryPlayingRef.current = true;
        if (document.visibilityState === 'visible') {
          telemetryActiveSinceRef.current = now;
        }
        flushMonitorHeartbeat({
          liveStatus: 'watching',
          secondsDelta: 0,
          snapshot,
        });
      } else {
        // Harvest verified pre-pause playing time strictly BEFORE pausing!
        harvestLocalPlayMinutes(false);
        localIsPlayingRef.current = false;
        localPlaySinceMsRef.current = null;
        if (!isTelemetryEnabled) return;
        const deltaSec = telemetryPlayingRef.current ? harvestElapsedSeconds(false) : 0;
        telemetryPlayingRef.current = false;
        telemetryActiveSinceRef.current = null;
        if (deltaSec > 0) {
          flushMonitorHeartbeat({
            liveStatus: 'watching',
            flushOnly: true,
            isPlayingOverride: true,
            secondsDelta: deltaSec,
            snapshot,
            keepalive: true,
          });
        }
        flushMonitorHeartbeat({
          liveStatus: state === 'ended' ? 'idle' : 'paused',
          isPlayingOverride: false,
          secondsDelta: 0,
          snapshot,
        });
      }
    },
    [isTelemetryEnabled, flushMonitorHeartbeat, harvestElapsedSeconds, harvestLocalPlayMinutes]
  );

  const handlePlayerSeek = useCallback(
    (snapshot: YouTubeLiveSnapshot) => {
      if (!isTelemetryEnabled) return;
      const deltaSec = telemetryPlayingRef.current ? harvestElapsedSeconds(false) : 0;
      lastVerifiedPlayPosRef.current = snapshot.positionSeconds;
      if (deltaSec > 0 && !snapshot.isPlaying) {
        flushMonitorHeartbeat({
          liveStatus: 'watching',
          flushOnly: true,
          isPlayingOverride: true,
          secondsDelta: deltaSec,
          snapshot,
          keepalive: true,
        });
      }
      flushMonitorHeartbeat({
        liveStatus: snapshot.isPlaying ? 'watching' : 'paused',
        secondsDelta: snapshot.isPlaying ? deltaSec : 0,
        snapshot,
      });
    },
    [isTelemetryEnabled, flushMonitorHeartbeat, harvestElapsedSeconds]
  );

  useEffect(() => {
    if (!isTelemetryEnabled || !embedId) return;
    const activeVideoId = embedId;
    const activeVideoTitle = telemetryMetaRef.current.title || `YouTube Video (${embedId})`;
    const activeDuration = telemetryMetaRef.current.durationSeconds;

    sessionStartedAtRef.current = new Date().toISOString();
    telemetryAccumMsRef.current = 0;
    // Strict play-only rule: start PAUSED until YT.PlayerState.PLAYING === 1 actually fires!
    telemetryPlayingRef.current = false;
    telemetryActiveSinceRef.current = null;
    lastVerifiedPlayPosRef.current = null;

    // Immediate opening heartbeat reports PAUSED with 0s added until user presses Play!
    flushMonitorHeartbeat({ liveStatus: 'paused', secondsDelta: 0, isPlayingOverride: false });

    // Sync exact accumulated seconds & live player position every 15 seconds while playing
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (telemetryPlayingRef.current) {
        const deltaSec = harvestElapsedSeconds(false);
        flushMonitorHeartbeat({
          liveStatus: 'watching',
          secondsDelta: deltaSec,
        });
      } else {
        // Keep paused live card alive past the 90s auto-stale window with 0 study seconds!
        flushMonitorHeartbeat({
          liveStatus: 'paused',
          isPlayingOverride: false,
          secondsDelta: 0,
        });
      }
    }, 15_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (telemetryPlayingRef.current) {
          telemetryActiveSinceRef.current = Date.now();
          flushMonitorHeartbeat({ liveStatus: 'watching', secondsDelta: 0 });
        }
      } else {
        const deltaSec = telemetryPlayingRef.current ? harvestElapsedSeconds(false) : 0;
        if (deltaSec > 0) {
          flushMonitorHeartbeat({
            liveStatus: 'watching',
            flushOnly: true,
            isPlayingOverride: true,
            secondsDelta: deltaSec,
            keepalive: true,
          });
        }
        flushMonitorHeartbeat({
          liveStatus: telemetryPlayingRef.current ? 'watching' : 'paused',
          secondsDelta: 0,
          isPlayingOverride: telemetryPlayingRef.current,
          keepalive: true,
        });
      }
    };

    const handlePageHide = () => {
      const deltaSec = telemetryPlayingRef.current ? harvestElapsedSeconds(true) : 0;
      if (deltaSec > 0) {
        flushMonitorHeartbeat({
          liveStatus: 'watching',
          flushOnly: true,
          isPlayingOverride: true,
          secondsDelta: deltaSec,
          keepalive: true,
          overrideVideo: {
            videoId: activeVideoId,
            title: activeVideoTitle,
            durationSeconds: activeDuration,
          },
        });
      }
      flushMonitorHeartbeat({
        liveStatus: 'offline',
        secondsDelta: 0,
        isPlayingOverride: false,
        keepalive: true,
        ifVideoIdMatches: true,
        overrideVideo: {
          videoId: activeVideoId,
          title: activeVideoTitle,
          durationSeconds: activeDuration,
        },
      });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      const deltaSec = telemetryPlayingRef.current ? harvestElapsedSeconds(true) : 0;
      if (deltaSec > 0) {
        flushMonitorHeartbeat({
          liveStatus: 'watching',
          flushOnly: true,
          isPlayingOverride: true,
          secondsDelta: deltaSec,
          keepalive: true,
          overrideVideo: {
            videoId: activeVideoId,
            title: activeVideoTitle,
            durationSeconds: activeDuration,
          },
        });
      }
      flushMonitorHeartbeat({
        liveStatus: 'offline',
        secondsDelta: 0,
        isPlayingOverride: false,
        keepalive: true,
        ifVideoIdMatches: true,
        overrideVideo: {
          videoId: activeVideoId,
          title: activeVideoTitle,
          durationSeconds: activeDuration,
        },
      });
    };
  }, [isTelemetryEnabled, embedId, flushMonitorHeartbeat, harvestElapsedSeconds]);

  // Validate route
  if (
    (!isSavedVideo && !isSavedPlaylist && !isExternalVideo && !isExternalPlaylist) ||
    (isSavedVideo && !savedVideo) ||
    (isSavedPlaylist && !savedPlaylist) ||
    !id
  ) {
    return (
      <div className="py-10">
        <EmptyState
          icon={PlaySquare}
          title="Resource not found"
          description="This video or playlist may have been removed from your Learning Hub."
          action={
            <Link to="/" className="btn-primary rounded-lg px-4 py-2 text-sm font-semibold">
              {t.player.backToHome}
            </Link>
          }
        />
      </div>
    );
  }

  const matchedSavedChannel =
    (playerChannelId ? findSavedChannel(playerChannelId) : undefined) ||
    (playerChannel
      ? data.channels.find((c) => c.name.toLowerCase() === playerChannel.toLowerCase())
      : undefined);

  const inAppChannelLink = matchedSavedChannel
    ? `/channel/${matchedSavedChannel.id}`
    : playerChannelId
      ? `/channel/external/${playerChannelId}`
      : null;

  const ambientEnabled = data.settings.playerPreferences.ambientMode ?? false;

  // Previous / Next handlers
  let hasPrev = false;
  let hasNext = false;
  let onPrev = () => {};
  let onNext = () => {};

  if (isPlaylistMode && playlistItems.length > 0 && activePlaylistIndex >= 0) {
    hasPrev = activePlaylistIndex > 0;
    hasNext = activePlaylistIndex < playlistItems.length - 1;
    onPrev = () => {
      if (hasPrev) handleSelectPlaylistVideo(playlistItems[activePlaylistIndex - 1].videoId);
    };
    onNext = () => {
      if (hasNext) handleSelectPlaylistVideo(playlistItems[activePlaylistIndex + 1].videoId);
    };
  } else if (isSavedVideo && siblingVideos.length > 1) {
    const idx = siblingVideos.findIndex((v) => v.id === savedVideo?.id);
    hasPrev = idx > 0;
    hasNext = idx >= 0 && idx < siblingVideos.length - 1;
    onPrev = () => {
      if (hasPrev) navigate(`/watch/video/${siblingVideos[idx - 1].id}`);
    };
    onNext = () => {
      if (hasNext) navigate(`/watch/video/${siblingVideos[idx + 1].id}`);
    };
  }

  // Playlist progress metrics
  const completedInPlaylist = playlistItems.filter((i) => i.completed).length;
  const playlistProgressPct =
    playlistItems.length > 0 ? Math.round((completedInPlaylist / playlistItems.length) * 100) : 0;

  const isCurrentCompleted = isSavedVideo
    ? Boolean(savedVideo?.completed)
    : isSavedPlaylist && activePlaylistItem
      ? activePlaylistItem.completed
      : false;

  const relatedVideos = isSavedVideo ? siblingVideos.filter((v) => v.id !== id) : [];
  const relatedPlaylists = isSavedVideo ? siblingPlaylists : [];
  const hasSavedNoteText = Boolean((savedNote?.content ?? '').trim());

  const studyNotesPanel = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
          <NotebookPen className="h-3.5 w-3.5 text-emerald-500" />
          <span>Synced privately to your workspace</span>
        </div>

        <span className="font-mono-stats text-[10px]" style={{ color: 'var(--text-muted)' }}>
          {noteSaveState === 'saving'
            ? 'Saving...'
            : noteSaveState === 'saved'
              ? 'Saved'
              : noteDraft.length > 0
                ? `${noteDraft.length} chars`
                : 'Ready'}
        </span>
      </div>

      <textarea
        ref={noteTextareaRef}
        id="video-study-notes"
        name="videoStudyNotes"
        rows={9}
        value={noteDraft}
        onChange={(e) => setNoteDraft(e.target.value)}
        placeholder="Write key takeaways, code snippets, formulas, or timestamps for this lecture..."
        className="input-field w-full resize-y rounded-lg p-3 text-xs leading-relaxed"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleInsertNoteMarker}
          className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer"
        >
          <Plus className="h-3 w-3" />
          Timestamp Note
        </button>

        {noteDraft.trim().length > 0 && (
          <button
            type="button"
            onClick={() => void handleCopyNotes()}
            className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer"
          >
            <Copy className="h-3 w-3" />
            Copy
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={
        zenMode
          ? 'fixed inset-0 z-50 overflow-y-auto px-4 py-4 sm:px-6 lg:px-10'
          : 'space-y-5 pb-10'
      }
      style={zenMode ? { backgroundColor: 'var(--bg-canvas)' } : undefined}
    >
      <div className={zenMode ? 'mx-auto max-w-[1520px] space-y-4 pb-8' : 'space-y-5'}>
        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            {!zenMode && (
              <>
                <Link
                  to={
                    locationState?.fromChannelPath ||
                    (category
                      ? `/category/${category.id}`
                      : isExternalVideo || isExternalPlaylist
                        ? '/search'
                        : '/')
                  }
                  className="inline-flex items-center gap-1.5 font-medium transition-colors hover:underline"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {locationState?.fromChannelName
                    ? `Back to ${locationState.fromChannelName}`
                    : category
                      ? `Back to ${category.name}`
                      : isExternalVideo || isExternalPlaylist
                        ? t.player.backToSearch
                        : t.player.backToHome}
                </Link>
                <span>/</span>
              </>
            )}
            <span className="truncate max-w-[220px] sm:max-w-md" style={{ color: 'var(--text-primary)' }}>
              {isPlaylistMode ? savedPlaylist?.title || extTitle || 'Playlist' : playerTitle || 'Player'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isExternalVideo || isExternalPlaylist) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {savedNowId || alreadySavedVideo || alreadySavedPlaylist ? (
                  <Link
                    to={`/watch/${isExternalVideo ? 'video' : 'playlist'}/${
                      savedNowId ?? alreadySavedVideo?.id ?? alreadySavedPlaylist?.id
                    }`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-500"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Saved in Library
                  </Link>
                ) : (
                  <>
                    <CategorySelectWithCreate
                      value={saveCategoryId || sortedCategories[0]?.id || ''}
                      onChange={setSaveCategoryId}
                      variant="compact"
                      selectAriaLabel="Category to save into"
                    />
                    <button
                      type="button"
                      disabled={!(saveCategoryId || sortedCategories[0]?.id)}
                      onClick={handleSaveExternal}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      Save to Category
                    </button>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                updateSettings({
                  playerPreferences: {
                    ...data.settings.playerPreferences,
                    ambientMode: !ambientEnabled,
                  },
                })
              }
              title="Toggle Cinema Ambient Mode glow behind player"
              aria-pressed={ambientEnabled}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                ambientEnabled
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-500'
                  : 'btn-secondary'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.player.ambient}</span>
            </button>

            <button
              type="button"
              onClick={() => setZenMode((prev) => !prev)}
              title={zenMode ? 'Exit Focus Mode (Esc or Z)' : 'Enter Focus Mode (Z)'}
              aria-pressed={zenMode}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                zenMode
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'btn-secondary'
              }`}
            >
              {zenMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span>{zenMode ? t.player.exitZen : t.player.zenFocus}</span>
            </button>

            <a
              href={openOnYouTubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              {t.common.openOnYouTube}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Two-column Split Layout (Desktop ~68-70% Left / ~30-32% Right) */}
        <div className="grid gap-6 items-start lg:grid-cols-[minmax(0,2.15fr)_minmax(320px,1fr)]">
        {/* Left: Player + Metadata & Controls */}
        <div className="space-y-4 min-w-0">
          <YouTubePlayer
            type={embedType}
            externalId={embedId}
            title={playerTitle}
            autoplay={data.settings.playerPreferences.autoplay}
            startSeconds={activeStartSeconds}
            externalOpenUrl={openOnYouTubeUrl}
            ambientMode={ambientEnabled}
            ambientThumbnailUrl={ambientThumb}
            onProgress={handlePlayerProgress}
            onEnded={handlePlayerEnded}
            onPlaybackStateChange={handlePlaybackStateChange}
            onSeek={handlePlayerSeek}
            snapshotGetterRef={playerSnapshotGetterRef}
          />

          {/* Action Bar Card */}
          <div className="surface-card rounded-xl p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {category && (
                    <Link
                      to={`/category/${category.id}`}
                      className="rounded-md border px-2 py-0.5 text-[11px] font-medium hover:opacity-80"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {category.name}
                    </Link>
                  )}
                  {isPlaylistMode && activePlaylistIndex >= 0 && (
                    <span className="font-mono-stats inline-flex items-center gap-1 rounded-md bg-rose-500/12 px-2 py-0.5 text-[11px] font-medium text-rose-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                      Video {activePlaylistIndex + 1} of {playlistItems.length}
                    </span>
                  )}
                  {playerDuration && (
                    <span
                      className="font-mono-stats rounded-md border px-2 py-0.5 text-[11px]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {playerDuration}
                    </span>
                  )}
                  {activeStartSeconds > 0 && (
                    <span
                      data-testid="resumed-from-badge"
                      className="font-mono-stats inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-500"
                    >
                      <Clock className="h-3 w-3" />
                      {tf(t.player.resumedBadge, { time: formatTimestamp(activeStartSeconds) })}
                    </span>
                  )}
                </div>

                <h1
                  className="text-lg sm:text-xl font-bold tracking-tight leading-snug"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {playerTitle}
                </h1>

                {playerChannel && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {inAppChannelLink ? (
                      <Link
                        to={inAppChannelLink}
                        state={{ title: playerChannel, fromPath: location.pathname + location.search, fromLabel: 'Back to Player' }}
                        className="inline-flex items-center gap-1.5 font-semibold transition-colors hover:text-rose-500"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {matchedSavedChannel?.avatarUrl ? (
                          <img
                            src={matchedSavedChannel.avatarUrl}
                            alt={playerChannel}
                            className="h-5 w-5 rounded-full object-cover"
                          />
                        ) : (
                          <Tv className="h-3.5 w-3.5 text-rose-500" />
                        )}
                        {playerChannel}
                      </Link>
                    ) : (
                      <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                        {playerChannel}
                      </span>
                    )}

                    {playerViewCount !== undefined && (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>•</span>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {formatViewCount(playerViewCount)}
                        </span>
                      </>
                    )}
                    {playerPublishedAt && (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>•</span>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {formatPublishedRelative(playerPublishedAt)}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {(isSavedVideo || (isSavedPlaylist && activePlaylistItem)) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isSavedVideo && savedVideo) {
                        const nextCompleted = !savedVideo.completed;
                        toggleVideoCompleted(savedVideo.id);
                        flushMonitorHeartbeat({
                          liveStatus: telemetryPlayingRef.current ? 'watching' : 'idle',
                          completed: nextCompleted,
                          explicitCompleted: true,
                        });
                        toast.success(
                          savedVideo.completed ? 'Marked as incomplete' : 'Video marked as completed'
                        );
                      } else if (isSavedPlaylist && savedPlaylist && activePlaylistItem) {
                        const nextCompleted = !activePlaylistItem.completed;
                        const willCompleteCourse =
                          nextCompleted &&
                          completedInPlaylist + 1 === playlistItems.length &&
                          playlistItems.length > 0;
                        togglePlaylistItemCompleted(savedPlaylist.id, activePlaylistItem.videoId);
                        flushMonitorHeartbeat({
                          liveStatus: telemetryPlayingRef.current ? 'watching' : 'idle',
                          completed: nextCompleted,
                          explicitCompleted: true,
                        });
                        if (willCompleteCourse) {
                          toast.success('Course 100% completed! Every lesson mastered.');
                        } else {
                          toast.success(
                            activePlaylistItem.completed
                              ? 'Marked as incomplete'
                              : 'Lesson marked as completed'
                          );
                        }
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      isCurrentCompleted
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                        : 'btn-primary border-transparent'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isCurrentCompleted ? t.player.completed : t.player.markCompleted}
                  </button>
                )}

                {(isSavedVideo || isSavedPlaylist) && (
                  <button
                    type="button"
                    onClick={() =>
                      savedVideo
                        ? toggleVideoFavorite(savedVideo.id)
                        : togglePlaylistFavorite(savedPlaylist!.id)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      (savedVideo ?? savedPlaylist)?.isFavorite
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                        : 'btn-secondary'
                    }`}
                  >
                    <Heart
                      className={`h-3.5 w-3.5 ${
                        (savedVideo ?? savedPlaylist)?.isFavorite ? 'fill-current' : ''
                      }`}
                    />
                    {(savedVideo ?? savedPlaylist)?.isFavorite ? t.player.favorited : t.player.favorite}
                  </button>
                )}

                {isSavedVideo && savedVideo && (
                  <button
                    type="button"
                    onClick={() => toggleVideoWatchLater(savedVideo.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      savedVideo.isWatchLater
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-500'
                        : 'btn-secondary'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    {savedVideo.isWatchLater ? t.player.queued : t.player.watchLater}
                  </button>
                )}
              </div>
            </div>

            {(savedVideo?.description || savedPlaylist?.description) && (
              <p
                className="text-xs sm:text-sm leading-relaxed whitespace-pre-line pt-2 border-t"
                style={{ color: 'var(--text-secondary)', borderColor: 'var(--border-subtle)' }}
              >
                {savedVideo?.description || savedPlaylist?.description}
              </p>
            )}

            {/* Prev / Next Navigation Bar */}
            {(hasPrev || hasNext) && (
              <div
                className="flex items-center justify-between gap-3 pt-3 border-t"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={onPrev}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {t.player.prevVideo}
                </button>

                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={onNext}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  {t.player.nextVideo}
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Sticky Playlist Queue + Study Notes OR Video Study Notes + Category Up Next */}
        <aside className={zenMode ? 'lg:sticky lg:top-4 space-y-4' : 'lg:sticky lg:top-20 space-y-4'}>
          {isPlaylistMode ? (
            <div className="surface-card flex flex-col overflow-hidden rounded-xl lg:max-h-[calc(100vh-6.5rem)]">
              {/* Queue / Notes Segmented Tabs */}
              <div
                className="flex items-center gap-1 p-2 border-b shrink-0"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
                role="tablist"
                aria-label="Player workspace tabs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'queue'}
                  onClick={() => setRightTab('queue')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    rightTab === 'queue'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  style={rightTab === 'queue' ? undefined : { color: 'var(--text-secondary)' }}
                >
                  <ListVideo className="h-3.5 w-3.5" />
                  {t.player.queueTab}
                  {playlistItems.length > 0 && (
                    <span className="font-mono-stats text-[10px] opacity-75">
                      ({playlistItems.length})
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'notes'}
                  onClick={() => setRightTab('notes')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    rightTab === 'notes'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  style={rightTab === 'notes' ? undefined : { color: 'var(--text-secondary)' }}
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  {t.player.notesTab}
                  {hasSavedNoteText && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-label="Has saved note" />
                  )}
                </button>
              </div>

              {rightTab === 'notes' ? (
                <div className="p-4 overflow-y-auto">
                  <h2 className="mb-2 text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    Notes for: {playerTitle || 'Current Lesson'}
                  </h2>
                  {studyNotesPanel}
                </div>
              ) : (
                <>
                  {/* Queue Header */}
                  <div
                    className="p-4 space-y-3 shrink-0 border-b"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-500">
                          <ListVideo className="h-3.5 w-3.5" />
                          <span>Playlist Queue</span>
                        </div>
                        <h2
                          className="mt-1 line-clamp-2 text-sm font-semibold leading-snug"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {savedPlaylist?.title || extTitle || 'YouTube Playlist'}
                        </h2>
                      </div>

                      {isSavedPlaylist && resolvedApi.available && (
                        <button
                          type="button"
                          onClick={handleSyncPlaylist}
                          disabled={syncing}
                          title="Sync / Refresh playlist videos"
                          className="btn-secondary shrink-0 rounded-lg p-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-emerald-500' : ''}`}
                          />
                        </button>
                      )}
                    </div>

                    {playlistItems.length > 0 && (
                      <>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span style={{ color: 'var(--text-muted)' }}>Completion</span>
                            <span className="font-mono-stats font-medium" style={{ color: 'var(--text-primary)' }}>
                              {completedInPlaylist} / {playlistItems.length} completed — {playlistProgressPct}%
                            </span>
                          </div>
                          <div
                            className="h-1.5 w-full overflow-hidden rounded-full"
                            style={{ backgroundColor: 'var(--bg-canvas)' }}
                          >
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                              style={{ width: `${playlistProgressPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="relative">
                          <Search
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5"
                            style={{ color: 'var(--text-muted)' }}
                          />
                          <input
                            type="text"
                            value={queueFilter}
                            onChange={(e) => setQueueFilter(e.target.value)}
                            placeholder="Filter playlist videos..."
                            className="input-field w-full rounded-lg pl-8 pr-3 py-1.5 text-xs"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Queue List Body */}
                  <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {extLoading && (
                      <div className="flex items-center justify-center gap-2 py-10 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading playlist videos...
                      </div>
                    )}

                    {!extLoading && playlistItems.length === 0 && (
                      <div className="p-4 text-center space-y-3">
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {resolvedApi.available
                            ? 'This playlist has not been synced yet. Sync now to load every video, duration, and progress checkbox.'
                            : 'Add a free YouTube Data API v3 key in Settings to display the full interactive video queue here.'}
                        </p>
                        {isSavedPlaylist && resolvedApi.available ? (
                          <button
                            type="button"
                            onClick={handleSyncPlaylist}
                            disabled={syncing}
                            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                            {syncing ? 'Syncing...' : 'Sync Playlist Videos'}
                          </button>
                        ) : !resolvedApi.available ? (
                          <Link
                            to="/settings?tab=youtube-api"
                            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Configure API Key
                          </Link>
                        ) : null}
                      </div>
                    )}

                    {filteredQueueItems.map((item) => {
                      const isActive = item.videoId === activePlaylistVideoId;
                      return (
                        <div
                          key={item.id}
                          className={`group flex items-center gap-2.5 rounded-lg border p-2 transition-colors ${
                            isActive
                              ? 'border-rose-500/35 bg-rose-500/10'
                              : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          {/* Index or active indicator */}
                          <button
                            type="button"
                            onClick={() => handleSelectPlaylistVideo(item.videoId)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                          >
                            <span className="font-mono-stats w-5 shrink-0 text-center text-[11px]">
                              {isActive ? (
                                <Play className="mx-auto h-3 w-3 fill-rose-500 text-rose-500" />
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>
                                  {String(item.position + 1).padStart(2, '0')}
                                </span>
                              )}
                            </span>

                            {/* Thumb + duration */}
                            <div
                              className="relative h-12 w-21 shrink-0 overflow-hidden rounded-md border"
                              style={{
                                backgroundColor: 'var(--bg-canvas)',
                                borderColor: 'var(--border-subtle)',
                              }}
                            >
                              <img
                                src={item.thumbnailUrl || getVideoThumbnailUrl(item.videoId, 'mqdefault')}
                                alt={item.title}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                              {item.durationFormatted && (
                                <span className="font-mono-stats absolute right-1 bottom-1 rounded bg-black/85 px-1 py-0.2 text-[10px] text-white">
                                  {item.durationFormatted}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p
                                className={`line-clamp-2 text-xs font-medium leading-snug ${
                                  item.completed && !isActive ? 'opacity-65' : ''
                                }`}
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {item.title}
                              </p>
                              {item.channelTitle && (
                                <p className="mt-0.5 truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                  {item.channelTitle}
                                </p>
                              )}
                            </div>
                          </button>

                          {/* Completion Checkbox */}
                          {isSavedPlaylist && savedPlaylist && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextCompleted = !item.completed;
                                togglePlaylistItemCompleted(savedPlaylist.id, item.videoId);
                                flushMonitorHeartbeat({
                                  liveStatus: telemetryPlayingRef.current ? 'watching' : 'idle',
                                  completed: nextCompleted,
                                  explicitCompleted: true,
                                  overrideVideo: {
                                    videoId: item.videoId,
                                    title: item.title,
                                    durationSeconds: item.durationSeconds,
                                  },
                                });
                              }}
                              title={item.completed ? 'Mark incomplete' : 'Mark completed'}
                              aria-label={`Toggle completion for ${item.title}`}
                              className={`shrink-0 rounded-md p-1.5 transition-colors cursor-pointer ${
                                item.completed
                                  ? 'text-emerald-500 hover:bg-emerald-500/10'
                                  : 'opacity-45 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10'
                              }`}
                              style={item.completed ? undefined : { color: 'var(--text-muted)' }}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {playlistItems.length > 0 && filteredQueueItems.length === 0 && (
                      <p className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                        No videos match &ldquo;{queueFilter}&rdquo;.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="surface-card rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Study Notes
                  </h2>
                  {hasSavedNoteText && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Saved
                    </span>
                  )}
                </div>
                {studyNotesPanel}
              </div>

              {data.settings.playerPreferences.showRelatedFromCategory &&
                (relatedPlaylists.length > 0 || relatedVideos.length > 0) && (
                  <div className="surface-card rounded-xl p-4 space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      More in {category?.name ?? 'this category'}
                    </h2>
                    <div className="space-y-2">
                      {relatedPlaylists.map((p) => (
                        <Link
                          key={`rel-pl-${p.id}`}
                          to={`/watch/playlist/${p.id}`}
                          className="surface-card-hover flex items-center gap-3 rounded-lg p-2"
                        >
                          <div
                            className="flex h-12 w-21 shrink-0 items-center justify-center rounded-md overflow-hidden"
                            style={{ backgroundColor: 'var(--bg-canvas)' }}
                          >
                            {p.thumbnailUrl ? (
                              <img src={p.thumbnailUrl} alt={p.title} className="h-full w-full object-cover" />
                            ) : (
                              <ListVideo className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-rose-500">
                              Playlist
                            </span>
                            <p className="line-clamp-2 text-xs font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                              {p.title}
                            </p>
                          </div>
                        </Link>
                      ))}

                      {relatedVideos.map((v) => (
                        <Link
                          key={`rel-vid-${v.id}`}
                          to={`/watch/video/${v.id}`}
                          className="surface-card-hover flex items-center gap-3 rounded-lg p-2"
                        >
                          <img
                            src={getVideoThumbnailUrl(v.videoId, 'mqdefault')}
                            alt={v.title}
                            loading="lazy"
                            className="h-12 w-21 shrink-0 rounded-md object-cover"
                          />
                          <div className="min-w-0">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-emerald-500">
                              Video
                            </span>
                            <p className="line-clamp-2 text-xs font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                              {v.title}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
            </>
          )}
        </aside>
      </div>
      </div>
    </div>
  );
}
