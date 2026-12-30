import type { MonitorViewResponse } from '../services/monitorService';
import type { DailyActivity } from '../types';
import { formatStudyMinutes, getLastNDays, getLocalDateKey } from './format';
import type { StreakStats } from './streaks';

export interface UnifiedDashboardMetrics {
  hasMonitorData: boolean;
  todayHubSeconds: number;
  todayLaptopSeconds: number;
  todayMobileSeconds: number;
  todayTotalSeconds: number;
  todayTotalMinutes: number;
  dailyGoalMinutes: number;
  dailyGoalPercent: number;
  totalHubMinutes: number;
  totalDevicesMinutes: number;
  totalStudyMinutes: number;
  currentStreak: number;
  longestStreak: number;
  mergedActivityLog: Record<string, DailyActivity>;
  series14d: Array<{
    date: string;
    day: string;
    studyMinutes: number;
    hubMinutes: number;
    laptopMinutes: number;
    mobileMinutes: number;
    opened: number;
    completed: number;
  }>;
}

export function formatStudyDurationExact(seconds?: number, minutesFallback?: number): string {
  const s =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      ? Math.round(seconds)
      : Math.max(0, Math.round((minutesFallback ?? 0) * 60));
  if (s <= 0) return '0m';
  if (s < 60) return `${s}s`;
  if (s < 120) {
    const rem = s % 60;
    return rem > 0 ? `1m ${rem}s` : '1m';
  }
  return formatStudyMinutes(Math.round(s / 60));
}

export function computeUnifiedDashboardMetrics(params: {
  localActivityLog: Record<string, DailyActivity>;
  localStats: StreakStats;
  monitorReport: MonitorViewResponse | null;
  todayKey?: string;
}): UnifiedDashboardMetrics {
  const todayKey = params.todayKey ?? getLocalDateKey();
  const localTodayMinutes = params.localActivityLog[todayKey]?.studyMinutes ?? 0;
  const rep = params.monitorReport;

  if (!rep) {
    const dailyGoalMinutes = 120;
    const todayTotalSeconds = localTodayMinutes * 60;
    const series14d = getLastNDays(14).map((day) => {
      const entry = params.localActivityLog[day.key];
      const mins = entry?.studyMinutes ?? 0;
      return {
        date: day.shortDate,
        day: day.label,
        studyMinutes: mins,
        hubMinutes: mins,
        laptopMinutes: 0,
        mobileMinutes: 0,
        opened: entry?.opened ?? 0,
        completed: entry?.completed ?? 0,
      };
    });
    return {
      hasMonitorData: false,
      todayHubSeconds: todayTotalSeconds,
      todayLaptopSeconds: 0,
      todayMobileSeconds: 0,
      todayTotalSeconds,
      todayTotalMinutes: localTodayMinutes,
      dailyGoalMinutes,
      dailyGoalPercent: Math.min(100, Math.round((localTodayMinutes / dailyGoalMinutes) * 100)),
      totalHubMinutes: params.localStats.totalStudyMinutes,
      totalDevicesMinutes: 0,
      totalStudyMinutes: params.localStats.totalStudyMinutes,
      currentStreak: params.localStats.currentStreak,
      longestStreak: params.localStats.longestStreak,
      mergedActivityLog: params.localActivityLog,
      series14d,
    };
  }

  // Exact cross-device breakdown for TODAY (never silently show only Hub 5m!)
  const todaySB = rep.kpis.todayStudyBreakdown;
  const todayHubSeconds = Math.max(todaySB?.hubSeconds ?? 0, localTodayMinutes * 60);
  const todayLaptopSeconds = todaySB?.laptopStudySeconds ?? 0;
  const todayMobileSeconds = todaySB?.mobileStudySeconds ?? 0;
  const summedTodaySeconds = todayHubSeconds + todayLaptopSeconds + todayMobileSeconds;
  const todayTotalSeconds = Math.max(summedTodaySeconds, rep.kpis.todaySeconds ?? 0);
  const todayTotalMinutes =
    todayTotalSeconds >= 30 ? Math.max(1, Math.round(todayTotalSeconds / 60)) : 0;

  const dailyGoalMinutes = Math.max(1, rep.kpis.dailyGoalMinutes || rep.profile.dailyGoalMinutes || 120);
  const dailyGoalPercent = Math.min(100, Math.round((todayTotalMinutes / dailyGoalMinutes) * 100));

  // Merge 20-week heatmap via MAX per day (zero double-counting with Hub local history!)
  const mergedActivityLog: Record<string, DailyActivity> = {};
  for (const [dateKey, entry] of Object.entries(params.localActivityLog)) {
    mergedActivityLog[dateKey] = { ...entry };
  }
  for (const [dateKey, mEntry] of Object.entries(rep.heatmap)) {
    const prev = mergedActivityLog[dateKey];
    const effectiveMins = Math.max(prev?.studyMinutes ?? 0, mEntry.minutes ?? 0);
    mergedActivityLog[dateKey] = {
      opened: Math.max(prev?.opened ?? 0, mEntry.lectures ?? 0),
      completed: Math.max(prev?.completed ?? 0, mEntry.completed ?? 0),
      studyMinutes: effectiveMins,
    };
  }

  const wt = rep.kpis.windowTotals;
  const serverHubMinutes = wt ? Math.round(wt.hubSeconds / 60) : 0;
  const serverLaptopMinutes = wt ? Math.round(wt.laptopStudySeconds / 60) : 0;
  const serverMobileMinutes = wt ? Math.round(wt.mobileStudySeconds / 60) : 0;
  const totalHubMinutes = Math.max(params.localStats.totalStudyMinutes, serverHubMinutes);
  const totalDevicesMinutes = serverLaptopMinutes + serverMobileMinutes;
  const totalStudyMinutes = totalHubMinutes + totalDevicesMinutes;

  const trendByDate = new Map(rep.dailyTrend.map((d) => [d.date, d]));
  const series14d = getLastNDays(14).map((day) => {
    const local = params.localActivityLog[day.key];
    const m = trendByDate.get(day.key);
    const localMins = local?.studyMinutes ?? 0;
    const mHub = m?.hubMinutes ?? 0;
    const laptopMinutes = m?.laptopMinutes ?? 0;
    const mobileMinutes = m?.mobileMinutes ?? 0;
    const hubMinutes = Math.max(localMins, mHub);
    const combinedMinutes = Math.max(hubMinutes + laptopMinutes + mobileMinutes, m?.minutes ?? 0);
    return {
      date: day.shortDate,
      day: day.label,
      studyMinutes: combinedMinutes,
      hubMinutes,
      laptopMinutes,
      mobileMinutes,
      opened: Math.max(local?.opened ?? 0, m?.lectures ?? 0),
      completed: Math.max(local?.completed ?? 0, m?.completed ?? 0),
    };
  });

  return {
    hasMonitorData: true,
    todayHubSeconds,
    todayLaptopSeconds,
    todayMobileSeconds,
    todayTotalSeconds,
    todayTotalMinutes,
    dailyGoalMinutes,
    dailyGoalPercent,
    totalHubMinutes,
    totalDevicesMinutes,
    totalStudyMinutes,
    currentStreak: Math.max(params.localStats.currentStreak, rep.kpis.currentStreak ?? 0),
    longestStreak: Math.max(params.localStats.longestStreak, rep.kpis.longestStreak ?? 0),
    mergedActivityLog,
    series14d,
  };
}
