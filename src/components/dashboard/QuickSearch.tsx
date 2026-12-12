import {
  ArrowRight,
  ExternalLink,
  FolderOpen,
  ListVideo,
  PlayCircle,
  PlaySquare,
  Radio,
  Search,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLearning } from '../../context/LearningContext';
import { youtubeService } from '../../services/youtubeService';

type SearchScope = 'local' | 'youtube';

export function QuickSearch() {
  const { data, resolvedApi, getCategoryById } = useLearning();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('local');
  const navigate = useNavigate();

  const localMatches = useMemo(() => {
    if (scope !== 'local') return null;
    const q = query.trim().toLowerCase();
    if (!q) return null;

    const videos = data.videos
      .filter(
        (v) =>
          v.title.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          (v.channelTitle ?? '').toLowerCase().includes(q)
      )
      .slice(0, 4);

    const playlists = data.playlists
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.channelTitle ?? '').toLowerCase().includes(q)
      )
      .slice(0, 4);

    const channels = data.channels
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q)
      )
      .slice(0, 3);

    return {
      videos,
      playlists,
      channels,
      total: videos.length + playlists.length + channels.length,
    };
  }, [query, scope, data.videos, data.playlists, data.channels]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    navigate(`/search?q=${encodeURIComponent(trimmed)}&mode=${scope}`);
  };

  return (
    <section data-tour="search" className="relative space-y-2.5">
      <div className="surface-card rounded-xl p-2 sm:p-2.5 shadow-sm">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {/* Segmented Scope Toggle */}
          <div
            className="inline-flex shrink-0 items-center rounded-lg border p-0.5"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
            role="tablist"
            aria-label="Search scope"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'local'}
              onClick={() => setScope('local')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                scope === 'local'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-xs'
                  : 'hover:opacity-80'
              }`}
              style={scope === 'local' ? undefined : { color: 'var(--text-muted)' }}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              My Library
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'youtube'}
              onClick={() => setScope('youtube')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                scope === 'youtube'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'hover:opacity-80'
              }`}
              style={scope === 'youtube' ? undefined : { color: 'var(--text-muted)' }}
            >
              <PlayCircle className="h-3.5 w-3.5" />
              YouTube Search
            </button>
          </div>

          <div className="relative flex-1 flex items-center">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              id="global-quick-search"
              name="quickSearch"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                scope === 'local'
                  ? 'Search saved videos, playlists, or channels... (Ctrl+K)'
                  : resolvedApi.apiKey
                    ? 'Search YouTube inside dashboard & press Enter...'
                    : 'Enter a topic to search YouTube...'
              }
              className="w-full bg-transparent pl-9 pr-14 py-1.5 text-sm focus:outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            <kbd
              className="font-mono-stats pointer-events-none absolute right-2 hidden md:inline-block rounded border px-1.5 py-0.5 text-[10px]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              ⌘K
            </kbd>
          </div>

          <button
            type="submit"
            disabled={!query.trim()}
            className="btn-primary inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>{scope === 'youtube' ? 'Search YouTube' : 'Search'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>

      {/* Instant local search results dropdown */}
      {localMatches && (
        <div className="surface-card rounded-xl p-3 shadow-lg space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              My Library Matches ({localMatches.total})
            </span>
            <button
              type="button"
              onClick={() => navigate(`/search?q=${encodeURIComponent(query.trim())}&mode=youtube`)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-500 hover:underline cursor-pointer"
            >
              Search &ldquo;{query.trim()}&rdquo; on YouTube
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {localMatches.total === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>No saved items match &ldquo;{query.trim()}&rdquo;.</span>
              <button
                type="button"
                onClick={() => youtubeService.openExternalSearch(query, 'all')}
                className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Open on YouTube
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div className="grid gap-1">
              {localMatches.playlists.map((p) => (
                <Link
                  key={p.id}
                  to={`/watch/playlist/${p.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ListVideo className="h-4 w-4 shrink-0 text-rose-500" />
                    <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                      {p.title}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {getCategoryById(p.categoryId)?.name ?? 'Playlist'}
                  </span>
                </Link>
              ))}

              {localMatches.videos.map((v) => (
                <Link
                  key={v.id}
                  to={`/watch/video/${v.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <PlaySquare className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                      {v.title}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {getCategoryById(v.categoryId)?.name ?? 'Video'}
                  </span>
                </Link>
              ))}

              {localMatches.channels.map((c) => (
                <a
                  key={c.id}
                  href={c.channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Radio className="h-4 w-4 shrink-0 text-amber-500" />
                    <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                      {c.name}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    Channel
                    <ExternalLink className="h-3 w-3" />
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
