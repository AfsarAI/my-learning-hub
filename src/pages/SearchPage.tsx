import {
  AlertCircle,
  BookmarkPlus,
  Check,
  ExternalLink,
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
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { EmptyState } from '../components/common/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useLearning } from '../context/LearningContext';
import { fetchPlaylistWithItems } from '../services/youtubeApiService';
import { searchYouTubeApi } from '../services/youtubeSearchService';
import { youtubeService } from '../services/youtubeService';
import type { YouTubeSearchResult, YouTubeSearchType } from '../types';
import { formatRelativeTime, formatShortDate } from '../utils/format';

type SearchMode = 'youtube' | 'local';

const SEARCH_FILTERS: { key: YouTubeSearchType; label: string; icon: typeof Layers }[] = [
  { key: 'all', label: 'All', icon: Layers },
  { key: 'video', label: 'Videos', icon: PlaySquare },
  { key: 'playlist', label: 'Playlists', icon: ListVideo },
  { key: 'channel', label: 'Channels', icon: Radio },
];

export function SearchPage() {
  const { user } = useAuth();
  const {
    data,
    sortedCategories,
    resolvedApi,
    getCategoryById,
    addVideo,
    addPlaylist,
    addChannel,
  } = useLearning();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialQuery = searchParams.get('q') ?? '';
  const initialMode: SearchMode =
    searchParams.get('mode') === 'local' ? 'local' : 'youtube';

  const [query, setQuery] = useState(initialQuery);
  const [mode, setMode] = useState<SearchMode>(initialMode);
  const [searchType, setSearchType] = useState<YouTubeSearchType>('all');
  const [saveCategoryId, setSaveCategoryId] = useState(sortedCategories[0]?.id ?? '');

  // YouTube Data API v3 state
  const [apiResults, setApiResults] = useState<YouTubeSearchResult[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [cacheInfo, setCacheInfo] = useState<{ fromCache: boolean; cachedAt?: string } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!saveCategoryId && sortedCategories[0]?.id) {
      setSaveCategoryId(sortedCategories[0].id);
    }
  }, [sortedCategories, saveCategoryId]);

  const runApiSearch = useCallback(
    async (term: string, filterType: YouTubeSearchType, bypassCache = false) => {
      if (!resolvedApi.apiKey || !term.trim()) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setApiLoading(true);
      setApiError(null);

      try {
        const output = await searchYouTubeApi({
          apiKey: resolvedApi.apiKey,
          query: term.trim(),
          type: filterType,
          maxResults: 15,
          bypassCache,
          cacheScope: user?.sub ?? 'guest',
          signal: controller.signal,
        });
        setApiResults(output.results);
        setCacheInfo({ fromCache: output.fromCache, cachedAt: output.cachedAt });
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setApiResults([]);
        setCacheInfo(null);
        setApiError(err instanceof Error ? err.message : 'Failed to search YouTube API.');
      } finally {
        setApiLoading(false);
      }
    },
    [resolvedApi.apiKey, user?.sub]
  );

  // Trigger initial search ONLY if navigated here with `?q=...&mode=youtube`
  const didRunInitialRef = useRef(false);
  useEffect(() => {
    if (didRunInitialRef.current) return;
    if (initialQuery.trim() && initialMode === 'youtube' && resolvedApi.apiKey) {
      didRunInitialRef.current = true;
      void runApiSearch(initialQuery, searchType);
    }
  }, [initialQuery, initialMode, resolvedApi.apiKey, searchType, runApiSearch]);

  const localResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { videos: [], playlists: [], channels: [] };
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
        (c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
      ),
    };
  }, [query, data.videos, data.playlists, data.channels]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearchParams({ q: trimmed, mode });
    if (mode === 'youtube' && resolvedApi.apiKey) {
      void runApiSearch(trimmed, searchType);
    }
  };

  const handleFilterClick = (nextType: YouTubeSearchType) => {
    setSearchType(nextType);
    if (mode === 'youtube' && resolvedApi.apiKey && query.trim()) {
      void runApiSearch(query.trim(), nextType);
    }
  };

  const handleSaveResult = async (result: YouTubeSearchResult) => {
    const categoryId = saveCategoryId || sortedCategories[0]?.id;
    if (!categoryId) {
      toast.error('Please create a category first.');
      return;
    }

    const itemKey = `${result.type}-${result.id}`;
    const catName = getCategoryById(categoryId)?.name ?? 'category';

    if (result.type === 'video') {
      const res = addVideo({
        videoId: result.id,
        title: result.title,
        channelTitle: result.channelTitle,
        categoryId,
        description: result.description,
      });
      if (res.duplicate) {
        toast.info('Video is already saved in your library');
      } else {
        toast.success(`Saved to ${catName}`);
      }
      setSavedKeys((prev) => new Set(prev).add(itemKey));
      return;
    }

    if (result.type === 'channel') {
      const res = addChannel({
        name: result.title,
        channelUrl: result.url,
        categoryId,
        description: result.description,
      });
      if (res.duplicate) {
        toast.info('Channel is already saved in your library');
      } else {
        toast.success(`Saved channel to ${catName}`);
      }
      setSavedKeys((prev) => new Set(prev).add(itemKey));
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
          thumbnailUrl: result.thumbnailUrl,
          description: result.description,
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
          thumbnailUrl: result.thumbnailUrl,
          description: result.description,
        },
      });
    }
  };

  const totalLocal =
    localResults.videos.length + localResults.playlists.length + localResults.channels.length;

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Search
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Search your saved library or search YouTube directly inside My Learning Hub — zero Shorts or homepage noise.
          </p>
        </div>

        {/* Segmented Toggle: My Library vs YouTube Search */}
        <div
          className="inline-flex items-center rounded-xl border p-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'local'}
            onClick={() => setMode('local')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mode === 'local'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'hover:opacity-80'
            }`}
            style={mode === 'local' ? undefined : { color: 'var(--text-muted)' }}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            My Library (Local)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'youtube'}
            onClick={() => setMode('youtube')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mode === 'youtube' ? 'bg-rose-600 text-white' : 'hover:opacity-80'
            }`}
            style={mode === 'youtube' ? undefined : { color: 'var(--text-muted)' }}
          >
            <PlayCircle className="h-3.5 w-3.5" />
            YouTube Search (In-App)
          </button>
        </div>
      </div>

      {/* Search Form */}
      <div className="surface-card rounded-xl p-5 space-y-4">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                id="global-quick-search"
                name="searchQuery"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  mode === 'youtube'
                    ? 'Search YouTube (e.g., Java Collections Framework, PostgreSQL Indexing)...'
                    : 'Filter your saved videos, playlists, and channels...'
                }
                autoFocus
                className="input-field w-full rounded-xl pl-10 pr-4 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={!query.trim() || apiLoading}
              className="btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {apiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>{mode === 'youtube' ? 'Search YouTube' : 'Search Library'}</span>
            </button>
          </div>

          {mode === 'youtube' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {SEARCH_FILTERS.map(({ key, label, icon: Icon }) => {
                  const active = searchType === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleFilterClick(key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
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
              </div>

              <button
                type="button"
                disabled={!query.trim()}
                onClick={() => youtubeService.openExternalSearch(query, searchType)}
                className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                style={{ color: 'var(--text-muted)' }}
              >
                Open on YouTube
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Mode 1: YouTube Search (In-App) */}
      {mode === 'youtube' && (
        <section className="space-y-4">
          {!resolvedApi.apiKey ? (
            <div className="surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl p-5">
              <div className="flex items-start gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <KeyRound className="h-4 w-4 text-amber-500" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Connect YouTube Data API v3 for In-App Search & Playlist Sync
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Add your key in Settings (or set <code className="font-mono-stats px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">VITE_YOUTUBE_API_KEY</code> in <code className="font-mono-stats">.env.local</code>) to search videos, playlists, and channels directly here without leaving the dashboard.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  to="/settings"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Configure in Settings
                </Link>
                {query.trim() && (
                  <button
                    type="button"
                    onClick={() => youtubeService.openExternalSearch(query, searchType)}
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    Open on YouTube
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Target category bar & cache indicator */}
              {(apiResults.length > 0 || apiLoading) && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {apiResults.length} result{apiResults.length === 1 ? '' : 's'}
                    </span>
                    {cacheInfo?.fromCache && (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Cached {formatRelativeTime(cacheInfo.cachedAt)}
                        <button
                          type="button"
                          onClick={() => void runApiSearch(query, searchType, true)}
                          className="inline-flex items-center gap-0.5 font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--text-primary)' }}
                          title="Fetch fresh results from YouTube API"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          Refresh
                        </button>
                      </span>
                    )}
                  </div>

                  {sortedCategories.length > 0 && (
                    <div className="flex items-center gap-2 text-xs">
                      <span style={{ color: 'var(--text-muted)' }}>Save to category:</span>
                      <select
                        value={saveCategoryId}
                        onChange={(e) => setSaveCategoryId(e.target.value)}
                        className="input-field rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        {sortedCategories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {apiError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-500">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{apiError}</span>
                </div>
              )}

              {apiLoading && (
                <div className="surface-card flex items-center justify-center gap-2.5 rounded-xl p-12 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
                  Searching YouTube Data API v3...
                </div>
              )}

              {!apiLoading && apiResults.length === 0 && !apiError && (
                <EmptyState
                  icon={PlayCircle}
                  title="Ready for focused YouTube search"
                  description="Type a topic above and press Enter (or click Search YouTube). Searches run only on submit to protect your daily API quota."
                />
              )}

              {!apiLoading && apiResults.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {apiResults.map((result) => {
                    const key = `${result.type}-${result.id}`;
                    const isSaved = savedKeys.has(key);
                    const isSaving = savingKey === key;

                    return (
                      <div key={key} className="surface-card-hover flex flex-col overflow-hidden rounded-xl">
                        <div
                          className="relative aspect-video w-full overflow-hidden border-b flex items-center justify-center"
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
                              className={`h-full w-full ${
                                result.type === 'channel' ? 'object-contain p-4' : 'object-cover'
                              }`}
                            />
                          )}
                          <span className="absolute left-2.5 top-2.5 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-100 backdrop-blur-xs">
                            {result.type}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              <span className="truncate font-medium">{result.channelTitle}</span>
                              {result.publishedAt && (
                                <span className="shrink-0">{formatShortDate(result.publishedAt)}</span>
                              )}
                            </div>
                            <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                              {result.title}
                            </h3>
                            {result.description && (
                              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {result.description}
                              </p>
                            )}
                          </div>

                          <div
                            className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            {result.type === 'channel' ? (
                              <a
                                href={result.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium"
                              >
                                View Channel
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handlePlayNow(result)}
                                className="btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                Play Now
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isSaved || isSaving || sortedCategories.length === 0}
                              onClick={() => void handleSaveResult(result)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-default ${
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
                              {isSaving ? 'Saving...' : isSaved ? 'Saved' : '+ Save to Category'}
                            </button>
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
        <section className="space-y-3">
          {!query.trim() ? (
            <EmptyState
              icon={FolderOpen}
              title="Search your local library"
              description="Type keywords above to filter your saved playlists, videos, and channels stored in this browser."
            />
          ) : totalLocal === 0 ? (
            <EmptyState
              icon={Search}
              title={`No saved items match "${query.trim()}"`}
              description="Switch to 'YouTube Search (In-App)' above to find new educational playlists or videos."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setMode('youtube');
                    if (resolvedApi.apiKey) {
                      void runApiSearch(query, searchType);
                    }
                  }}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Search YouTube for &ldquo;{query.trim()}&rdquo;
                </button>
              }
            />
          ) : (
            <div className="surface-card rounded-xl divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {localResults.playlists.map((p) => (
                <Link
                  key={`pl-${p.id}`}
                  to={`/watch/playlist/${p.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ListVideo className="h-4 w-4 shrink-0 text-rose-500" />
                    <span className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      {p.title}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {getCategoryById(p.categoryId)?.name ?? 'Playlist'}
                  </span>
                </Link>
              ))}
              {localResults.videos.map((v) => (
                <Link
                  key={`vid-${v.id}`}
                  to={`/watch/video/${v.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <PlaySquare className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      {v.title}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {getCategoryById(v.categoryId)?.name ?? 'Video'}
                  </span>
                </Link>
              ))}
              {localResults.channels.map((c) => (
                <a
                  key={`ch-${c.id}`}
                  href={c.channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Radio className="h-4 w-4 shrink-0 text-amber-500" />
                    <span className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      {c.name}
                    </span>
                  </span>
                  <span className="shrink-0 inline-flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    Channel
                    <ExternalLink className="h-3 w-3" />
                  </span>
                </a>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
