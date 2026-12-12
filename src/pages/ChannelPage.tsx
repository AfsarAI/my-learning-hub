import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  Check,
  Clock,
  EyeOff,
  ExternalLink,
  Flame,
  KeyRound,
  ListVideo,
  Loader2,
  Pencil,
  Play,
  PlaySquare,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ChannelModal } from '../components/channels/ChannelModal';
import { EmptyState } from '../components/common/EmptyState';
import { ChannelHeaderSkeleton, VideoGridSkeleton } from '../components/common/Skeletons';
import { useAuth } from '../context/AuthContext';
import { useLearning } from '../context/LearningContext';
import {
  getCachedChannelFeed,
  getCachedChannelPlaylists,
  getCachedChannelPopular,
  getCachedChannelProfile,
  setCachedChannelFeed,
  setCachedChannelPlaylists,
  setCachedChannelPopular,
  setCachedChannelProfile,
} from '../services/indexedDbService';
import {
  fetchChannelLatestVideos,
  fetchChannelPlaylists,
  fetchChannelPopularVideos,
  fetchPlaylistWithItems,
  resolveAndFetchChannel,
} from '../services/youtubeApiService';
import type {
  ChannelDetails,
  ChannelFeedPlaylist,
  ChannelFeedVideo,
} from '../types';
import { getCategoryAccent } from '../utils/categoryAccents';
import {
  formatCompactCount,
  formatPublishedRelative,
  formatRelativeTime,
  formatSubscriberCount,
  formatViewCount,
  isShortVideo,
} from '../utils/format';
import { getYouTubeChannelUrl } from '../utils/youtubeUrlParser';

type ChannelTab = 'videos' | 'playlists' | 'popular';

interface ChannelLocationState {
  title?: string;
  avatarUrl?: string;
  handle?: string;
  fromPath?: string;
  fromLabel?: string;
}

export function ChannelPage() {
  const { id, channelId: externalChannelIdParam } = useParams<{ id?: string; channelId?: string }>();
  const key = externalChannelIdParam ? `ext:${externalChannelIdParam}` : `id:${id ?? ''}`;
  return <ChannelExplorerInner key={key} id={id} externalChannelIdParam={externalChannelIdParam} />;
}

function ChannelExplorerInner({
  id,
  externalChannelIdParam,
}: {
  id?: string;
  externalChannelIdParam?: string;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    data,
    sortedCategories,
    resolvedApi,
    getCategoryById,
    findSavedChannel,
    addChannel,
    syncChannelById,
    addVideo,
    toggleVideoWatchLater,
    addPlaylist,
  } = useLearning();

  const scopeKey = user?.sub ?? 'guest';
  const locState = (location.state as ChannelLocationState | null) ?? null;

  // Determine whether we are viewing a saved channel or an external channel
  const isExternalRoute = Boolean(externalChannelIdParam);
  const savedChannelById = !isExternalRoute && id ? data.channels.find((c) => c.id === id) : undefined;
  const savedChannelByExternalId = externalChannelIdParam
    ? findSavedChannel(externalChannelIdParam)
    : id && id.startsWith('UC')
      ? findSavedChannel(id)
      : undefined;

  const savedChannel = savedChannelById ?? savedChannelByExternalId;
  const effectiveExternalChannelId =
    externalChannelIdParam ||
    savedChannel?.channelId ||
    (id && id.startsWith('UC') ? id : undefined);

  const [activeTab, setActiveTab] = useState<ChannelTab>('videos');
  const [hideShorts, setHideShorts] = useState(true);
  const [localFilter, setLocalFilter] = useState('');
  const [bioExpanded, setBioExpanded] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);

  // Target category when saving videos, playlists, or external channel
  const [targetCategoryOverride, setTargetCategoryOverride] = useState('');
  const targetCategoryId =
    targetCategoryOverride || savedChannel?.categoryId || sortedCategories[0]?.id || '';

  // Profile / details state
  const [profile, setProfile] = useState<ChannelDetails | null>(() => {
    if (savedChannel?.channelId) {
      return {
        channelId: savedChannel.channelId,
        title: savedChannel.name,
        handle: savedChannel.handle,
        description: savedChannel.description,
        avatarUrl: savedChannel.avatarUrl || '',
        bannerUrl: savedChannel.bannerUrl,
        subscriberCount: savedChannel.subscriberCount,
        videoCount: savedChannel.videoCount,
        uploadsPlaylistId: savedChannel.uploadsPlaylistId,
      };
    }
    if (effectiveExternalChannelId && locState?.title) {
      return {
        channelId: effectiveExternalChannelId,
        title: locState.title,
        handle: locState.handle,
        description: '',
        avatarUrl: locState.avatarUrl || '',
      };
    }
    return null;
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Tab 1: Latest Videos
  const [latestVideos, setLatestVideos] = useState<ChannelFeedVideo[]>([]);
  const [latestNextToken, setLatestNextToken] = useState<string | undefined>(undefined);
  const [latestCachedAt, setLatestCachedAt] = useState<string | null>(null);
  const [latestLoading, setLatestLoading] = useState(false);
  const [latestLoadingMore, setLatestLoadingMore] = useState(false);
  const [latestError, setLatestError] = useState<string | null>(null);

  // Tab 2: Playlists
  const [playlists, setPlaylists] = useState<ChannelFeedPlaylist[]>([]);
  const [playlistsNextToken, setPlaylistsNextToken] = useState<string | undefined>(undefined);
  const [playlistsCachedAt, setPlaylistsCachedAt] = useState<string | null>(null);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [playlistsLoadingMore, setPlaylistsLoadingMore] = useState(false);
  const [playlistsError, setPlaylistsError] = useState<string | null>(null);

  // Tab 3: Popular Videos (Strictly On-Demand!)
  const [popularVideos, setPopularVideos] = useState<ChannelFeedVideo[]>([]);
  const [popularCachedAt, setPopularCachedAt] = useState<string | null>(null);
  const [popularLoading, setPopularLoading] = useState(false);
  const [popularError, setPopularError] = useState<string | null>(null);

  // Saving spinners
  const [savingPlaylistId, setSavingPlaylistId] = useState<string | null>(null);
  const autoBackfilledIdRef = useRef<string | null>(null);
  const loadedLatestForRef = useRef<string | null>(null);
  const loadedPlaylistsForRef = useRef<string | null>(null);
  const loadedPopularForRef = useRef<string | null>(null);

  // Hydrate / Backfill channel profile
  useEffect(() => {
    let cancelled = false;

    const loadProfile = async () => {
      setProfileError(null);

      if (savedChannel) {
        const hasFullMeta = Boolean(
          savedChannel.channelId && savedChannel.uploadsPlaylistId && savedChannel.avatarUrl
        );
        if (savedChannel.channelId) {
          setProfile({
            channelId: savedChannel.channelId,
            title: savedChannel.name,
            handle: savedChannel.handle,
            description: savedChannel.description,
            avatarUrl: savedChannel.avatarUrl || '',
            bannerUrl: savedChannel.bannerUrl,
            subscriberCount: savedChannel.subscriberCount,
            videoCount: savedChannel.videoCount,
            uploadsPlaylistId: savedChannel.uploadsPlaylistId,
          });
        }

        // Auto-backfill legacy Phase 1/2 channel on open when API key is configured
        if (!hasFullMeta && resolvedApi.apiKey && autoBackfilledIdRef.current !== savedChannel.id) {
          autoBackfilledIdRef.current = savedChannel.id;
          setProfileLoading(true);
          try {
            const updated = await syncChannelById(savedChannel.id, { silent: true });
            if (!cancelled && updated?.channelId) {
              setProfile({
                channelId: updated.channelId,
                title: updated.name,
                handle: updated.handle,
                description: updated.description,
                avatarUrl: updated.avatarUrl || '',
                bannerUrl: updated.bannerUrl,
                subscriberCount: updated.subscriberCount,
                videoCount: updated.videoCount,
                uploadsPlaylistId: updated.uploadsPlaylistId,
              });
            }
          } catch (err) {
            if (!cancelled) {
              setProfileError(err instanceof Error ? err.message : 'Unable to fetch channel metadata.');
            }
          } finally {
            if (!cancelled) setProfileLoading(false);
          }
        }
        return;
      }

      // External channel route
      if (effectiveExternalChannelId) {
        const cached = await getCachedChannelProfile(scopeKey, effectiveExternalChannelId);
        if (!cancelled && cached) {
          setProfile(cached.details);
          return;
        }
        if (!resolvedApi.apiKey) return;

        setProfileLoading(true);
        try {
          const details = await resolveAndFetchChannel(effectiveExternalChannelId, resolvedApi.apiKey);
          if (cancelled) return;
          setProfile(details);
          await setCachedChannelProfile(scopeKey, details.channelId, details);
        } catch (err) {
          if (!cancelled) {
            setProfileError(err instanceof Error ? err.message : 'Unable to load channel profile.');
          }
        } finally {
          if (!cancelled) setProfileLoading(false);
        }
      }
    };

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [
    savedChannel,
    effectiveExternalChannelId,
    resolvedApi.apiKey,
    scopeKey,
    syncChannelById,
  ]);

  const channelId = profile?.channelId || savedChannel?.channelId || effectiveExternalChannelId;
  const uploadsPlaylistId = profile?.uploadsPlaylistId || savedChannel?.uploadsPlaylistId;

  // Load Latest Videos (Tab 1) from cache or uploadsPlaylistId (~2 units)
  const loadLatestVideos = useCallback(
    async (forceRefresh = false) => {
      if (!channelId || !uploadsPlaylistId) return;
      setLatestError(null);

      if (!forceRefresh) {
        const cached = await getCachedChannelFeed(scopeKey, channelId);
        if (cached) {
          setLatestVideos(cached.videos);
          setLatestNextToken(cached.nextPageToken);
          setLatestCachedAt(cached.cachedAt);
          return;
        }
      }

      if (!resolvedApi.apiKey) return;

      setLatestLoading(true);
      try {
        const res = await fetchChannelLatestVideos(uploadsPlaylistId, resolvedApi.apiKey, undefined, 20);
        setLatestVideos(res.videos);
        setLatestNextToken(res.nextPageToken);
        const saved = await setCachedChannelFeed(scopeKey, channelId, res.videos, res.nextPageToken);
        setLatestCachedAt(saved.cachedAt);
      } catch (err) {
        setLatestError(err instanceof Error ? err.message : 'Failed to load channel videos.');
      } finally {
        setLatestLoading(false);
      }
    },
    [channelId, uploadsPlaylistId, scopeKey, resolvedApi.apiKey]
  );

  const handleLoadMoreVideos = async () => {
    if (!channelId || !uploadsPlaylistId || !latestNextToken || !resolvedApi.apiKey) return;
    setLatestLoadingMore(true);
    try {
      const res = await fetchChannelLatestVideos(
        uploadsPlaylistId,
        resolvedApi.apiKey,
        latestNextToken,
        20
      );
      const existingIds = new Set(latestVideos.map((v) => v.videoId));
      const merged = [...latestVideos, ...res.videos.filter((v) => !existingIds.has(v.videoId))];
      setLatestVideos(merged);
      setLatestNextToken(res.nextPageToken);
      const saved = await setCachedChannelFeed(scopeKey, channelId, merged, res.nextPageToken);
      setLatestCachedAt(saved.cachedAt);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load more videos');
    } finally {
      setLatestLoadingMore(false);
    }
  };

  // Load Channel Playlists (Tab 2)
  const loadChannelPlaylists = useCallback(
    async (forceRefresh = false) => {
      if (!channelId) return;
      setPlaylistsError(null);

      if (!forceRefresh) {
        const cached = await getCachedChannelPlaylists(scopeKey, channelId);
        if (cached) {
          setPlaylists(cached.playlists);
          setPlaylistsNextToken(cached.nextPageToken);
          setPlaylistsCachedAt(cached.cachedAt);
          return;
        }
      }

      if (!resolvedApi.apiKey) return;

      setPlaylistsLoading(true);
      try {
        const res = await fetchChannelPlaylists(channelId, resolvedApi.apiKey, undefined, 24);
        setPlaylists(res.playlists);
        setPlaylistsNextToken(res.nextPageToken);
        const saved = await setCachedChannelPlaylists(
          scopeKey,
          channelId,
          res.playlists,
          res.nextPageToken
        );
        setPlaylistsCachedAt(saved.cachedAt);
      } catch (err) {
        setPlaylistsError(err instanceof Error ? err.message : 'Failed to load channel playlists.');
      } finally {
        setPlaylistsLoading(false);
      }
    },
    [channelId, scopeKey, resolvedApi.apiKey]
  );

  const handleLoadMorePlaylists = async () => {
    if (!channelId || !playlistsNextToken || !resolvedApi.apiKey) return;
    setPlaylistsLoadingMore(true);
    try {
      const res = await fetchChannelPlaylists(
        channelId,
        resolvedApi.apiKey,
        playlistsNextToken,
        24
      );
      const existingIds = new Set(playlists.map((p) => p.playlistId));
      const merged = [...playlists, ...res.playlists.filter((p) => !existingIds.has(p.playlistId))];
      setPlaylists(merged);
      setPlaylistsNextToken(res.nextPageToken);
      const saved = await setCachedChannelPlaylists(scopeKey, channelId, merged, res.nextPageToken);
      setPlaylistsCachedAt(saved.cachedAt);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load more playlists');
    } finally {
      setPlaylistsLoadingMore(false);
    }
  };

  // Load Popular Videos (Tab 3) — STRICTLY ON-DEMAND when user clicks Popular tab!
  const loadPopularVideos = useCallback(
    async (forceRefresh = false) => {
      if (!channelId) return;
      setPopularError(null);

      if (!forceRefresh) {
        const cached = await getCachedChannelPopular(scopeKey, channelId);
        if (cached) {
          setPopularVideos(cached.videos);
          setPopularCachedAt(cached.cachedAt);
          return;
        }
      }

      if (!resolvedApi.apiKey) return;

      setPopularLoading(true);
      try {
        const items = await fetchChannelPopularVideos(channelId, resolvedApi.apiKey, 16);
        setPopularVideos(items);
        const saved = await setCachedChannelPopular(scopeKey, channelId, items);
        setPopularCachedAt(saved.cachedAt);
      } catch (err) {
        setPopularError(err instanceof Error ? err.message : 'Failed to load popular videos.');
      } finally {
        setPopularLoading(false);
      }
    },
    [channelId, scopeKey, resolvedApi.apiKey]
  );

  // Trigger tab fetch cleanly when activeTab changes (Popular never pre-fetches!)
  useEffect(() => {
    if (!channelId) return;
    if (activeTab === 'videos' && uploadsPlaylistId && loadedLatestForRef.current !== channelId) {
      loadedLatestForRef.current = channelId;
      void loadLatestVideos(false);
    } else if (activeTab === 'playlists' && loadedPlaylistsForRef.current !== channelId) {
      loadedPlaylistsForRef.current = channelId;
      void loadChannelPlaylists(false);
    } else if (activeTab === 'popular' && loadedPopularForRef.current !== channelId) {
      loadedPopularForRef.current = channelId;
      void loadPopularVideos(false);
    }
  }, [
    activeTab,
    channelId,
    uploadsPlaylistId,
    loadLatestVideos,
    loadChannelPlaylists,
    loadPopularVideos,
  ]);

  const handleRefreshActiveTab = async () => {
    if (!resolvedApi.apiKey) {
      toast.info('Add a YouTube Data API v3 key in Settings to refresh channel feeds.');
      return;
    }
    if (savedChannel) {
      try {
        await syncChannelById(savedChannel.id, { silent: true });
      } catch {
        // Continue refreshing active tab
      }
    }
    if (activeTab === 'videos') {
      await loadLatestVideos(true);
    } else if (activeTab === 'playlists') {
      await loadChannelPlaylists(true);
    } else {
      await loadPopularVideos(true);
    }
    toast.success('Channel feed refreshed');
  };

  const handleSaveExternalChannel = () => {
    if (!channelId || !profile) return;
    const catId = targetCategoryId || sortedCategories[0]?.id;
    if (!catId) {
      toast.error('Create a category first before saving channels.');
      return;
    }
    const url = profile.handle
      ? `https://www.youtube.com/${profile.handle}`
      : getYouTubeChannelUrl(channelId);
    const res = addChannel({
      name: profile.title,
      channelUrl: url,
      channelId,
      handle: profile.handle,
      avatarUrl: profile.avatarUrl || undefined,
      bannerUrl: profile.bannerUrl,
      subscriberCount: profile.subscriberCount,
      videoCount: profile.videoCount,
      uploadsPlaylistId: profile.uploadsPlaylistId,
      lastMetadataSyncAt: new Date().toISOString(),
      categoryId: catId,
      description: profile.description.slice(0, 320),
    });
    if (res.duplicate) {
      toast.info('Channel is already saved in your library');
    } else if (res.channel) {
      toast.success(`Saved "${profile.title}" to ${getCategoryById(catId)?.name ?? 'category'}`);
    }
  };

  const handlePlayVideo = (video: ChannelFeedVideo) => {
    const existing = data.videos.find((v) => v.videoId === video.videoId);
    const channelPath = savedChannel
      ? `/channel/${savedChannel.id}`
      : `/channel/external/${channelId}`;
    const channelName = profile?.title || savedChannel?.name || video.channelTitle;

    if (existing) {
      navigate(`/watch/video/${existing.id}`, {
        state: {
          fromChannelPath: channelPath,
          fromChannelName: channelName,
        },
      });
      return;
    }
    navigate(`/watch/external-video/${video.videoId}`, {
      state: {
        title: video.title,
        channelTitle: video.channelTitle || channelName,
        channelId: video.channelId || channelId,
        thumbnailUrl: video.thumbnailUrl,
        description: video.description || '',
        durationSeconds: video.durationSeconds,
        durationFormatted: video.durationFormatted,
        viewCount: video.viewCount,
        publishedAt: video.publishedAt,
        fromChannelPath: channelPath,
        fromChannelName: channelName,
      },
    });
  };

  const handleSaveVideo = (video: ChannelFeedVideo, watchLater = false) => {
    const existing = data.videos.find((v) => v.videoId === video.videoId);
    if (existing) {
      if (watchLater) {
        toggleVideoWatchLater(existing.id);
        toast.success(
          existing.isWatchLater ? 'Removed from Watch Later' : 'Added to Watch Later'
        );
      } else {
        toast.info('Video is already saved in your library');
      }
      return;
    }

    const catId = targetCategoryId || savedChannel?.categoryId || sortedCategories[0]?.id;
    if (!catId) {
      toast.error('Please create a category first.');
      return;
    }

    const res = addVideo({
      videoId: video.videoId,
      title: video.title,
      channelTitle: video.channelTitle || profile?.title || savedChannel?.name,
      channelId: video.channelId || channelId,
      durationSeconds: video.durationSeconds || undefined,
      durationFormatted: video.durationFormatted || undefined,
      viewCount: video.viewCount,
      publishedAt: video.publishedAt || undefined,
      categoryId: catId,
      description: video.description?.slice(0, 400) || '',
      isWatchLater: watchLater,
    });

    if (res.video) {
      toast.success(
        watchLater
          ? `Saved to Watch Later (${getCategoryById(catId)?.name ?? 'Library'})`
          : `Saved to ${getCategoryById(catId)?.name ?? 'Library'}`
      );
    }
  };

  const handlePlayPlaylist = (pl: ChannelFeedPlaylist) => {
    const existing = data.playlists.find((p) => p.playlistId === pl.playlistId);
    const channelPath = savedChannel
      ? `/channel/${savedChannel.id}`
      : `/channel/external/${channelId}`;
    const channelName = profile?.title || savedChannel?.name || pl.channelTitle;

    if (existing) {
      navigate(`/watch/playlist/${existing.id}`, {
        state: {
          fromChannelPath: channelPath,
          fromChannelName: channelName,
        },
      });
      return;
    }

    navigate(`/watch/external-playlist/${pl.playlistId}`, {
      state: {
        title: pl.title,
        channelTitle: pl.channelTitle || channelName,
        channelId: pl.channelId || channelId,
        thumbnailUrl: pl.thumbnailUrl,
        description: pl.description || '',
        fromChannelPath: channelPath,
        fromChannelName: channelName,
      },
    });
  };

  const handleSavePlaylist = async (pl: ChannelFeedPlaylist) => {
    const existing = data.playlists.find((p) => p.playlistId === pl.playlistId);
    if (existing) {
      toast.info('Playlist is already saved in your library');
      return;
    }
    const catId = targetCategoryId || savedChannel?.categoryId || sortedCategories[0]?.id;
    if (!catId) {
      toast.error('Please create a category first.');
      return;
    }

    setSavingPlaylistId(pl.playlistId);
    try {
      const bundle = resolvedApi.apiKey
        ? await fetchPlaylistWithItems(pl.playlistId, resolvedApi.apiKey)
        : null;
      const res = addPlaylist({
        playlistId: pl.playlistId,
        title: bundle?.title || pl.title,
        channelTitle: bundle?.channelTitle || pl.channelTitle || profile?.title || savedChannel?.name,
        thumbnailUrl: bundle?.thumbnailUrl || pl.thumbnailUrl || undefined,
        videoCount: bundle?.videoCount ?? pl.itemCount,
        items: bundle?.items,
        skippedUnavailableCount: bundle?.skippedUnavailableCount,
        lastSyncedAt: bundle ? new Date().toISOString() : undefined,
        categoryId: catId,
        description: pl.description || bundle?.description || '',
      });
      if (res.duplicate) {
        toast.info('Playlist is already saved');
      } else if (bundle) {
        toast.success(`Saved playlist (${bundle.items.length} videos synced)`);
      } else {
        toast.success('Playlist saved to library');
      }
    } catch {
      const res = addPlaylist({
        playlistId: pl.playlistId,
        title: pl.title,
        channelTitle: pl.channelTitle || profile?.title,
        thumbnailUrl: pl.thumbnailUrl || undefined,
        videoCount: pl.itemCount,
        categoryId: catId,
        description: pl.description || '',
      });
      if (!res.duplicate) {
        toast.success('Playlist saved to library');
      }
    } finally {
      setSavingPlaylistId(null);
    }
  };

  // Filtered video lists (Hide Shorts + local keyword search)
  const rawActiveVideos = activeTab === 'popular' ? popularVideos : latestVideos;
  const shortsHiddenCount = useMemo(
    () =>
      rawActiveVideos.filter((v) => isShortVideo(v.title, v.durationSeconds)).length,
    [rawActiveVideos]
  );

  const visibleVideos = useMemo(() => {
    const q = localFilter.trim().toLowerCase();
    return rawActiveVideos.filter((v) => {
      if (hideShorts && isShortVideo(v.title, v.durationSeconds)) return false;
      if (!q) return true;
      return v.title.toLowerCase().includes(q);
    });
  }, [rawActiveVideos, hideShorts, localFilter]);

  const visiblePlaylists = useMemo(() => {
    const q = localFilter.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q)
    );
  }, [playlists, localFilter]);

  // If saved route `/channel/:id` doesn't match any saved channel or external UC ID
  if (!savedChannel && !effectiveExternalChannelId) {
    return (
      <div className="py-10">
        <EmptyState
          icon={Radio}
          title="Channel not found"
          description="This channel may have been removed from your Learning Hub."
          action={
            <Link to="/channels" className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold">
              Back to My Channels
            </Link>
          }
        />
      </div>
    );
  }

  const displayName = profile?.title || savedChannel?.name || locState?.title || 'YouTube Channel';
  const displayHandle = profile?.handle || savedChannel?.handle || locState?.handle;
  const displayAvatar = profile?.avatarUrl || savedChannel?.avatarUrl || locState?.avatarUrl;
  const displayBanner = profile?.bannerUrl || savedChannel?.bannerUrl;
  const displayBio = profile?.description || savedChannel?.description || '';
  const subscriberCount = profile?.subscriberCount ?? savedChannel?.subscriberCount;
  const videoCount = profile?.videoCount ?? savedChannel?.videoCount;
  const savedCategory = savedChannel ? getCategoryById(savedChannel.categoryId) : undefined;
  const accent = getCategoryAccent(
    savedCategory?.accent,
    savedCategory?.id,
    savedCategory?.order ?? 0
  );
  const externalYouTubeUrl =
    savedChannel?.channelUrl ||
    (channelId ? getYouTubeChannelUrl(channelId) : 'https://www.youtube.com');

  const activeCachedAt =
    activeTab === 'videos'
      ? latestCachedAt
      : activeTab === 'playlists'
        ? playlistsCachedAt
        : popularCachedAt;

  const isTabLoading =
    activeTab === 'videos'
      ? latestLoading
      : activeTab === 'playlists'
        ? playlistsLoading
        : popularLoading;

  const activeTabError =
    activeTab === 'videos'
      ? latestError
      : activeTab === 'playlists'
        ? playlistsError
        : popularError;

  const renderVideoGrid = (items: ChannelFeedVideo[]) => (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((vid) => {
        const savedVid = data.videos.find((v) => v.videoId === vid.videoId);
        const isWatchLater = Boolean(savedVid?.isWatchLater);
        return (
          <div
            key={vid.videoId}
            className="surface-card-hover group flex flex-col overflow-hidden rounded-xl"
          >
            <button
              type="button"
              onClick={() => handlePlayVideo(vid)}
              className="relative aspect-video w-full overflow-hidden border-b text-left cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <img
                src={vid.thumbnailUrl}
                alt={vid.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/35">
                <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-rose-600 text-white opacity-0 shadow-lg transition-all group-hover:scale-100 group-hover:opacity-100">
                  <Play className="h-5 w-5 fill-current ml-0.5" />
                </span>
              </div>
              {vid.durationFormatted && (
                <span className="font-mono-stats absolute right-2 bottom-2 rounded-md bg-black/85 px-1.5 py-0.5 text-[11px] font-medium text-zinc-100 backdrop-blur-xs">
                  {vid.durationFormatted}
                </span>
              )}
              {savedVid && (
                <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                  <Check className="h-3 w-3" />
                  In Library
                </span>
              )}
            </button>

            <div className="flex flex-1 flex-col justify-between p-4 gap-3">
              <div>
                <button
                  type="button"
                  onClick={() => handlePlayVideo(vid)}
                  className="text-left w-full cursor-pointer"
                >
                  <h3
                    className="line-clamp-2 text-sm font-semibold leading-snug transition-colors group-hover:text-rose-500"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {vid.title}
                  </h3>
                </button>
                <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {[
                    vid.viewCount !== undefined ? formatViewCount(vid.viewCount) : null,
                    vid.publishedAt ? formatPublishedRelative(vid.publishedAt) : null,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </p>
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => handlePlayVideo(vid)}
                  className="btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Play Now
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSaveVideo(vid, true)}
                    title={isWatchLater ? 'In Watch Later' : 'Save to Watch Later'}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      isWatchLater
                        ? 'border-amber-500/40 bg-amber-500/12 text-amber-500'
                        : 'btn-secondary'
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    <span className="hidden sm:inline">{isWatchLater ? 'Queued' : 'Later'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveVideo(vid, false)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      savedVid
                        ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                        : 'btn-secondary'
                    }`}
                  >
                    {savedVid ? <Check className="h-3 w-3" /> : <BookmarkPlus className="h-3 w-3" />}
                    {savedVid ? 'Saved' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Top Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={locState?.fromPath || '/channels'}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {locState?.fromLabel || 'Back to My Channels'}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {resolvedApi.apiKey && (
            <button
              type="button"
              disabled={isTabLoading || profileLoading}
              onClick={() => void handleRefreshActiveTab()}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isTabLoading || profileLoading ? 'animate-spin text-emerald-500' : ''}`}
              />
              Refresh
            </button>
          )}
          {savedChannel && (
            <button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
          )}
          <a
            href={externalYouTubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
          >
            Open on YouTube
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Channel Header */}
      {profileLoading && !profile ? (
        <ChannelHeaderSkeleton />
      ) : (
        <section className="space-y-4">
          {/* Responsive Banner Strip */}
          <div
            className="relative h-32 sm:h-44 lg:h-52 w-full overflow-hidden rounded-2xl border"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            {displayBanner ? (
              <img
                src={displayBanner}
                alt={`${displayName} banner`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="h-full w-full"
                style={{
                  background: `radial-gradient(circle at 18% 35%, ${accent.hex}3a, transparent 52%), radial-gradient(circle at 82% 65%, rgba(244, 63, 94, 0.22), transparent 55%), var(--bg-elevated)`,
                }}
              />
            )}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: 'linear-gradient(180deg, transparent 40%, rgba(9, 9, 11, 0.45) 100%)',
              }}
            />
          </div>

          {/* Avatar + Identity Row */}
          <div className="flex flex-col gap-4 px-1 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center min-w-0">
              <div
                className="relative -mt-12 sm:-mt-14 h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-full border-4 shadow-xl"
                style={{
                  borderColor: 'var(--bg-canvas)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {displayAvatar ? (
                  <img
                    src={displayAvatar}
                    alt={displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Radio className="h-8 w-8 text-rose-500" />
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1
                    className="text-2xl sm:text-3xl font-bold tracking-tight truncate"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {displayName}
                  </h1>
                  {savedCategory && (
                    <Link
                      to={`/category/${savedCategory.id}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${accent.badgeBg} ${accent.badgeText}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${accent.dotColor}`} />
                      {savedCategory.name}
                    </Link>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {displayHandle && (
                    <span className="font-mono-stats font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {displayHandle}
                    </span>
                  )}
                  {subscriberCount !== undefined && (
                    <>
                      {displayHandle && <span>•</span>}
                      <span>{formatSubscriberCount(subscriberCount)}</span>
                    </>
                  )}
                  {videoCount !== undefined && (
                    <>
                      <span>•</span>
                      <span>{formatCompactCount(videoCount)} videos</span>
                    </>
                  )}
                </div>

                {displayBio && (
                  <div className="max-w-2xl">
                    <p
                      className={`text-xs leading-relaxed whitespace-pre-line ${
                        bioExpanded ? '' : 'line-clamp-2'
                      }`}
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {displayBio}
                    </p>
                    {displayBio.length > 130 && (
                      <button
                        type="button"
                        onClick={() => setBioExpanded((p) => !p)}
                        className="mt-1 text-[11px] font-semibold hover:underline cursor-pointer"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {bioExpanded ? 'Show less' : '...more'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Save Channel / Target Category Picker */}
            {(Boolean(resolvedApi.apiKey) || (!savedChannel && Boolean(channelId && profile))) && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {sortedCategories.length > 0 && (
                  <select
                    id="channel-target-category"
                    name="targetCategory"
                    value={targetCategoryId}
                    onChange={(e) => setTargetCategoryOverride(e.target.value)}
                    aria-label="Target category for saving items"
                    className="input-field rounded-lg px-2.5 py-1.5 text-xs"
                  >
                    {sortedCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        Save to: {cat.name}
                      </option>
                    ))}
                  </select>
                )}

                {!savedChannel && channelId && profile && (
                  <button
                    type="button"
                    onClick={handleSaveExternalChannel}
                    disabled={sortedCategories.length === 0}
                    className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Save Channel
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {profileError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-500">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{profileError}</span>
        </div>
      )}

      {/* No API Key Graceful Fallback */}
      {!resolvedApi.apiKey ? (
        <div className="surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl p-6">
          <div className="flex items-start gap-3.5">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <KeyRound className="h-5 w-5 text-amber-500" />
            </div>
            <div>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Connect YouTube Data API v3 to Explore Channel Videos &amp; Playlists In-App
              </h2>
              <p className="mt-1 text-xs leading-relaxed max-w-xl" style={{ color: 'var(--text-muted)' }}>
                Follow the 4-Step BYOK Setup Guide in Settings to unlock full channel feeds, Shorts filtering, and playlist queues right inside My Learning Hub (using your own free 10,000 daily Google quota units).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/settings"
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
            >
              <KeyRound className="h-3.5 w-3.5" />
              4-Step BYOK Guide
            </Link>
            <a
              href={externalYouTubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
            >
              Open on YouTube
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      ) : (
        <>
          {/* Sticky YouTube-Familiar Tabs Bar + Filters */}
          <div
            className="sticky top-15 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 pt-1 pb-2 backdrop-blur-md border-b"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 88%, transparent)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1" role="tablist" aria-label="Channel sections">
                {(
                  [
                    { key: 'videos', label: 'Videos', icon: PlaySquare },
                    { key: 'playlists', label: 'Playlists', icon: ListVideo },
                    { key: 'popular', label: 'Popular', icon: Flame },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.key)}
                      className="relative inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer"
                      style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
                    >
                      <Icon className={`h-3.5 w-3.5 ${active && tab.key === 'popular' ? 'text-amber-500' : active ? 'text-rose-500' : ''}`} />
                      <span>{tab.label}</span>
                      {active && (
                        <motion.span
                          layoutId="channel-tab-underline"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-x-1 -bottom-[9px] h-[2px] rounded-full bg-rose-500"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeCachedAt && (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <Sparkles className="h-3 w-3 text-emerald-500" />
                    Cached • {formatRelativeTime(activeCachedAt)}
                  </span>
                )}

                {activeTab !== 'playlists' && (
                  <button
                    type="button"
                    onClick={() => setHideShorts((prev) => !prev)}
                    aria-pressed={hideShorts}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      hideShorts
                        ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                        : 'btn-secondary'
                    }`}
                  >
                    <EyeOff className="h-3 w-3" />
                    <span>
                      {hideShorts
                        ? shortsHiddenCount > 0
                          ? `Shorts hidden (${shortsHiddenCount})`
                          : 'Hide Shorts: ON'
                        : 'Showing Shorts'}
                    </span>
                  </button>
                )}

                <div className="relative w-44 sm:w-52">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    id="channel-local-filter"
                    name="channelFilter"
                    aria-label={`Filter ${activeTab}`}
                    type="text"
                    value={localFilter}
                    onChange={(e) => setLocalFilter(e.target.value)}
                    placeholder={`Filter ${activeTab}...`}
                    className="input-field w-full rounded-full pl-8 pr-3 py-1 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {activeTabError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-500">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{activeTabError}</span>
            </div>
          )}

          {/* Tab 1: Latest Videos */}
          {activeTab === 'videos' && (
            <div className="space-y-5">
              {isTabLoading || (profileLoading && latestVideos.length === 0) ? (
                <VideoGridSkeleton count={6} />
              ) : visibleVideos.length === 0 ? (
                <EmptyState
                  icon={PlaySquare}
                  title={
                    latestVideos.length === 0
                      ? 'No videos found for this channel'
                      : 'All loaded videos matched your filter'
                  }
                  description={
                    latestVideos.length === 0
                      ? 'Click Refresh above to pull the latest uploads directly from YouTube.'
                      : hideShorts && shortsHiddenCount > 0
                        ? `${shortsHiddenCount} Short(s) were hidden automatically. Toggle "Shorts hidden" above to reveal them or clear the filter.`
                        : 'Try clearing your keyword filter.'
                  }
                />
              ) : (
                <>
                  {renderVideoGrid(visibleVideos)}

                  {latestNextToken && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        disabled={latestLoadingMore}
                        onClick={() => void handleLoadMoreVideos()}
                        className="btn-secondary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {latestLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {latestLoadingMore ? 'Loading more...' : 'Load More Videos'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Tab 2: Playlists */}
          {activeTab === 'playlists' && (
            <div className="space-y-5">
              {isTabLoading ? (
                <VideoGridSkeleton count={6} />
              ) : visiblePlaylists.length === 0 ? (
                <EmptyState
                  icon={ListVideo}
                  title={
                    playlists.length === 0
                      ? 'No public playlists on this channel'
                      : 'No playlists match your filter'
                  }
                  description={
                    playlists.length === 0
                      ? 'This channel has not published any public playlists yet.'
                      : 'Try clearing your keyword filter.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {visiblePlaylists.map((pl) => {
                      const savedPl = data.playlists.find((p) => p.playlistId === pl.playlistId);
                      const isSavingPl = savingPlaylistId === pl.playlistId;
                      return (
                        <div key={pl.playlistId} className="group flex flex-col pt-2">
                          {/* YouTube Stacked Playlist Visual Layers */}
                          <div
                            className="mx-4 h-1.5 rounded-t-lg border-x border-t opacity-55 transition-transform duration-200 group-hover:-translate-y-0.5"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              borderColor: 'var(--border-strong)',
                            }}
                          />
                          <div
                            className="mx-2 h-1.5 rounded-t-lg border-x border-t opacity-80 transition-transform duration-200 group-hover:-translate-y-0.5"
                            style={{
                              backgroundColor: 'var(--bg-surface-hover)',
                              borderColor: 'var(--border-strong)',
                            }}
                          />
                          <div className="surface-card-hover flex flex-1 flex-col overflow-hidden rounded-xl">
                            <button
                              type="button"
                              onClick={() => handlePlayPlaylist(pl)}
                              className="relative aspect-video w-full overflow-hidden border-b text-left cursor-pointer"
                              style={{
                                backgroundColor: 'var(--bg-canvas)',
                                borderColor: 'var(--border-subtle)',
                              }}
                            >
                              {pl.thumbnailUrl ? (
                                <img
                                  src={pl.thumbnailUrl}
                                  alt={pl.title}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center">
                                  <ListVideo className="h-8 w-8" style={{ color: 'var(--text-muted)' }} />
                                </div>
                              )}
                              <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
                                <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-rose-600 text-white opacity-0 shadow-lg transition-all group-hover:scale-100 group-hover:opacity-100">
                                  <Play className="h-5 w-5 fill-current ml-0.5" />
                                </span>
                              </div>
                              <span className="font-mono-stats absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/85 px-2 py-0.5 text-[11px] font-medium text-zinc-100 backdrop-blur-xs">
                                <ListVideo className="h-3 w-3 text-rose-400" />
                                {pl.itemCount} videos
                              </span>
                            </button>

                            <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                              <div>
                                <button
                                  type="button"
                                  onClick={() => handlePlayPlaylist(pl)}
                                  className="text-left w-full cursor-pointer"
                                >
                                  <h3
                                    className="line-clamp-2 text-sm font-semibold leading-snug transition-colors group-hover:text-rose-500"
                                    style={{ color: 'var(--text-primary)' }}
                                  >
                                    {pl.title}
                                  </h3>
                                </button>
                                {pl.description && (
                                  <p
                                    className="mt-1.5 line-clamp-2 text-xs leading-relaxed"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    {pl.description}
                                  </p>
                                )}
                              </div>

                              <div
                                className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                <button
                                  type="button"
                                  onClick={() => handlePlayPlaylist(pl)}
                                  className="btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                                >
                                  <Play className="h-3 w-3 fill-current" />
                                  Play Playlist
                                </button>

                                <button
                                  type="button"
                                  disabled={isSavingPl}
                                  onClick={() => void handleSavePlaylist(pl)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                                    savedPl
                                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                                      : 'btn-secondary'
                                  }`}
                                >
                                  {isSavingPl ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : savedPl ? (
                                    <Check className="h-3 w-3" />
                                  ) : (
                                    <BookmarkPlus className="h-3 w-3" />
                                  )}
                                  {isSavingPl ? 'Syncing...' : savedPl ? 'Saved' : '+ Save Playlist'}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {playlistsNextToken && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        disabled={playlistsLoadingMore}
                        onClick={() => void handleLoadMorePlaylists()}
                        className="btn-secondary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {playlistsLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {playlistsLoadingMore ? 'Loading more...' : 'Load More Playlists'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Tab 3: Popular Videos (Quota-Protected On-Demand) */}
          {activeTab === 'popular' && (
            <div className="space-y-4">
              {isTabLoading ? (
                <VideoGridSkeleton count={6} />
              ) : visibleVideos.length === 0 ? (
                <EmptyState
                  icon={Flame}
                  title="No popular videos loaded"
                  description={
                    hideShorts && shortsHiddenCount > 0
                      ? `${shortsHiddenCount} Short(s) were hidden automatically. Toggle "Shorts hidden" above to view them.`
                      : 'Click Refresh to fetch the top viewed videos for this channel.'
                  }
                />
              ) : (
                renderVideoGrid(visibleVideos)
              )}
            </div>
          )}
        </>
      )}

      {savedChannel && (
        <ChannelModal
          isOpen={editModalOpen}
          onClose={() => setEditModalOpen(false)}
          editingChannel={savedChannel}
        />
      )}
    </div>
  );
}
