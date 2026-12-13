import { History, ListVideo, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import { formatRelativeTime } from '../utils/format';

export function RecentPage() {
  const { recentItems, getCategoryById } = useLearning();
  const { t } = useLanguage();

  return (
    <div className="space-y-6 pb-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {t.nav.recentlyWatched}
        </h1>
        <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Jump right back into the last video or lesson you opened.
        </p>
      </div>

      {recentItems.length === 0 ? (
        <EmptyState
          icon={History}
          title="No recent activity yet"
          description="Open any saved video or playlist in the embedded player to see it appear here for quick resuming."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
          {recentItems.map((item) => {
            const category = getCategoryById(item.categoryId);
            const to = item.activeVideoId
              ? `/watch/${item.itemType}/${item.id}?v=${encodeURIComponent(item.activeVideoId)}`
              : `/watch/${item.itemType}/${item.id}`;
            return (
              <Link
                key={`${item.itemType}-${item.id}`}
                to={to}
                className="surface-card-hover group flex flex-col overflow-hidden rounded-xl hover:-translate-y-0.5"
              >
                <div
                  className="relative aspect-video w-full overflow-hidden border-b flex items-center justify-center"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                >
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <ListVideo className="h-8 w-8" style={{ color: 'var(--text-muted)' }} />
                  )}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    </span>
                  </div>
                  <span className="absolute left-2.5 top-2.5 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-100">
                    {item.itemType}
                  </span>
                  {item.progressPercent !== undefined && (
                    <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
                      <div className="h-full bg-rose-500" style={{ width: `${item.progressPercent}%` }} />
                    </div>
                  )}
                </div>
                <div className="p-4 flex flex-1 flex-col justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      {category?.name ?? 'Uncategorized'}
                    </span>
                    <h3
                      className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="mt-1 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                        {item.subtitle}
                      </p>
                    )}
                  </div>
                  <div
                    className="flex items-center justify-between text-xs pt-2 border-t"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    <span>Opened {formatRelativeTime(item.lastAccessedAt)}</span>
                    <span className="font-semibold text-rose-500">Resume →</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
