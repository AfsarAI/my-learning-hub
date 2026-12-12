import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Flame, Sparkles } from 'lucide-react';
import { useLearning } from '../../context/LearningContext';
import { buildStudyHeatmap, calculateStreakStats, type HeatmapCell } from '../../utils/streaks';

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-zinc-200/80 dark:bg-zinc-800/85 border-zinc-300/60 dark:border-zinc-700/50',
  1: 'bg-emerald-500/25 border-emerald-500/30',
  2: 'bg-emerald-500/50 border-emerald-500/45',
  3: 'bg-emerald-500/75 border-emerald-500/65',
  4: 'bg-emerald-500 border-emerald-400',
};

export function StudyStreaksCard() {
  const { data } = useLearning();
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);

  const fallbackCompletedCount = useMemo(() => {
    const standalone = data.videos.filter((v) => v.completed).length;
    const fromPlaylists = data.playlists.reduce(
      (acc, pl) => acc + (pl.items?.filter((i) => i.completed).length ?? 0),
      0
    );
    return standalone + fromPlaylists;
  }, [data.videos, data.playlists]);

  const stats = useMemo(
    () => calculateStreakStats(data.activityLog, fallbackCompletedCount),
    [data.activityLog, fallbackCompletedCount]
  );

  const weeks = useMemo(() => buildStudyHeatmap(data.activityLog, 16), [data.activityLog]);

  return (
    <div
      className="flex flex-col justify-between gap-4 rounded-xl border p-5"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Study Consistency
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              16-week daily study heatmap
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.currentStreak >= 7 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-500">
              <Sparkles className="h-3 w-3" />
              {stats.currentStreak}-Day Streak Milestone
            </span>
          )}
          <span
            className="min-h-[20px] font-mono text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {hoveredCell
              ? `${hoveredCell.label}: ${hoveredCell.opened} opened, ${hoveredCell.completed} completed`
              : `${stats.activeDays} active day${stats.activeDays === 1 ? '' : 's'} recorded`}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        {/* Metrics Row */}
        <div className="grid grid-cols-3 gap-2.5 xl:w-[390px] xl:shrink-0">
          <div
            className="rounded-lg border px-3 py-2.5"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <Flame className="h-3.5 w-3.5 text-amber-500" />
              <span>Current</span>
            </div>
            <p
              className="mt-1 font-mono text-lg font-semibold leading-none"
              style={{ color: 'var(--text-primary)' }}
            >
              {stats.currentStreak}
              <span className="ml-1 text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                d
              </span>
            </p>
          </div>

          <div
            className="rounded-lg border px-3 py-2.5"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <Award className="h-3.5 w-3.5 text-violet-400" />
              <span>Longest</span>
            </div>
            <p
              className="mt-1 font-mono text-lg font-semibold leading-none"
              style={{ color: 'var(--text-primary)' }}
            >
              {stats.longestStreak}
              <span className="ml-1 text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                d
              </span>
            </p>
          </div>

          <div
            className="rounded-lg border px-3 py-2.5"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>Completed</span>
            </div>
            <p
              className="mt-1 font-mono text-lg font-semibold leading-none"
              style={{ color: 'var(--text-primary)' }}
            >
              {stats.totalCompleted}
            </p>
          </div>
        </div>

        {/* GitHub-style Heatmap */}
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex flex-col gap-1.5 pr-4">
            {/* Month labels */}
            <div className="flex gap-1.5 pl-6 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {weeks.map((week) => (
                <div
                  key={week.weekIndex}
                  className="relative h-3.5 w-3.5 shrink-0 overflow-visible font-mono"
                >
                  {week.monthLabel && (
                    <span className="absolute left-0 top-0 whitespace-nowrap">
                      {week.monthLabel}
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-start gap-1.5">
              {/* Weekday column labels */}
              <div
                className="flex w-4.5 shrink-0 flex-col gap-1.5 pt-0.5 font-mono text-[9px] leading-3.5"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="h-3.5 opacity-0">S</span>
                <span className="h-3.5">M</span>
                <span className="h-3.5 opacity-0">T</span>
                <span className="h-3.5">W</span>
                <span className="h-3.5 opacity-0">T</span>
                <span className="h-3.5">F</span>
                <span className="h-3.5 opacity-0">S</span>
              </div>

              {/* Grid columns */}
              <div className="flex gap-1.5">
                {weeks.map((week) => (
                  <div key={week.weekIndex} className="flex flex-col gap-1.5">
                    {week.days.map((cell) => {
                      if (cell.isFuture) {
                        return <div key={cell.dateKey} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
                      }
                      return (
                        <button
                          key={cell.dateKey}
                          type="button"
                          onMouseEnter={() => setHoveredCell(cell)}
                          onMouseLeave={() => setHoveredCell(null)}
                          onFocus={() => setHoveredCell(cell)}
                          onBlur={() => setHoveredCell(null)}
                          title={`${cell.label} — ${cell.opened} opened, ${cell.completed} completed`}
                          aria-label={`${cell.label}: ${cell.opened} opened, ${cell.completed} completed`}
                          className={`h-3.5 w-3.5 shrink-0 rounded-[3px] border transition-transform hover:scale-125 ${LEVEL_CLASSES[cell.level]} ${
                            cell.isToday ? 'ring-1 ring-zinc-900 dark:ring-zinc-100' : ''
                          }`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
        <span>Open or mark a lesson completed to build your streak</span>
        <div className="flex items-center gap-1">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={`h-2.5 w-2.5 rounded-[2px] border ${LEVEL_CLASSES[lvl]}`}
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}
