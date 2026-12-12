import { BarChart3, CheckCircle2 } from 'lucide-react';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLearning } from '../../context/LearningContext';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { getLast7Days } from '../../utils/format';

export function LearningProgressOverview() {
  const { data, sortedCategories, getCategoryCounts } = useLearning();

  const categoryProgress = useMemo(() => {
    return sortedCategories
      .map((cat, idx) => {
        const counts = getCategoryCounts(cat.id);
        return {
          id: cat.id,
          name: cat.name,
          accent: getCategoryAccent(cat.accent, cat.id, idx),
          totalItems: counts.totalItems,
          completedItems: counts.completedItems,
          completionPercent: counts.completionPercent,
        };
      })
      .filter((c) => c.totalItems > 0);
  }, [sortedCategories, getCategoryCounts]);

  const weeklyActivity = useMemo(() => {
    const days = getLast7Days();
    return days.map((day) => {
      const entry = data.activityLog[day.key];
      return {
        day: day.label,
        opened: entry?.opened ?? 0,
        completed: entry?.completed ?? 0,
      };
    });
  }, [data.activityLog]);

  const hasAnyActivity = weeklyActivity.some((d) => d.opened > 0 || d.completed > 0);
  const totalCompletedAll = categoryProgress.reduce((acc, c) => acc + c.completedItems, 0);
  const totalItemsAll = categoryProgress.reduce((acc, c) => acc + c.totalItems, 0);

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-emerald-500" />
          <h2 className="text-sm font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Learning Progress Overview
          </h2>
        </div>
        {totalItemsAll > 0 && (
          <span className="font-mono-stats text-xs" style={{ color: 'var(--text-muted)' }}>
            {totalCompletedAll} / {totalItemsAll} videos completed
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Category Completion */}
        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Category Completion
            </h3>
            <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
          </div>

          {categoryProgress.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center text-center px-4">
              <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                No tracked lessons yet
              </p>
              <p className="mt-1 text-[11px] max-w-xs" style={{ color: 'var(--text-muted)' }}>
                Save a video or sync a YouTube playlist to track your completion progress across categories.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-48 overflow-y-auto pr-1">
              {categoryProgress.map((cat) => (
                <div key={cat.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                      {cat.name}
                    </span>
                    <span className="font-mono-stats shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {cat.completedItems}/{cat.totalItems} ({cat.completionPercent}%)
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${cat.accent.barColor}`}
                      style={{ width: `${cat.completionPercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 7-Day Activity Chart */}
        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              7-Day Study Activity
            </h3>
            <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-zinc-400 dark:bg-zinc-500" />
                Opened
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-emerald-500" />
                Completed
              </span>
            </div>
          </div>

          {!hasAnyActivity ? (
            <div className="flex h-44 flex-col items-center justify-center text-center px-4">
              <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                No study sessions recorded this week
              </p>
              <p className="mt-1 text-[11px] max-w-xs" style={{ color: 'var(--text-muted)' }}>
                Videos you open or complete in the player automatically appear here over the last 7 days.
              </p>
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyActivity} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Bar dataKey="opened" name="Opened" fill="#71717a" radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
