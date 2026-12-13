import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  Tv,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useLearning } from '../../context/LearningContext';
import type { Category, Video } from '../../types';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { formatPublishedRelative, formatRelativeTime, formatViewCount } from '../../utils/format';
import { getVideoThumbnailUrl, getYouTubeVideoUrl } from '../../utils/youtubeUrlParser';
import { ActionMenu, type ActionMenuItem } from '../common/ActionMenu';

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
  const { data, resolvedApi, findSavedChannel, syncVideoById } = useLearning();
  const [syncing, setSyncing] = useState(false);

  const accent = getCategoryAccent(category?.accent, category?.id, category?.order ?? 0);

  const matchedSavedChannel =
    (video.channelId ? findSavedChannel(video.channelId) : undefined) ||
    (video.channelTitle
      ? data.channels.find((c) => c.name.toLowerCase() === video.channelTitle!.toLowerCase())
      : undefined);

  const channelLink = matchedSavedChannel
    ? `/channel/${matchedSavedChannel.id}`
    : video.channelId
      ? `/channel/external/${video.channelId}`
      : null;

  const handleSyncVideo = async () => {
    if (!resolvedApi.available) {
      toast.info('Add a YouTube Data API v3 key in Settings to sync metadata.');
      return;
    }
    setSyncing(true);
    try {
      await syncVideoById(video.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to sync video metadata');
    } finally {
      setSyncing(false);
    }
  };

  const menuItems: ActionMenuItem[] = [];
  if (onToggleCompleted) {
    menuItems.push({
      label: video.completed ? 'Mark as incomplete' : 'Mark as completed',
      icon: CheckCircle2,
      active: Boolean(video.completed),
      onClick: () => onToggleCompleted(video.id),
    });
  }
  if (onToggleWatchLater) {
    menuItems.push({
      label: video.isWatchLater ? 'Remove Watch Later' : 'Save to Watch Later',
      icon: Clock,
      active: video.isWatchLater,
      onClick: () => onToggleWatchLater(video.id),
    });
  }
  if (onToggleFavorite) {
    menuItems.push({
      label: video.isFavorite ? 'Remove Favorite' : 'Add to Favorites',
      icon: Heart,
      active: video.isFavorite,
      onClick: () => onToggleFavorite(video.id),
    });
  }
  if (resolvedApi.available) {
    menuItems.push({
      label: syncing ? 'Syncing metadata...' : 'Sync Metadata',
      icon: RefreshCw,
      disabled: syncing,
      onClick: () => void handleSyncVideo(),
    });
  }
  menuItems.push({
    label: 'Open on YouTube',
    icon: ExternalLink,
    onClick: () => window.open(getYouTubeVideoUrl(video.videoId), '_blank', 'noopener,noreferrer'),
  });
  if (onEdit) {
    menuItems.push({
      label: 'Edit details',
      icon: Pencil,
      onClick: () => onEdit(video),
    });
  }
  if (onDelete) {
    menuItems.push({
      label: 'Delete video',
      icon: Trash2,
      danger: true,
      onClick: () => onDelete(video),
    });
  }

  const metaBits = [
    video.viewCount !== undefined ? formatViewCount(video.viewCount) : null,
    video.publishedAt ? formatPublishedRelative(video.publishedAt) : null,
  ].filter(Boolean);

  return (
    <div className="surface-card-hover group flex flex-col rounded-xl hover:-translate-y-0.5">
      {/* 16:9 YouTube Thumbnail */}
      <Link
        to={`/watch/video/${video.id}`}
        className="relative aspect-video w-full overflow-hidden rounded-t-xl border-b"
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
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/35">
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
          <span className="font-mono-stats absolute right-2 bottom-2 rounded bg-black/85 px-1.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
            {video.durationFormatted}
          </span>
        )}
      </Link>

      {/* YouTube-Grade Body */}
      <div className="flex flex-1 flex-col justify-between p-4 gap-3">
        <div className="flex items-start gap-2.5">
          {/* Channel Avatar Dot / Thumb */}
          {channelLink ? (
            <Link
              to={channelLink}
              state={{ title: video.channelTitle }}
              title={video.channelTitle ? `Explore ${video.channelTitle}` : 'Open Channel'}
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border transition-transform hover:scale-105"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              {matchedSavedChannel?.avatarUrl ? (
                <img
                  src={matchedSavedChannel.avatarUrl}
                  alt={video.channelTitle || ''}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Tv className="h-3.5 w-3.5 text-rose-500" />
              )}
            </Link>
          ) : null}

          <div className="min-w-0 flex-1">
            <Link to={`/watch/video/${video.id}`}>
              <h3
                className="line-clamp-2 text-[15px] sm:text-base font-semibold leading-snug transition-colors group-hover:text-rose-500"
                style={{ color: 'var(--text-primary)' }}
              >
                {video.title}
              </h3>
            </Link>

            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px]" style={{ color: 'var(--text-muted)' }}>
              {video.channelTitle &&
                (channelLink ? (
                  <Link
                    to={channelLink}
                    state={{ title: video.channelTitle }}
                    className="truncate font-medium hover:text-[var(--text-primary)] hover:underline"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {video.channelTitle}
                  </Link>
                ) : (
                  <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {video.channelTitle}
                  </span>
                ))}

              {metaBits.length > 0 && (
                <>
                  {video.channelTitle && <span>•</span>}
                  <span>{metaBits.join(' • ')}</span>
                </>
              )}
            </div>

            {category && (
              <Link
                to={`/category/${category.id}`}
                className="mt-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium hover:opacity-85"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${accent.dotColor}`} />
                {category.name}
              </Link>
            )}

            {video.description && (
              <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {video.description}
              </p>
            )}
          </div>
        </div>

        {/* Clean Action Footer */}
        <div
          className="flex items-center justify-between gap-2 pt-3 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
            {video.lastAccessedAt
              ? `Opened ${formatRelativeTime(video.lastAccessedAt)}`
              : `Saved ${formatRelativeTime(video.createdAt)}`}
          </span>

          <div className="flex items-center gap-0.5 shrink-0">
            <Link
              to={`/watch/video/${video.id}`}
              className="btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold mr-1"
            >
              <Play className="h-3 w-3 fill-current" />
              Play
            </Link>
            {onToggleWatchLater && (
              <button
                type="button"
                onClick={() => onToggleWatchLater(video.id)}
                title={video.isWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later'}
                aria-label={video.isWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later'}
                className={`rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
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
                className={`rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                  video.isFavorite ? 'text-rose-500' : ''
                }`}
                style={video.isFavorite ? undefined : { color: 'var(--text-muted)' }}
              >
                <Heart className={`h-3.5 w-3.5 ${video.isFavorite ? 'fill-current' : ''}`} />
              </button>
            )}
            <ActionMenu items={menuItems} ariaLabel={`Actions for ${video.title}`} />
          </div>
        </div>
      </div>
    </div>
  );
}
