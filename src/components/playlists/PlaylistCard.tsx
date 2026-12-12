import { Heart, ListVideo, Pencil, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLearning } from '../../context/LearningContext';
import type { Category, Playlist } from '../../types';
import { formatRelativeTime, formatTotalDuration } from '../../utils/format';

interface PlaylistCardProps {
  playlist: Playlist;
  category?: Category;
  onEdit?: (playlist: Playlist) => void;
  onDelete?: (playlist: Playlist) => void;
  onToggleFavorite?: (id: string) => void;
}

export function PlaylistCard({
  playlist,
  category,
  onEdit,
  onDelete,
  onToggleFavorite,
}: PlaylistCardProps) {
  const { resolvedApi, syncPlaylistById } = useLearning();
  const [syncing, setSyncing] = useState(false);

  const items = playlist.items ?? [];
  const totalCount = items.length || playlist.videoCount || 0;
  const completedCount = items.filter((i) => i.completed).length;
  const progressPercent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
  const totalDurationSec = items.reduce((acc, item) => acc + (item.durationSeconds || 0), 0);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncPlaylistById(playlist.id);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="surface-card-hover group flex flex-col overflow-hidden rounded-xl hover:-translate-y-0.5">
      {/* Thumbnail */}
      <Link
        to={`/watch/playlist/${playlist.id}`}
        className="relative flex aspect-video w-full items-center justify-center overflow-hidden border-b"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {playlist.thumbnailUrl ? (
          <img
            src={playlist.thumbnailUrl}
            alt={playlist.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-center px-4">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl border"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              <ListVideo className="h-5 w-5" />
            </div>
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              YouTube Playlist
            </span>
          </div>
        )}

        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
          <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-rose-600 text-white opacity-0 shadow-lg transition-all group-hover:scale-100 group-hover:opacity-100">
            <Play className="h-5 w-5 fill-current ml-0.5" />
          </span>
        </div>

        <span className="font-mono-stats absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-md bg-black/80 px-2 py-0.5 text-[11px] font-medium text-zinc-100 backdrop-blur-xs">
          <ListVideo className="h-3 w-3 text-rose-400" />
          {totalCount > 0 ? `${totalCount} videos` : 'Playlist'}
          {totalDurationSec > 0 && ` • ${formatTotalDuration(totalDurationSec)}`}
        </span>
      </Link>

      {/* Content */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            {category ? (
              <Link
                to={`/category/${category.id}`}
                className="truncate text-[11px] font-medium hover:underline"
                style={{ color: 'var(--text-muted)' }}
              >
                {category.name}
              </Link>
            ) : (
              <span />
            )}
            {playlist.channelTitle && (
              <span className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {playlist.channelTitle}
              </span>
            )}
          </div>

          <Link to={`/watch/playlist/${playlist.id}`}>
            <h3
              className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug transition-colors group-hover:text-rose-500"
              style={{ color: 'var(--text-primary)' }}
            >
              {playlist.title}
            </h3>
          </Link>

          {playlist.description && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {playlist.description}
            </p>
          )}
        </div>

        <div className="mt-4 space-y-3">
          {items.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--text-muted)' }}>Course Progress</span>
                <span className="font-mono-stats" style={{ color: 'var(--text-secondary)' }}>
                  {completedCount}/{items.length} ({progressPercent}%)
                </span>
              </div>
              <div
                className="h-1 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-canvas)' }}
              >
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          <div
            className="flex items-center justify-between gap-2 pt-3 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {playlist.lastAccessedAt
                ? `Opened ${formatRelativeTime(playlist.lastAccessedAt)}`
                : `Added ${formatRelativeTime(playlist.createdAt)}`}
            </span>

            <div className="flex items-center gap-1 shrink-0">
              <Link
                to={`/watch/playlist/${playlist.id}`}
                className="btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold"
              >
                <Play className="h-3 w-3 fill-current" />
                {playlist.lastWatchedVideoId ? 'Resume' : 'Play'}
              </Link>
              {resolvedApi.apiKey && (
                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing}
                  title="Sync / Refresh playlist videos"
                  aria-label={`Sync ${playlist.title}`}
                  className="rounded-md p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-emerald-500' : ''}`} />
                </button>
              )}
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(playlist.id)}
                  title={playlist.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-label={playlist.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  className={`rounded-md p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                    playlist.isFavorite ? 'text-rose-500' : ''
                  }`}
                  style={playlist.isFavorite ? undefined : { color: 'var(--text-muted)' }}
                >
                  <Heart className={`h-3.5 w-3.5 ${playlist.isFavorite ? 'fill-current' : ''}`} />
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(playlist)}
                  title="Edit playlist"
                  aria-label={`Edit ${playlist.title}`}
                  className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(playlist)}
                  title="Remove playlist"
                  aria-label={`Remove ${playlist.title}`}
                  className="rounded-md p-1.5 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
