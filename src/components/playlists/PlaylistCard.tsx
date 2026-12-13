import { CheckCircle2, ExternalLink, Heart, ListVideo, Pencil, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLearning } from '../../context/LearningContext';
import type { Category, Playlist } from '../../types';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { formatRelativeTime, formatTotalDuration } from '../../utils/format';
import { getYouTubePlaylistUrl } from '../../utils/youtubeUrlParser';
import { ActionMenu, type ActionMenuItem } from '../common/ActionMenu';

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
  const { data, resolvedApi, syncPlaylistById } = useLearning();
  const [syncing, setSyncing] = useState(false);

  const items = playlist.items ?? [];
  const totalCount = items.length || playlist.videoCount || 0;
  const completedCount = items.filter((i) => i.completed).length;
  const progressPercent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
  const totalDurationSec = items.reduce((acc, item) => acc + (item.durationSeconds || 0), 0);
  const isCompletedCourse = items.length > 0 && progressPercent === 100;
  const accent = getCategoryAccent(category?.accent, category?.id, category?.order ?? 0);

  const matchedSavedChannel = playlist.channelTitle
    ? data.channels.find((c) => c.name.toLowerCase() === playlist.channelTitle!.toLowerCase())
    : undefined;

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncPlaylistById(playlist.id);
    } finally {
      setSyncing(false);
    }
  };

  const menuItems: ActionMenuItem[] = [];
  if (resolvedApi.available) {
    menuItems.push({
      label: syncing ? 'Syncing videos...' : 'Sync / Refresh Playlist',
      icon: RefreshCw,
      disabled: syncing,
      onClick: () => void handleSync(),
    });
  }
  if (onToggleFavorite) {
    menuItems.push({
      label: playlist.isFavorite ? 'Remove Favorite' : 'Add to Favorites',
      icon: Heart,
      active: playlist.isFavorite,
      onClick: () => onToggleFavorite(playlist.id),
    });
  }
  menuItems.push({
    label: 'Open on YouTube',
    icon: ExternalLink,
    onClick: () =>
      window.open(getYouTubePlaylistUrl(playlist.playlistId), '_blank', 'noopener,noreferrer'),
  });
  if (onEdit) {
    menuItems.push({
      label: 'Edit playlist',
      icon: Pencil,
      onClick: () => onEdit(playlist),
    });
  }
  if (onDelete) {
    menuItems.push({
      label: 'Remove playlist',
      icon: Trash2,
      danger: true,
      onClick: () => onDelete(playlist),
    });
  }

  return (
    <div className="group flex flex-col pt-2">
      {/* YouTube-Style Stacked Playlist Visual Layers */}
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

      <div className="surface-card-hover flex flex-1 flex-col rounded-xl hover:-translate-y-0.5">
        {/* Thumbnail */}
        <Link
          to={`/watch/playlist/${playlist.id}`}
          className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-t-xl border-b"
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

          {isCompletedCourse && (
            <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-emerald-600/92 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
              <CheckCircle2 className="h-3 w-3" />
              Completed
            </span>
          )}

          <span className="font-mono-stats absolute right-2 bottom-2 inline-flex items-center gap-1.5 rounded bg-black/85 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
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
                  className="inline-flex items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[10px] font-medium hover:opacity-85"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${accent.dotColor}`} />
                  {category.name}
                </Link>
              ) : (
                <span />
              )}
              {playlist.channelTitle &&
                (matchedSavedChannel ? (
                  <Link
                    to={`/channel/${matchedSavedChannel.id}`}
                    className="truncate text-[13px] font-medium hover:underline"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {playlist.channelTitle}
                  </Link>
                ) : (
                  <span className="truncate text-[13px]" style={{ color: 'var(--text-muted)' }}>
                    {playlist.channelTitle}
                  </span>
                ))}
            </div>

            <Link to={`/watch/playlist/${playlist.id}`}>
              <h3
                className="mt-2 line-clamp-2 text-[15px] sm:text-base font-semibold leading-snug transition-colors group-hover:text-rose-500"
                style={{ color: 'var(--text-primary)' }}
              >
                {playlist.title}
              </h3>
            </Link>

            {playlist.description && (
              <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {playlist.description}
              </p>
            )}
          </div>

          <div className="mt-4 space-y-3">
            {items.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: 'var(--text-muted)' }}>Course Progress</span>
                  <span
                    className={`font-mono-stats ${isCompletedCourse ? 'font-semibold text-emerald-500' : ''}`}
                    style={isCompletedCourse ? undefined : { color: 'var(--text-secondary)' }}
                  >
                    {completedCount}/{items.length} ({progressPercent}%)
                  </span>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full"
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

              <div className="flex items-center gap-0.5 shrink-0">
                <Link
                  to={`/watch/playlist/${playlist.id}`}
                  className="btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold mr-1"
                >
                  <Play className="h-3 w-3 fill-current" />
                  {playlist.lastWatchedVideoId ? 'Resume' : 'Play'}
                </Link>
                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(playlist.id)}
                    title={playlist.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    aria-label={playlist.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    className={`rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                      playlist.isFavorite ? 'text-rose-500' : ''
                    }`}
                    style={playlist.isFavorite ? undefined : { color: 'var(--text-muted)' }}
                  >
                    <Heart className={`h-3.5 w-3.5 ${playlist.isFavorite ? 'fill-current' : ''}`} />
                  </button>
                )}
                <ActionMenu items={menuItems} ariaLabel={`Actions for ${playlist.title}`} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
