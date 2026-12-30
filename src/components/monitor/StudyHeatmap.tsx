import { useMemo, useState } from 'react';

export interface ActivityHeatmapDatum {
  value: number;
  secondary?: string;
}

interface StudyHeatmapProps {
  data: Record<string, ActivityHeatmapDatum>;
  weeks?: number;
  accent?: 'emerald' | 'amber';
  unitLabel?: string;
}

const EMERALD_LEVELS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-zinc-200/80 dark:bg-zinc-800/85 border-zinc-300/60 dark:border-zinc-700/50',
  1: 'bg-emerald-500/25 border-emerald-500/30',
  2: 'bg-emerald-500/50 border-emerald-500/45',
  3: 'bg-emerald-500/75 border-emerald-500/65',
  4: 'bg-emerald-500 border-emerald-400',
};

const AMBER_LEVELS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-zinc-200/80 dark:bg-zinc-800/85 border-zinc-300/60 dark:border-zinc-700/50',
  1: 'bg-amber-500/25 border-amber-500/30',
  2: 'bg-amber-500/50 border-amber-500/45',
  3: 'bg-amber-500/75 border-amber-500/65',
  4: 'bg-amber-500 border-amber-400',
};

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, delta: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return d;
}

function getLevel(value: number, accent: 'emerald' | 'amber'): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0) return 0;
  if (accent === 'amber') {
    if (value <= 1) return 1;
    if (value <= 3) return 2;
    if (value <= 6) return 3;
    return 4;
  }
  if (value < 20) return 1;
  if (value < 45) return 2;
  if (value < 90) return 3;
  return 4;
}

export function StudyHeatmap({
  data,
  weeks = 20,
  accent = 'emerald',
  unitLabel = 'm studied',
}: StudyHeatmapProps) {
  const [hovered, setHovered] = useState<{ label: string; value: number; secondary?: string } | null>(null);
  const palette = accent === 'amber' ? AMBER_LEVELS : EMERALD_LEVELS;

  const grid = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = toDateKey(today);
    const endSaturday = addDays(today, 6 - today.getDay());
    const startSunday = addDays(endSaturday, -(weeks * 7 - 1));

    const cols: Array<{
      index: number;
      monthLabel?: string;
      cells: Array<{
        dateKey: string;
        label: string;
        value: number;
        secondary?: string;
        level: 0 | 1 | 2 | 3 | 4;
        isToday: boolean;
        isFuture: boolean;
      }>;
    }> = [];

    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) {
      const weekStart = addDays(startSunday, w * 7);
      const month = weekStart.getMonth();
      let monthLabel: string | undefined;
      if (month !== lastMonth) {
        monthLabel = weekStart.toLocaleDateString(undefined, { month: 'short' });
        lastMonth = month;
      }

      const cells = [];
      for (let d = 0; d < 7; d++) {
        const cellDate = addDays(weekStart, d);
        const dateKey = toDateKey(cellDate);
        const isFuture = cellDate.getTime() > today.getTime();
        const datum = isFuture ? undefined : data[dateKey];
        const value = datum?.value ?? 0;
        cells.push({
          dateKey,
          label: cellDate.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          }),
          value,
          secondary: datum?.secondary,
          level: isFuture ? 0 : getLevel(value, accent),
          isToday: dateKey === todayKey,
          isFuture,
        });
      }
      cols.push({ index: w, monthLabel, cells });
    }
    return cols;
  }, [data, weeks, accent]);

  const activeDays = useMemo(
    () => Object.values(data).filter((d) => d.value > 0).length,
    [data]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono-stats" style={{ color: 'var(--text-secondary)' }}>
          {hovered
            ? `${hovered.label}: ${hovered.value}${unitLabel}${hovered.secondary ? ` • ${hovered.secondary}` : ''}`
            : `${activeDays} active day${activeDays === 1 ? '' : 's'} logged`}
        </span>
        <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span key={lvl} className={`h-2.5 w-2.5 rounded-[3px] border ${palette[lvl]}`} />
          ))}
          <span>More</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1 pr-2">
          <div className="flex gap-1 pl-5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            {grid.map((week) => (
              <div key={week.index} className="relative h-3.5 w-3.5 shrink-0 font-mono overflow-visible">
                {week.monthLabel && (
                  <span className="absolute left-0 top-0 whitespace-nowrap">{week.monthLabel}</span>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-start gap-1">
            <div
              className="flex w-4 shrink-0 flex-col gap-1 pt-0.5 font-mono text-[9px] leading-3.5"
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

            <div className="flex gap-1">
              {grid.map((week) => (
                <div key={week.index} className="flex flex-col gap-1">
                  {week.cells.map((cell) =>
                    cell.isFuture ? (
                      <div key={cell.dateKey} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <button
                        key={cell.dateKey}
                        type="button"
                        onMouseEnter={() => setHovered(cell)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(cell)}
                        onBlur={() => setHovered(null)}
                        aria-label={`${cell.label}: ${cell.value}${unitLabel}`}
                        title={`${cell.label}: ${cell.value}${unitLabel}${cell.secondary ? ` • ${cell.secondary}` : ''}`}
                        className={`h-3.5 w-3.5 shrink-0 rounded-[3px] border transition-transform hover:scale-125 ${palette[cell.level]} ${
                          cell.isToday ? 'ring-1 ring-zinc-900 dark:ring-zinc-100' : ''
                        }`}
                      />
                    )
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
