import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  Clock,
  EyeOff,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  KeyRound,
  Layers,
  ListVideo,
  Loader2,
  Play,
  PlayCircle,
  PlaySquare,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CategorySelectWithCreate } from '../components/common/CategorySelectWithCreate';
import { EmptyState } from '../components/common/EmptyState';
import { VideoGridSkeleton } from '../components/common/Skeletons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import {
  DailySearchQuotaExceededError,
  getSharedSearchQuota,
  type SharedSearchQuotaState,
} from '../services/searchQuotaService';
import { fetchPlaylistWithItems, resolveAndFetchChannel } from '../services/youtubeApiService';
import { searchYouTubeApi } from '../services/youtubeSearchService';
import { youtubeService } from '../services/youtubeService';
import type { YouTubeSearchResult, YouTubeSearchType } from '../types';
import {
  formatCompactCount,
  formatPublishedRelative,
  formatRelativeTime,
  formatSubscriberCount,
  formatViewCount,
  isShortVideo,
} from '../utils/format';

type SearchMode = 'youtube' | 'local';

export function SearchPage() {
  const { user } = useAuth();
  const { t, tf } = useLanguage();
  const {
    data,
    sortedCategories,
    resolvedApi,
    getCategoryById,
    getCategoryCounts,
    findSavedChannel,
    addVideo,
    toggleVideoWatchLater,
    addPlaylist,
    addChannel,
  } = useLearning();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const searchFilters: { key: YouTubeSearchType; label: string; icon: typeof Layers }[] = [
    { key: 'all', label: t.search.filterAll, icon: Layers },
    { key: 'video', label: t.search.filterVideos, icon: PlaySquare },
    { key: 'playlist', label: t.search.filterPlaylists, icon: ListVideo },
    { key: 'channel', label: t.search.filterChannels, icon: Radio },
  ];

  const query = searchParams.get('q') ?? '';
  const explicitMode = searchParams.get('mode');
  const mode: SearchMode =
    explicitMode === 'youtube' || explicitMode === 'local'
      ? explicitMode
      : resolvedApi.apiKey
        ? 'youtube'
        : 'local';

  const [searchType, setSearchType] = useState<YouTubeSearchType>('all');
  const [hideShorts, setHideShorts] = useState(true);
  const [saveCategoryOverride, setSaveCategoryOverride] = useState('');
  const saveCategoryId = saveCategoryOverride || sortedCategories[0]?.id || '';
  const scopeKey = user?.sub ?? 'guest';

  const [sharedQuota, setSharedQuota] = useState<SharedSearchQuotaState>(() =>
    getSharedSearchQuota(scopeKey)
  );
  const [quotaBlocked, setQuotaBlocked] = useState(false);

  useEffect(() => {
    setSharedQuota(getSharedSearchQuota(scopeKey));
    setQuotaBlocked(false);
  }, [scopeKey, resolvedApi.mode]);

  const focusTopSearchBar = () => {
    const desktopInput = document.getElementById('header-search-input') as HTMLInputElement | null;
    if (desktopInput && desktopInput.offsetParent !== null) {
      desktopInput.focus();
      return;
    }
    const mobileTrigger = document.querySelector('[data-tour="mobile-search-trigger"]') as HTMLButtonElement | null;
    mobileTrigger?.click();
  };

  // YouTube Data API v3 state
  const [apiResults, setApiResults] = useState<YouTubeSearchResult[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [cacheInfo, setCacheInfo] = useState<{ fromCache: boolean; cachedAt?: string } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());

  const abortRef = useRef<AbortController | null>(null);
  const lastFetchedSignatureRef = useRef<string>('');

  const runApiSearch = useCallback(
    async (term: string, filterType: YouTubeSearchType, bypassCache = false) => {
      if (!resolvedApi.apiKey || !term.trim()) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setApiLoading(true);
      setApiError(null);
      setQuotaBlocked(false);
      const cleanTerm = term.trim();
      lastFetchedSignatureRef.current = `${cleanTerm}::${filterType}`;

      try {
        const output = await searchYouTubeApi({
          apiKey: resolvedApi.apiKey,
          apiKeyMode: resolvedApi.mode,
          query: cleanTerm,
          type: filterType,
          maxResults: 18,
          bypassCache,
          cacheScope: scopeKey,
          signal: controller.signal,
        });
        setApiResults(output.results);
        setCacheInfo({ fromCache: output.fromCache, cachedAt: output.cachedAt });
        setSharedQuota(getSharedSearchQuota(scopeKey));
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setApiResults([]);
        setCacheInfo(null);
        if (err instanceof DailySearchQuotaExceededError) {
          setSharedQuota(err.quota);
          setQuotaBlocked(true);
          setApiError(null);
        } else {
          setApiError(err instanceof Error ? err.message : 'Failed to search YouTube API.');
        }
      } finally {
        setApiLoading(false);
      }
    },
    [resolvedApi.apiKey, resolvedApi.mode, scopeKey]
  );

  // Fetch live YouTube results on submit / tab switch when YouTube Search is active
  useEffect(() => {
    const trimmed = query.trim();
    const sig = `${trimmed}::${searchType}`;
    if (
      trimmed &&
      mode === 'youtube' &&
      resolvedApi.apiKey &&
      sig !== lastFetchedSignatureRef.current
    ) {
      void runApiSearch(trimmed, searchType);
    }
  }, [query, mode, resolvedApi.apiKey, searchType, runApiSearch]);

  const localResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { videos: [], playlists: [], channels: [], categories: [] };
    return {
      videos: data.videos.filter(
        (v) =>
          v.title.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          (v.channelTitle ?? '').toLowerCase().includes(q)
      ),
      playlists: data.playlists.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.channelTitle ?? '').toLowerCase().includes(q)
      ),
      channels: data.channels.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          (c.handle ?? '').toLowerCase().includes(q)
      ),
      categories: sortedCategories.filter(
        (cat) =>
          cat.name.toLowerCase().includes(q) ||
          cat.description.toLowerCase().includes(q)
      ),
    };
  }, [query, data.videos, data.playlists, data.channels, sortedCategories]);

  const shortsHiddenCount = useMemo(
    () =>
      apiResults.filter(
        (r) => r.type === 'video' && isShortVideo(r.title, r.durationSeconds)
      ).length,
    [apiResults]
  );

  const visibleApiResults = useMemo(() => {
    if (!hideShorts) return apiResults;
    return apiResults.filter(
      (r) => !(r.type === 'video' && isShortVideo(r.title, r.durationSeconds))
    );
  }, [apiResults, hideShorts]);

  const handleSwitchMode = (nextMode: SearchMode) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('mode', nextMode);
        return next;
      },
      { replace: true }
    );
    const trimmed = query.trim();
    if (trimmed) {
      const sig = `${trimmed}::${searchType}`;
      if (nextMode === 'youtube' && resolvedApi.apiKey && sig !== lastFetchedSignatureRef.current) {
        void runApiSearch(trimmed, searchType);
      }
    }
  };

  const handleFilterClick = (nextType: YouTubeSearchType) => {
    setSearchType(nextType);
    if (mode === 'youtube' && resolvedApi.apiKey && query.trim()) {
      void runApiSearch(query.trim(), nextType);
    }
  };

  const handleSaveResult = async (result: YouTubeSearchResult, watchLater = false) => {
    const categoryId = saveCategoryId || sortedCategories[0]?.id;
    if (!categoryId) {
      toast.error('Please create a category first.');
      return;
    }

    const itemKey = `${result.type}-${result.id}`;
    const catName = getCategoryById(categoryId)?.name ?? 'category';

    if (result.type === 'video') {
      const existing = data.videos.find((v) => v.videoId === result.id);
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

      const res = addVideo({
        videoId: result.id,
        title: result.title,
        channelTitle: result.channelTitle,
        channelId: result.channelId,
        durationSeconds: result.durationSeconds,
        durationFormatted: result.durationFormatted,
        viewCount: result.viewCount,
        publishedAt: result.publishedAt || undefined,
        categoryId,
        description: result.description,
        isWatchLater: watchLater,
      });
      if (res.video) {
        toast.success(
          watchLater
            ? `Saved to Watch Later (${catName})`
            : `Saved to ${catName}`
        );
      }
      setSavedKeys((prev) => new Set(prev).add(itemKey));
      return;
    }

    if (result.type === 'channel') {
      setSavingKey(itemKey);
      try {
        const details = resolvedApi.apiKey
          ? await resolveAndFetchChannel(result.id, resolvedApi.apiKey).catch(() => null)
          : null;
        const res = addChannel({
          name: details?.title || result.title,
          channelUrl: details?.handle
            ? `https://www.youtube.com/${details.handle}`
            : result.url,
          channelId: result.id,
          handle: details?.handle,
          avatarUrl: details?.avatarUrl || result.thumbnailUrl || undefined,
          bannerUrl: details?.bannerUrl,
          subscriberCount: details?.subscriberCount ?? result.subscriberCount,
          videoCount: details?.videoCount ?? result.videoCount,
          uploadsPlaylistId: details?.uploadsPlaylistId,
          lastMetadataSyncAt: details ? new Date().toISOString() : undefined,
          categoryId,
          description: result.description || details?.description.slice(0, 300) || '',
        });
        if (res.duplicate) {
          toast.info('Channel is already saved in your library');
        } else {
          toast.success(`Saved channel to ${catName}`);
        }
        setSavedKeys((prev) => new Set(prev).add(itemKey));
      } finally {
        setSavingKey(null);
      }
      return;
    }

    // Playlist: auto-fetch full video list + durations when saving
    setSavingKey(itemKey);
    try {
      const bundle = resolvedApi.apiKey
        ? await fetchPlaylistWithItems(result.id, resolvedApi.apiKey)
        : null;

      const res = addPlaylist({
        playlistId: result.id,
        title: bundle?.title || result.title,
        channelTitle: bundle?.channelTitle || result.channelTitle,
        thumbnailUrl: bundle?.thumbnailUrl || result.thumbnailUrl || undefined,
        videoCount: bundle?.videoCount,
        items: bundle?.items,
        skippedUnavailableCount: bundle?.skippedUnavailableCount,
        lastSyncedAt: bundle ? new Date().toISOString() : undefined,
        categoryId,
        description: result.description || bundle?.description || '',
      });

      if (res.duplicate) {
        toast.info('Playlist is already saved in your library');
      } else if (bundle) {
        toast.success(`Saved to ${catName} — ${bundle.items.length} videos synced`);
      } else {
        toast.success(`Saved playlist to ${catName}`);
      }
      setSavedKeys((prev) => new Set(prev).add(itemKey));
    } catch {
      const res = addPlaylist({
        playlistId: result.id,
        title: result.title,
        channelTitle: result.channelTitle,
        thumbnailUrl: result.thumbnailUrl || undefined,
        categoryId,
        description: result.description,
      });
      if (!res.duplicate) {
        toast.success(`Saved playlist to ${catName}`);
      }
      setSavedKeys((prev) => new Set(prev).add(itemKey));
    } finally {
      setSavingKey(null);
    }
  };

  const handleOpenChannelResult = (result: YouTubeSearchResult) => {
    const saved = findSavedChannel(result.id, result.url);
    if (saved) {
      navigate(`/channel/${saved.id}`, {
        state: { fromPath: `/search?q=${encodeURIComponent(query)}&mode=youtube`, fromLabel: 'Back to Search' },
      });
      return;
    }
    navigate(`/channel/external/${result.id}`, {
      state: {
        title: result.title,
        avatarUrl: result.thumbnailUrl,
        fromPath: `/search?q=${encodeURIComponent(query)}&mode=youtube`,
        fromLabel: 'Back to Search',
      },
    });
  };

  const handlePlayNow = (result: YouTubeSearchResult) => {
    if (result.type === 'video') {
      const saved = data.videos.find((v) => v.videoId === result.id);
      if (saved) {
        navigate(`/watch/video/${saved.id}`);
        return;
      }
      navigate(`/watch/external-video/${result.id}`, {
        state: {
          title: result.title,
          channelTitle: result.channelTitle,
          channelId: result.channelId,
          thumbnailUrl: result.thumbnailUrl,
          description: result.description,
          durationSeconds: result.durationSeconds,
          durationFormatted: result.durationFormatted,
          viewCount: result.viewCount,
          publishedAt: result.publishedAt,
        },
      });
    } else if (result.type === 'playlist') {
      const saved = data.playlists.find((p) => p.playlistId === result.id);
      if (saved) {
        navigate(`/watch/playlist/${saved.id}`);
        return;
      }
      navigate(`/watch/external-playlist/${result.id}`, {
        state: {
          title: result.title,
          channelTitle: result.channelTitle,
          channelId: result.channelId,
          thumbnailUrl: result.thumbnailUrl,
          description: result.description,
        },
      });
    }
  };

  const totalLocal =
    localResults.videos.length +
    localResults.playlists.length +
    localResults.channels.length +
    localResults.categories.length;

  return (
    <div className="space-y-5 pb-10">
      {/* Header + Query Summary */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {query.trim() ? tf(t.search.titleFor, { query: query.trim() }) : t.search.titleEmpty}
          </h1>
          {!query.trim() && (
            <button
              type="button"
              onClick={focusTopSearchBar}
              className="text-sm font-medium text-rose-500 hover:underline cursor-pointer"
            >
              {t.search.typeInTopBar}
            </button>
          )}
        </div>
        <p className="text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {t.search.subtitle}
        </p>
      </div>

      {/* Left-Aligned Tabs & Compact Filter Controls */}
      <div
        className="flex flex-col gap-3 border-b pb-4"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Animated Tabs (Left-Aligned): YouTube Search & My Library */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex items-center rounded-xl border p-1"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              role="tablist"
              aria-label="Search source tabs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'youtube'}
                onClick={() => handleSwitchMode('youtube')}
                className="relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                style={{ color: mode === 'youtube' ? '#ffffff' : 'var(--text-muted)' }}
              >
                {mode === 'youtube' && (
                  <motion.span
                    layoutId="search-mode-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-rose-600"
                  />
                )}
                <PlayCircle className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{t.search.tabYouTube}</span>
                {mode === 'youtube' && visibleApiResults.length > 0 && (
                  <span className="font-mono-stats relative z-10 rounded-full bg-white/20 px-1.5 py-0.5 text-[11px]">
                    {visibleApiResults.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'local'}
                onClick={() => handleSwitchMode('local')}
                className="relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                style={{ color: mode === 'local' ? 'var(--cta-text)' : 'var(--text-muted)' }}
              >
                {mode === 'local' && (
                  <motion.span
                    layoutId="search-mode-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg"
                    style={{ backgroundColor: 'var(--cta-bg)' }}
                  />
                )}
                <FolderOpen className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{t.search.tabLibrary}</span>
                {query.trim() && (
                  <span className="font-mono-stats relative z-10 rounded-full bg-black/15 dark:bg-white/15 px-1.5 py-0.5 text-[11px]">
                    {totalLocal}
                  </span>
                )}
              </button>
            </div>

            {/* Smart Shared-Mode Daily Counter Pill (Hidden in Personal Mode) */}
            {mode === 'youtube' && resolvedApi.mode === 'shared' && (
              <span
                data-testid="shared-search-quota-pill"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs sm:text-[13px] font-semibold ${
                  sharedQuota.exhausted
                    ? 'border-rose-500/35 bg-rose-500/12 text-rose-500'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-500'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {sharedQuota.remaining === sharedQuota.limit || sharedQuota.remaining === 0
                    ? tf(t.search.quotaRemainingFull, {
                        remaining: sharedQuota.remaining,
                        limit: sharedQuota.limit,
                      })
                    : tf(t.search.quotaRemainingShort, {
                        remaining: sharedQuota.remaining,
                        limit: sharedQuota.limit,
                      })}
                </span>
              </span>
            )}
          </div>

          {mode === 'youtube' && resolvedApi.apiKey && (
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
              <span style={{ color: 'var(--text-muted)' }}>{t.search.saveToSubject}</span>
              <CategorySelectWithCreate
                value={saveCategoryId}
                onChange={setSaveCategoryOverride}
                variant="compact"
                selectAriaLabel="Target subject for saving results"
              />
            </div>
          )}
        </div>

        {mode === 'youtube' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {searchFilters.map(({ key, label, icon: Icon }) => {
                const active = searchType === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleFilterClick(key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-zinc-900 bg-zinc-900/8 text-zinc-950 dark:border-zinc-200 dark:bg-white/12 dark:text-zinc-50'
                        : 'btn-secondary'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}

              {searchType !== 'playlist' && searchType !== 'channel' && (
                <button
                  type="button"
                  onClick={() => setHideShorts((p) => !p)}
                  aria-pressed={hideShorts}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    hideShorts
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                      : 'btn-secondary'
                  }`}
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  {hideShorts
                    ? shortsHiddenCount > 0
                      ? tf(t.search.shortsHiddenCount, { count: shortsHiddenCount })
                      : t.search.shortsHiddenOn
                    : t.search.showingShorts}
                </button>
              )}
            </div>

            {query.trim() && (
              <button
                type="button"
                onClick={() => youtubeService.openExternalSearch(query, searchType)}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.common.openOnYouTube}
                <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mode 1: YouTube Search (In-App) */}
      {mode === 'youtube' && (
        <section className="space-y-4">
          {!resolvedApi.apiKey ? (
            <div className="surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl p-5 sm:p-6">
              <div className="flex items-start gap-3.5">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <KeyRound className="h-5 w-5 text-amber-500" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t.search.noKeyTitle}
                  </h2>
                  <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {t.search.noKeyBody}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  to="/settings?tab=youtube-api"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold"
                >
                  <KeyRound className="h-4 w-4" />
                  {t.search.configureInSettings}
                </Link>
                {query.trim() && (
                  <button
                    type="button"
                    onClick={() => youtubeService.openExternalSearch(query, searchType)}
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-medium cursor-pointer"
                  >
                    {t.common.openOnYouTube}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Shared Mode Daily Quota Exhausted Upgrade Card */}
              {resolvedApi.mode === 'shared' && (quotaBlocked || (sharedQuota.exhausted && visibleApiResults.length === 0 && !apiLoading)) && (
                <div
                  data-testid="quota-exhausted-card"
                  className="surface-card flex flex-col lg:flex-row lg:items-center justify-between gap-5 rounded-2xl border-amber-500/35 p-5 sm:p-6"
                  style={{
                    background:
                      'radial-gradient(circle at 95% 20%, rgba(245, 158, 11, 0.10), transparent 55%), var(--bg-surface)',
                  }}
                >
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/12 text-amber-500">
                      <KeyRound className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {t.search.quotaExhaustedTitle}
                      </h2>
                      <p className="text-[15px] leading-relaxed max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
                        {t.search.quotaExhaustedBody}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <Link
                      to="/settings?tab=youtube-api"
                      className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold"
                    >
                      <KeyRound className="h-4 w-4" />
                      {t.search.addFreeApiKeyBtn}
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        youtubeService.openExternalSearch(query.trim() || 'study lecture', searchType)
                      }
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium cursor-pointer"
                    >
                      {t.search.searchOnYouTubeFallback}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {(visibleApiResults.length > 0 || apiLoading) && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {visibleApiResults.length} result{visibleApiResults.length === 1 ? '' : 's'}
                    </span>
                    {cacheInfo?.fromCache && (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {tf(t.search.cachedLabel, { time: formatRelativeTime(cacheInfo.cachedAt) })}
                        <button
                          type="button"
                          onClick={() => void runApiSearch(query, searchType, true)}
                          className="inline-flex items-center gap-0.5 font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--text-primary)' }}
                          title="Fetch fresh results from YouTube API"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          {t.search.refreshBtn}
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {apiError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-500">
                  <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                  <span>{apiError}</span>
                </div>
              )}

              {apiLoading && <VideoGridSkeleton count={6} />}

              {!apiLoading &&
                visibleApiResults.length === 0 &&
                !apiError &&
                !quotaBlocked &&
                !(resolvedApi.mode === 'shared' && sharedQuota.exhausted) && (
                  <EmptyState
                    icon={PlayCircle}
                    title={apiResults.length > 0 ? 'Only Shorts matched your search' : t.search.emptyPromptTitle}
                    description={
                      apiResults.length > 0
                        ? 'Toggle "Hide Shorts" above to reveal short clips or try another search.'
                        : t.search.emptyPromptDesc
                    }
                    action={
                      !query.trim() ? (
                        <button
                          type="button"
                          onClick={focusTopSearchBar}
                          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
                        >
                          <Search className="h-4 w-4" />
                          {t.search.focusSearchBar}
                        </button>
                      ) : undefined
                    }
                  />
                )}

              {!apiLoading && visibleApiResults.length > 0 && (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
                  {visibleApiResults.map((result) => {
                    const key = `${result.type}-${result.id}`;
                    const alreadyInLibrary =
                      result.type === 'video'
                        ? data.videos.some((v) => v.videoId === result.id)
                        : result.type === 'playlist'
                          ? data.playlists.some((p) => p.playlistId === result.id)
                          : Boolean(findSavedChannel(result.id, result.url));
                    const isSaved = savedKeys.has(key) || alreadyInLibrary;
                    const isSaving = savingKey === key;

                    const savedVideoItem =
                      result.type === 'video'
                        ? data.videos.find((v) => v.videoId === result.id)
                        : undefined;

                    return (
                      <div key={key} className="surface-card-hover group flex flex-col overflow-hidden rounded-xl">
                        {result.type === 'channel' ? (
                          <button
                            type="button"
                            onClick={() => handleOpenChannelResult(result)}
                            className="relative flex aspect-video w-full flex-col items-center justify-center gap-2 border-b p-4 cursor-pointer"
                            style={{
                              background: 'radial-gradient(circle at 50% 40%, rgba(244, 63, 94, 0.14), transparent 65%), var(--bg-canvas)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            {result.thumbnailUrl ? (
                              <img
                                src={result.thumbnailUrl}
                                alt={result.title}
                                loading="lazy"
                                className="h-20 w-20 rounded-full object-cover border-2 shadow-lg transition-transform duration-200 group-hover:scale-105"
                                style={{ borderColor: 'var(--border-strong)' }}
                              />
                            ) : (
                              <div className="flex h-20 w-20 items-center justify-center rounded-full border bg-black/20">
                                <Tv className="h-7 w-7 text-rose-500" />
                              </div>
                            )}
                            <span className="absolute left-2.5 top-2.5 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-100">
                              Channel
                            </span>
                            {result.subscriberCount !== undefined && (
                              <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                {formatSubscriberCount(result.subscriberCount)}
                                {result.videoCount !== undefined
                                  ? ` • ${formatCompactCount(result.videoCount)} videos`
                                  : ''}
                              </span>
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handlePlayNow(result)}
                            className="relative aspect-video w-full overflow-hidden border-b text-left cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-canvas)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            {result.thumbnailUrl && (
                              <img
                                src={result.thumbnailUrl}
                                alt={result.title}
                                loading="lazy"
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                              />
                            )}
                            <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/35">
                              <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-rose-600 text-white opacity-0 shadow-lg transition-all group-hover:scale-100 group-hover:opacity-100">
                                <Play className="h-5 w-5 fill-current ml-0.5" />
                              </span>
                            </div>
                            <span className="absolute left-2.5 top-2.5 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-100 backdrop-blur-xs">
                              {result.type}
                            </span>
                            {result.durationFormatted && (
                              <span className="font-mono-stats absolute right-2 bottom-2 rounded-md bg-black/85 px-1.5 py-0.5 text-[11px] font-medium text-zinc-100">
                                {result.durationFormatted}
                              </span>
                            )}
                          </button>
                        )}

                        <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                          <div>
                            <div className="flex items-center justify-between gap-2 text-xs sm:text-[13px]" style={{ color: 'var(--text-muted)' }}>
                              {result.channelId && result.type !== 'channel' ? (
                                <Link
                                  to={`/channel/external/${result.channelId}`}
                                  state={{
                                    title: result.channelTitle,
                                    fromPath: `/search?q=${encodeURIComponent(query)}&mode=youtube`,
                                    fromLabel: 'Back to Search',
                                  }}
                                  className="truncate font-medium hover:underline"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  {result.channelTitle}
                                </Link>
                              ) : (
                                <span className="truncate font-medium">{result.channelTitle}</span>
                              )}

                              {(result.viewCount !== undefined || result.publishedAt) && (
                                <span className="shrink-0">
                                  {result.viewCount !== undefined
                                    ? `${formatViewCount(result.viewCount)}`
                                    : formatPublishedRelative(result.publishedAt)}
                                </span>
                              )}
                            </div>

                            <h3 className="mt-1.5 line-clamp-2 text-[15px] sm:text-base font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                              {result.title}
                            </h3>

                            {result.description && (
                              <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {result.description}
                              </p>
                            )}
                          </div>

                          <div
                            className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            {result.type === 'channel' ? (
                              <button
                                type="button"
                                onClick={() => handleOpenChannelResult(result)}
                                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                              >
                                <Tv className="h-3 w-3" />
                                {t.search.exploreChannel}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handlePlayNow(result)}
                                className="btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                {t.search.playNow}
                              </button>
                            )}

                            <div className="flex items-center gap-1.5">
                              {result.type === 'video' && (
                                <button
                                  type="button"
                                  disabled={sortedCategories.length === 0}
                                  onClick={() => void handleSaveResult(result, true)}
                                  title={
                                    savedVideoItem?.isWatchLater
                                      ? 'In Watch Later'
                                      : 'Save to Watch Later'
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                                    savedVideoItem?.isWatchLater
                                      ? 'border-amber-500/40 bg-amber-500/12 text-amber-500'
                                      : 'btn-secondary'
                                  }`}
                                >
                                  <Clock className="h-3 w-3" />
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={isSaved || isSaving || sortedCategories.length === 0}
                                onClick={() => void handleSaveResult(result, false)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default ${
                                  isSaved
                                    ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-500'
                                    : 'btn-secondary'
                                }`}
                              >
                                {isSaving ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : isSaved ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <BookmarkPlus className="h-3 w-3" />
                                )}
                                {isSaving
                                  ? t.search.savingBtn
                                  : isSaved
                                    ? t.search.savedBtn
                                    : t.search.saveBtn}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Mode 2: My Library (Local) */}
      {mode === 'local' && (
        <section className="space-y-4">
          {!query.trim() ? (
            <EmptyState
              icon={FolderOpen}
              title={t.search.localEmptyTitle}
              description={t.search.localEmptyDesc}
              action={
                <button
                  type="button"
                  onClick={focusTopSearchBar}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                  {t.search.focusSearchBar}
                </button>
              }
            />
          ) : totalLocal === 0 ? (
            <EmptyState
              icon={Search}
              title={tf(t.search.localNoMatchTitle, { query: query.trim() })}
              description={t.search.localNoMatchDesc}
              action={
                <button
                  type="button"
                  onClick={() => handleSwitchMode('youtube')}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  {tf(t.search.searchYouTubeFor, { query: query.trim() })}
                </button>
              }
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <span style={{ color: 'var(--text-secondary)' }}>
                  Found <strong>{totalLocal}</strong> match{totalLocal === 1 ? '' : 'es'} in your library
                </span>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('youtube')}
                  className="inline-flex items-center gap-1.5 font-semibold text-rose-500 hover:underline cursor-pointer"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Also search YouTube for &ldquo;{query.trim()}&rdquo;
                </button>
              </div>

              <div className="surface-card rounded-2xl divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {localResults.categories.map((cat) => {
                  const counts = getCategoryCounts(cat.id);
                  return (
                    <Link
                      key={`cat-${cat.id}`}
                      to={`/category/${cat.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <FolderKanban className="h-4.5 w-4.5 shrink-0 text-violet-500" />
                        <span className="truncate text-sm sm:text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {cat.name}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs sm:text-[13px]" style={{ color: 'var(--text-muted)' }}>
                        Category • {counts.total} items
                      </span>
                    </Link>
                  );
                })}
                {localResults.playlists.map((p) => (
                  <Link
                    key={`pl-${p.id}`}
                    to={`/watch/playlist/${p.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <ListVideo className="h-4.5 w-4.5 shrink-0 text-rose-500" />
                      <span className="truncate text-sm sm:text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {p.title}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs sm:text-[13px]" style={{ color: 'var(--text-muted)' }}>
                      {getCategoryById(p.categoryId)?.name ?? 'Playlist'}
                    </span>
                  </Link>
                ))}
                {localResults.videos.map((v) => (
                  <Link
                    key={`vid-${v.id}`}
                    to={`/watch/video/${v.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <PlaySquare className="h-4.5 w-4.5 shrink-0 text-emerald-500" />
                      <span className="truncate text-sm sm:text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {v.title}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs sm:text-[13px]" style={{ color: 'var(--text-muted)' }}>
                      {getCategoryById(v.categoryId)?.name ?? 'Video'}
                    </span>
                  </Link>
                ))}
                {localResults.channels.map((c) => (
                  <Link
                    key={`ch-${c.id}`}
                    to={`/channel/${c.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Radio className="h-4.5 w-4.5 shrink-0 text-amber-500" />
                      <span className="truncate text-sm sm:text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {c.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs sm:text-[13px]" style={{ color: 'var(--text-muted)' }}>
                      Explore Channel
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
