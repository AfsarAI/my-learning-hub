import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ListVideo,
  Pencil,
  PlaySquare,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Category } from '../../types';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { getCategoryIcon } from '../../utils/icons';
import { TiltSurface } from '../common/TiltSurface';

interface CategoryCardProps {
  category: Category;
  playlistCount: number;
  videoCount: number;
  channelCount: number;
  totalItems?: number;
  completedItems?: number;
  completionPercent?: number;
  index?: number;
  onEdit?: (category: Category) => void;
  onDelete?: (category: Category) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  showReorder?: boolean;
}

export function CategoryCard({
  category,
  playlistCount,
  videoCount,
  channelCount,
  totalItems = 0,
  completedItems = 0,
  completionPercent = 0,
  index = 0,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  showReorder = false,
}: CategoryCardProps) {
  const Icon = getCategoryIcon(category.icon);
  const accent = getCategoryAccent(category.accent, category.id, index);

  return (
    <TiltSurface className="rounded-xl">
    <div className="surface-card-hover group flex h-full flex-col justify-between rounded-xl p-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${accent.badgeBg} ${accent.badgeText}`}>
            <Icon className="h-5 w-5" />
          </div>

          <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            {showReorder && (
              <>
                <button
                  type="button"
                  onClick={onMoveUp}
                  disabled={!onMoveUp}
                  title="Move up"
                  aria-label={`Move ${category.name} up`}
                  className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onMoveDown}
                  disabled={!onMoveDown}
                  title="Move down"
                  aria-label={`Move ${category.name} down`}
                  className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(category)}
                title="Edit category"
                aria-label={`Edit ${category.name}`}
                className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(category)}
                title="Delete category"
                aria-label={`Delete ${category.name}`}
                className="rounded-md p-1.5 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <Link to={`/category/${category.id}`} className="block">
          <h3
            className="mt-4 text-base font-bold tracking-tight transition-colors group-hover:underline decoration-zinc-500/40 underline-offset-4"
            style={{ color: 'var(--text-primary)' }}
          >
            {category.name}
          </h3>
        </Link>
        {category.description && (
          <p className="mt-1.5 line-clamp-2 text-[13px] sm:text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {category.description}
          </p>
        )}
      </div>

      <div className="mt-5 space-y-3">
        {totalItems > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span style={{ color: 'var(--text-muted)' }}>Progress</span>
              <span className="font-mono-stats" style={{ color: 'var(--text-secondary)' }}>
                {completedItems}/{totalItems} ({completionPercent}%)
              </span>
            </div>
            <div
              className="h-1 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--bg-canvas)' }}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${accent.barColor}`}
                style={{ width: `${completionPercent}%` }}
              />
            </div>
          </div>
        )}

        <div
          className="flex items-center justify-between gap-3 pt-3 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-flex items-center gap-1" title="Saved playlists">
              <ListVideo className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
              <span className="font-mono-stats">{playlistCount}</span>
            </span>
            <span className="inline-flex items-center gap-1" title="Saved videos">
              <PlaySquare className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
              <span className="font-mono-stats">{videoCount}</span>
            </span>
            {channelCount > 0 && (
              <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {channelCount} ch
              </span>
            )}
          </div>

          <Link
            to={`/category/${category.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium transition-colors hover:opacity-80"
            style={{ color: 'var(--text-primary)' }}
          >
            <span>Open</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
    </TiltSurface>
  );
}
