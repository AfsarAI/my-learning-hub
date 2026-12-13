import { ArrowRight, History, ListVideo, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { formatRelativeTime, formatTimestamp } from '../../utils/format';

export function ContinueLearning({ categoryFilter = 'all' }: { categoryFilter?: string }) {
  const { data, recentItems, getCategoryById } = useLearning();
  const { t } = useLanguage();
  const displayItems = (
    categoryFilter === 'all'
      ? recentItems
      : recentItems.filter((item) => item.categoryId === categoryFilter)
  ).slice(0, 6);

  if (displayItems.length === 0) {
    return null;
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="h-4.5 w-4.5 text-rose-500" />
          <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {t.home.continueLearning}
          </h2>
        </div>
        <Link
          to="/recent"
          className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
          style={{ color: 'var(--text-secondary)' }}
        >
          {t.home.viewHistory}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
        {displayItems.map((item) => {
          const category = getCategoryById(item.categoryId);
          const to = item.activeVideoId
            ? `/watch/${item.itemType}/${item.id}?v=${encodeURIComponent(item.activeVideoId)}`
            : `/watch/${item.itemType}/${item.id}`;
          const videoIdKey = item.itemType === 'video' ? item.externalId : item.activeVideoId;
          const savedPos = videoIdKey ? data.playbackPositions?.[videoIdKey] ?? 0 : 0;

          return (
            <Link
              key={`${item.itemType}-${item.id}`}
              to={to}
              className="surface-card-hover group flex flex-col overflow-hidden rounded-xl hover:-translate-y-0.5"
            >
              <div
                className="relative aspect-video w-full overflow-hidden border-b flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <ListVideo className="h-7 w-7" style={{ color: 'var(--text-muted)' }} />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600 text-white opacity-0 transition-opacity group-hover:opacity-100">
                    <Play className="h-4 w-4 fill-current ml-0.5" />
                  </span>
                </div>
                {savedPos > 5 && (
                  <span className="font-mono-stats absolute right-2 bottom-2.5 rounded-md bg-black/85 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                    {formatTimestamp(Math.max(0, Math.floor(savedPos) - 5))}
                  </span>
                )}
                {item.progressPercent !== undefined && (
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="p-4 flex flex-1 flex-col justify-between gap-2.5">
                <div>
                  <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    {category?.name ?? 'Uncategorized'}
                  </span>
                  <h3
                    className="mt-1 line-clamp-2 text-[15px] sm:text-base font-semibold leading-snug transition-colors group-hover:text-rose-500"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {item.title}
                  </h3>
                  {item.subtitle && (
                    <p className="mt-1 truncate text-[13px]" style={{ color: 'var(--text-muted)' }}>
                      {item.subtitle}
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs pt-1" style={{ color: 'var(--text-muted)' }}>
                  <span>{formatRelativeTime(item.lastAccessedAt)}</span>
                  <span className="font-semibold text-rose-500">{t.home.resume}</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
