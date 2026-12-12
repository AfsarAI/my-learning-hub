import type { DailyActivity } from '../types';
import { getLocalDateKey } from './format';

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  totalOpened: number;
  totalCompleted: number;
  totalStudyMinutes: number;
  studiedTodayMinutes: number;
}

export interface HeatmapCell {
  dateKey: string;
  label: string;
  opened: number;
  completed: number;
  studyMinutes: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
}

export interface HeatmapWeek {
  weekIndex: number;
  monthLabel?: string;
  days: HeatmapCell[];
}

function isDayActive(entry?: DailyActivity): boolean {
  if (!entry) return false;
  return entry.opened > 0 || entry.completed > 0 || (entry.studyMinutes ?? 0) > 0;
}

function addDays(date: Date, delta: number): Date {
  const next = new Date(date);
  next.setDate(date.getDate() + delta);
  return next;
}

export function calculateStreakStats(
  activityLog: Record<string, DailyActivity>,
  fallbackCompletedCount = 0
): StreakStats {
  const activeDates = Object.keys(activityLog)
    .filter((k) => isDayActive(activityLog[k]))
    .sort();

  let totalOpened = 0;
  let totalLogCompleted = 0;
  let totalStudyMinutes = 0;
  for (const entry of Object.values(activityLog)) {
    totalOpened += entry.opened;
    totalLogCompleted += entry.completed;
    totalStudyMinutes += entry.studyMinutes ?? 0;
  }

  const today = new Date();
  const todayKey = getLocalDateKey(today);
  const studiedTodayMinutes = activityLog[todayKey]?.studyMinutes ?? 0;
  const yesterdayKey = getLocalDateKey(addDays(today, -1));

  // Current streak: counts backwards starting from today if studied today,
  // or yesterday if today hasn't been logged yet.
  let currentStreak = 0;
  let cursor = isDayActive(activityLog[todayKey])
    ? today
    : isDayActive(activityLog[yesterdayKey])
      ? addDays(today, -1)
      : null;

  while (cursor) {
    const key = getLocalDateKey(cursor);
    if (!isDayActive(activityLog[key])) break;
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  // Longest streak across all recorded active days
  let longestStreak = 0;
  let run = 0;
  let prevTime: number | null = null;

  for (const dateKey of activeDates) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const utcDay = Date.UTC(y, m - 1, d);
    if (prevTime !== null && utcDay - prevTime === 86_400_000) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevTime = utcDay;
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    activeDays: activeDates.length,
    totalOpened,
    totalCompleted: Math.max(totalLogCompleted, fallbackCompletedCount),
    totalStudyMinutes,
    studiedTodayMinutes,
  };
}

function getIntensityLevel(total: number, studyMinutes: number): 0 | 1 | 2 | 3 | 4 {
  const effectiveScore = total + Math.floor(studyMinutes / 20);
  if (effectiveScore <= 0 && studyMinutes <= 0) return 0;
  if (effectiveScore <= 1) return 1;
  if (effectiveScore <= 2) return 2;
  if (effectiveScore <= 4) return 3;
  return 4;
}

/**
 * Generates a GitHub-style heatmap spanning `weeks` full Sun->Sat columns ending this week.
 */
export function buildStudyHeatmap(
  activityLog: Record<string, DailyActivity>,
  weeks = 16
): HeatmapWeek[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = getLocalDateKey(today);

  // Align grid end to Saturday of the current week so columns are uniform Sun..Sat
  const dayOfWeek = today.getDay(); // 0=Sun .. 6=Sat
  const endSaturday = addDays(today, 6 - dayOfWeek);
  const startSunday = addDays(endSaturday, -(weeks * 7 - 1));

  const grid: HeatmapWeek[] = [];
  let lastMonth = -1;

  for (let w = 0; w < weeks; w++) {
    const weekStart = addDays(startSunday, w * 7);
    const weekMonth = weekStart.getMonth();
    let monthLabel: string | undefined;
    if (weekMonth !== lastMonth) {
      monthLabel = weekStart.toLocaleDateString(undefined, { month: 'short' });
      lastMonth = weekMonth;
    }

    const days: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const cellDate = addDays(weekStart, d);
      const dateKey = getLocalDateKey(cellDate);
      const isFuture = cellDate.getTime() > today.getTime();
      const entry = isFuture ? undefined : activityLog[dateKey];
      const opened = entry?.opened ?? 0;
      const completed = entry?.completed ?? 0;
      const studyMinutes = entry?.studyMinutes ?? 0;
      const total = opened + completed;

      days.push({
        dateKey,
        label: cellDate.toLocaleDateString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }),
        opened,
        completed,
        studyMinutes,
        total,
        level: getIntensityLevel(total, studyMinutes),
        isToday: dateKey === todayKey,
        isFuture,
      });
    }

    grid.push({
      weekIndex: w,
      monthLabel,
      days,
    });
  }

  return grid;
}
