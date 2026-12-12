import { CheckCircle2, Clock, Heart, Pencil, Play, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Category, Video } from '../../types';
import { formatRelativeTime } from '../../utils/format';
import { getVideoThumbnailUrl } from '../../utils/youtubeUrlParser';

interface VideoCardProps {
  video: Video;
  category?: Category;
  onEdit?: (video: Video) => void;
  onDelete?: (video: Video) => void;
  onToggleFavorite?: (id: string) => void;
  onToggleWatchLater?: (id: string) => void;
  onToggleCompleted?: (id: string) => void;
}

export function VideoCard({
  video,
  category,
  onEdit,
  onDelete,
  onToggleFavorite,
  onToggleWatchLater,
  onToggleCompleted,
}: VideoCardProps) {
  return (
    <div className="surface-card-hover group flex flex-col overflow-hidden rounded-xl hover:-translate-y-0.5">
      <Link
        to={`/watch/video/${video.id}`}
        className="relative aspect-video w-full overflow-hidden border-b"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <img
          src={getVideoThumbnailUrl(video.videoId)}
          alt={video.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
          <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-rose-600 text-white opacity-0 shadow-lg transition-all group-hover:scale-100 group-hover:opacity-100">
            <Play className="h-5 w-5 fill-current ml-0.5" />
          </span>
        </div>

        {video.completed && (
          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            <CheckCircle2 className="h-3 w-3" />
            Completed
          </span>
        )}

        {video.durationFormatted && (
          <span className="font-mono-stats absolute right-2.5 bottom-2.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-zinc-100 backdrop-blur-xs">
            {video.durationFormatted}
          </span>
        )}
      </Link>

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
            {video.channelTitle && (
              <span className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {video.channelTitle}
              </span>
            )}
          </div>
          <Link to={`/watch/video/${video.id}`}>
            <h3
              className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug transition-colors group-hover:text-rose-500"
              style={{ color: 'var(--text-primary)' }}
            >
              {video.title}
            </h3>
          </Link>
          {video.description && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {video.description}
            </p>
          )}
        </div>

        <div
          className="mt-4 flex items-center justify-between gap-2 pt-3 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
            {video.lastAccessedAt
              ? `Opened ${formatRelativeTime(video.lastAccessedAt)}`
              : `Added ${formatRelativeTime(video.createdAt)}`}
          </span>

          <div className="flex items-center gap-0.5 shrink-0">
            <Link
              to={`/watch/video/${video.id}`}
              className="btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold mr-1"
            >
              <Play className="h-3 w-3 fill-current" />
              Play
            </Link>
            {onToggleCompleted && (
              <button
                type="button"
                onClick={() => onToggleCompleted(video.id)}
                title={video.completed ? 'Mark as incomplete' : 'Mark as completed'}
                aria-label={video.completed ? 'Mark as incomplete' : 'Mark as completed'}
                className={`rounded-md p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                  video.completed ? 'text-emerald-500' : ''
                }`}
                style={video.completed ? undefined : { color: 'var(--text-muted)' }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
              </button>
            )}
            {onToggleWatchLater && (
              <button
                type="button"
                onClick={() => onToggleWatchLater(video.id)}
                title={video.isWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later'}
                aria-label={video.isWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later'}
                className={`rounded-md p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                  video.isWatchLater ? 'text-amber-500' : ''
                }`}
                style={video.isWatchLater ? undefined : { color: 'var(--text-muted)' }}
              >
                <Clock className="h-3.5 w-3.5" />
              </button>
            )}
            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(video.id)}
                title={video.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                aria-label={video.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                className={`rounded-md p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                  video.isFavorite ? 'text-rose-500' : ''
                }`}
                style={video.isFavorite ? undefined : { color: 'var(--text-muted)' }}
              >
                <Heart className={`h-3.5 w-3.5 ${video.isFavorite ? 'fill-current' : ''}`} />
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(video)}
                title="Edit video"
                aria-label={`Edit ${video.title}`}
                className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(video)}
                title="Delete video"
                aria-label={`Delete ${video.title}`}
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
  );
}
