export function VideoGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="surface-card overflow-hidden rounded-xl"
          aria-hidden="true"
        >
          <div className="aspect-video w-full skeleton-shimmer" />
          <div className="p-4 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-full skeleton-shimmer shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-5/6 rounded-md skeleton-shimmer" />
                <div className="h-3 w-1/2 rounded-md skeleton-shimmer" />
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="h-3 w-20 rounded skeleton-shimmer" />
              <div className="h-6 w-24 rounded-md skeleton-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChannelHeaderSkeleton() {
  return (
    <div className="space-y-5" aria-hidden="true">
      <div className="h-36 sm:h-48 w-full rounded-2xl skeleton-shimmer" />
      <div className="flex flex-col sm:flex-row sm:items-end gap-4 px-2">
        <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-full skeleton-shimmer shrink-0 border-4 border-[var(--bg-canvas)] -mt-10 sm:-mt-12" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-52 rounded-lg skeleton-shimmer" />
          <div className="h-3.5 w-72 max-w-full rounded-md skeleton-shimmer" />
          <div className="h-3 w-40 rounded-md skeleton-shimmer" />
        </div>
      </div>
    </div>
  );
}
