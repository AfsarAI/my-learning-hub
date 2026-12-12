import { motion } from 'framer-motion';
import type { Category } from '../../types';
import { getCategoryAccent } from '../../utils/categoryAccents';

interface CategoryChipsBarProps {
  categories: Category[];
  selectedCategoryId: string;
  onSelect: (categoryId: string) => void;
  getCount?: (categoryId: string) => number;
  allLabel?: string;
  allCount?: number;
  layoutId?: string;
  className?: string;
}

/**
 * YouTube-familiar horizontal category filter chips bar.
 * Strictly curated from the user's own saved categories — zero algorithmic topics.
 */
export function CategoryChipsBar({
  categories,
  selectedCategoryId,
  onSelect,
  getCount,
  allLabel = 'All',
  allCount,
  layoutId = 'category-chip-active',
  className = '',
}: CategoryChipsBarProps) {
  if (categories.length === 0) return null;

  return (
    <div
      className={`no-scrollbar flex items-center gap-2 overflow-x-auto py-1 ${className}`}
      role="tablist"
      aria-label="Filter by learning category"
    >
      <button
        type="button"
        role="tab"
        aria-selected={selectedCategoryId === 'all'}
        onClick={() => onSelect('all')}
        className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
          selectedCategoryId === 'all' ? '' : 'border hover:opacity-90'
        }`}
        style={
          selectedCategoryId === 'all'
            ? { color: 'var(--cta-text)' }
            : {
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }
        }
      >
        {selectedCategoryId === 'all' && (
          <motion.span
            layoutId={layoutId}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="absolute inset-0 rounded-full"
            style={{ backgroundColor: 'var(--cta-bg)' }}
          />
        )}
        <span className="relative z-10">{allLabel}</span>
        {allCount !== undefined && allCount > 0 && (
          <span className="font-mono-stats relative z-10 text-[10px] opacity-75">
            {allCount}
          </span>
        )}
      </button>

      {categories.map((cat, idx) => {
        const active = selectedCategoryId === cat.id;
        const accent = getCategoryAccent(cat.accent, cat.id, idx);
        const count = getCount ? getCount(cat.id) : undefined;
        return (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(cat.id)}
            className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              active ? '' : 'border hover:opacity-90'
            }`}
            style={
              active
                ? { color: 'var(--cta-text)' }
                : {
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }
            }
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{ backgroundColor: 'var(--cta-bg)' }}
              />
            )}
            <span
              className={`relative z-10 h-1.5 w-1.5 rounded-full ${accent.dotColor}`}
              aria-hidden="true"
            />
            <span className="relative z-10 whitespace-nowrap">{cat.name}</span>
            {count !== undefined && count > 0 && (
              <span className="font-mono-stats relative z-10 text-[10px] opacity-75">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
