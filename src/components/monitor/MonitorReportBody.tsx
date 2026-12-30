import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  EyeOff,
  Film,
  Flame,
  GraduationCap,
  Laptop,
  PhoneCall,
  Play,
  Smartphone,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MonitorRange, MonitorViewResponse } from '../../services/monitorService';
import { formatStudyMinutes, formatTimestamp } from '../../utils/format';
import {
  buildAllDayTimeline,
  buildSourceBreakdownSummary,
  formatWatchDuration,
  isMobileStateLive,
} from '../../utils/monitorTimeline';
import { BrowserActivityTab } from './BrowserActivityTab';
import { CodingStatsTab } from './CodingStatsTab';
import { MobileActivityTab } from './MobileActivityTab';
import { PlatformLogo } from './PlatformLogo';
import { StudyHeatmap, type ActivityHeatmapDatum } from './StudyHeatmap';

export type MonitorReportTab = 'study' | 'laptop' | 'mobile' | 'coding';

const RANGE_OPTIONS: Array<{ id: MonitorRange; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'date', label: 'Pick Date' },
];

const SUBJECT_BAR_COLORS = [
  'bg-rose-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-zinc-400',
];

function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatTrendLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface MonitorReportBodyProps {
  mode: 'owner' | 'public';
  report: MonitorViewResponse;
  range: MonitorRange;
  onRangeChange: (next: MonitorRange) => void;
  selectedDate: string;
  onSelectedDateChange: (date: string) => void;
  activeTab: MonitorReportTab;
  onActiveTabChange: (tab: MonitorReportTab) => void;
  isSyncingCoding: boolean;
  syncWarnings: string[];
  onSyncCoding: () => void;
  mergedCurrentStreak?: number;
  mergedLongestStreak?: number;
  showBuiltinHeatmap?: boolean;
  showLectureLog?: boolean;
  librarySection?: ReactNode;
}

export function MonitorReportBody({
  mode,
  report,
  range,
  onRangeChange,
  selectedDate,
  onSelectedDateChange,
  activeTab,
  onActiveTabChange,
  isSyncingCoding,
  syncWarnings,
  onSyncCoding,
  mergedCurrentStreak,
  mergedLongestStreak,
  showBuiltinHeatmap = true,
  showLectureLog = true,
  librarySection,
}: MonitorReportBodyProps) {
  const [timelineShowAll, setTimelineShowAll] = useState(false);

  const studyHeatmapData = useMemo<Record<string, ActivityHeatmapDatum>>(() => {
    const out: Record<string, ActivityHeatmapDatum> = {};
    for (const [dateKey, entry] of Object.entries(report.heatmap)) {
      out[dateKey] = {
        value: entry.minutes,
        secondary: `${entry.lectures} lecture${entry.lectures === 1 ? '' : 's'} • ${entry.completed} done`,
      };
    }
    return out;
  }, [report.heatmap]);

  const trendSeries = useMemo(() => {
    return report.dailyTrend.map((d) => ({
      date: formatTrendLabel(d.date),
      minutes: d.minutes,
      hubMinutes: d.hubMinutes ?? 0,
      laptopMinutes: d.laptopMinutes ?? 0,
      mobileMinutes: d.mobileMinutes ?? 0,
      lectures: d.lectures,
      completed: d.completed,
    }));
  }, [report.dailyTrend]);

  const hasStackedDeviceData = trendSeries.some(
    (d) => d.laptopMinutes > 0 || d.mobileMinutes > 0 || d.hubMinutes > 0
  );

  const maxSubjectMinutes = useMemo(() => {
    if (report.subjectBreakdown.length === 0) return 1;
    return Math.max(1, ...report.subjectBreakdown.map((s) => s.minutes));
  }, [report.subjectBreakdown]);

  const allTimelineEntries = useMemo(() => buildAllDayTimeline(report), [report]);
  const visibleTimeline = useMemo(
    () => (timelineShowAll ? allTimelineEntries : allTimelineEntries.filter((e) => e.isStudy)),
    [allTimelineEntries, timelineShowAll]
  );

  const nonStudyCount = allTimelineEntries.length - allTimelineEntries.filter((e) => e.isStudy).length;
  const effectiveCurrentStreak = mergedCurrentStreak ?? report.kpis.currentStreak;
  const effectiveLongestStreak = mergedLongestStreak ?? report.kpis.longestStreak;

  const isLaptopLive =
    (report.profile.liveStatus === 'watching' ||
      report.profile.liveStatus === 'active' ||
      report.profile.liveStatus === 'paused') &&
    (report.profile.currentlyWatching?.source === 'youtube_com' ||
      report.profile.currentlyWatching?.source === 'browser' ||
      report.profile.currentlyWatching?.source === 'desktop' ||
      (report.profile.visibleSessions ?? []).some(
        (s) => s.source !== 'learning_hub' && s.source !== 'mobile'
      ));

  return (
    <div className="space-y-5">
      {/* Tabs + Time Filter Row */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border p-1"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
          role="tablist"
          aria-label="Study report sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'study'}
            onClick={() => onActiveTabChange('study')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'study'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            style={activeTab === 'study' ? undefined : { color: 'var(--text-secondary)' }}
          >
            <Activity className="h-3.5 w-3.5" />
            Study Report
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'laptop'}
            onClick={() => onActiveTabChange('laptop')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'laptop'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            style={activeTab === 'laptop' ? undefined : { color: 'var(--text-secondary)' }}
          >
            <Laptop className="h-3.5 w-3.5" />
            Laptop
            {isLaptopLive && (
              <span
                className="live-dot-blink h-1.5 w-1.5 rounded-full bg-red-500"
                aria-label="Live on laptop"
              />
            )}
          </button>

          {(Boolean(report.profile.mobileLastConnectedAt) ||
            (report.mobileActivity?.logs.length ?? 0) > 0 ||
            report.access.isOwner ||
            mode === 'owner') && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'mobile'}
              onClick={() => onActiveTabChange('mobile')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'mobile'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={activeTab === 'mobile' ? undefined : { color: 'var(--text-secondary)' }}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Mobile
              {isMobileStateLive(report.profile.mobileState) && (
                <span
                  className="live-dot-blink h-1.5 w-1.5 rounded-full bg-emerald-500"
                  aria-label="Live on mobile"
                />
              )}
            </button>
          )}

          {report.coding.hasCoding && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'coding'}
              onClick={() => onActiveTabChange('coding')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'coding'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={activeTab === 'coding' ? undefined : { color: 'var(--text-secondary)' }}
            >
              <Code2 className="h-3.5 w-3.5" />
              Coding &amp; Dev
            </button>
          )}
        </div>

        {(activeTab === 'study' || activeTab === 'laptop' || activeTab === 'mobile') && (
          <div className="flex flex-wrap items-center gap-1.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onRangeChange(opt.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  range === opt.id
                    ? 'border-rose-500/40 bg-rose-500/12 text-rose-500'
                    : 'btn-secondary'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {range === 'date' && (
              <label
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="date"
                  value={selectedDate}
                  max={report.window.todayKey}
                  onChange={(e) => {
                    if (e.target.value) onSelectedDateChange(e.target.value);
                  }}
                  className="bg-transparent font-mono text-xs focus:outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </label>
            )}
          </div>
        )}
      </div>

      {/* STUDY REPORT TAB */}
      {activeTab === 'study' && (
        <div className="space-y-5">
          {/* 4 Crisp KPI Cards */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="surface-card rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Total Study Time
                </span>
                <Clock className="h-4 w-4 text-rose-500" />
              </div>
              <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {formatWatchDuration(report.kpis.totalSeconds, report.kpis.totalMinutes)}
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {report.kpis.studyBreakdown &&
                ((report.kpis.studyBreakdown.laptopStudySeconds ?? 0) > 0 ||
                  (report.kpis.studyBreakdown.mobileStudySeconds ?? 0) > 0)
                  ? (() => {
                      const sbSummary = report.kpis.sourceBreakdown
                        ? buildSourceBreakdownSummary(report.kpis.sourceBreakdown)
                        : null;
                      const excluded = sbSummary?.laptopNonStudySecs ?? 0;
                      const base = `Hub ${formatWatchDuration(report.kpis.studyBreakdown.hubSeconds)} + Laptop ${formatWatchDuration(report.kpis.studyBreakdown.laptopStudySeconds)}${
                        (report.kpis.studyBreakdown.mobileStudySeconds ?? 0) > 0
                          ? ` + Mobile ${formatWatchDuration(report.kpis.studyBreakdown.mobileStudySeconds)}`
                          : ''
                      }`;
                      return excluded > 0
                        ? `${base} • ${formatWatchDuration(excluded)} non-study excluded`
                        : base;
                    })()
                  : report.window.startDate === report.window.endDate
                    ? report.window.startDate
                    : `${report.window.startDate} → ${report.window.endDate}`}
              </p>
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Goal Attainment
                </span>
                <Target className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {report.kpis.goalPercent}%
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Target: {formatStudyMinutes(report.kpis.goalTargetMinutes)}
              </p>
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Lectures Completed
                </span>
                <CheckCircle2 className="h-4 w-4 text-cyan-500" />
              </div>
              <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {report.kpis.lecturesCompleted}
                <span className="ml-1.5 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                  / {report.kpis.lecturesWatched} watched
                </span>
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                In selected window
              </p>
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Current Streak
                </span>
                <Flame className="h-4 w-4 text-amber-500" />
              </div>
              <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {effectiveCurrentStreak}
                <span className="ml-1 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                  days
                </span>
              </p>
              <p className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                <Award className="h-3.5 w-3.5 text-violet-400" />
                Best: {effectiveLongestStreak} days
              </p>
            </div>
          </section>

          {/* Charts Row: Daily Study Trend + Subject Breakdown */}
          <section className="grid gap-5 lg:grid-cols-2">
            <div className="surface-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-rose-500" />
                  <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Daily Study Trend
                  </h2>
                </div>
                {hasStackedDeviceData && (
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-[2px] bg-rose-500" />
                      Hub
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-[2px] bg-emerald-500" />
                      Laptop
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-[2px] bg-sky-500" />
                      Mobile
                    </span>
                  </div>
                )}
              </div>

              {trendSeries.every((d) => d.minutes === 0) ? (
                <div className="flex h-52 flex-col items-center justify-center text-center px-4">
                  <Clock className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No watch minutes recorded across this window yet.
                  </p>
                </div>
              ) : hasStackedDeviceData ? (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={16}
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
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <Bar dataKey="hubMinutes" name="Hub (min)" stackId="study" fill="#f43f5e" maxBarSize={22} />
                      <Bar dataKey="laptopMinutes" name="Laptop (min)" stackId="study" fill="#10b981" maxBarSize={22} />
                      <Bar dataKey="mobileMinutes" name="Mobile (min)" stackId="study" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="monitorMinutesGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={16}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="minutes"
                        name="Minutes Studied"
                        stroke="#f43f5e"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#monitorMinutesGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-emerald-500" />
                <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  Subject Breakdown
                </h2>
              </div>

              {report.subjectBreakdown.length === 0 ? (
                <div className="flex h-52 flex-col items-center justify-center text-center px-4">
                  <BookOpen className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No subjects logged in this time range.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
                  {report.subjectBreakdown.map((item, idx) => {
                    const pct = Math.round((item.minutes / maxSubjectMinutes) * 100);
                    return (
                      <div key={item.subject} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {item.subject}
                          </span>
                          <span className="font-mono-stats shrink-0" style={{ color: 'var(--text-secondary)' }}>
                            {formatStudyMinutes(item.minutes)} • {item.completed}/{item.lectures} done
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                          <div
                            className={`h-full rounded-full ${SUBJECT_BAR_COLORS[idx % SUBJECT_BAR_COLORS.length]}`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Time by Source (Study Breakdown) */}
          {report.kpis.sourceBreakdown && (() => {
            const summary = buildSourceBreakdownSummary(report.kpis.sourceBreakdown);
            const totalStudy = Math.max(1, summary.totalStudySecs);
            return (
              <section className="surface-card rounded-2xl p-5 space-y-3.5" data-testid="time-by-source-card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                      Time by Source (Study Breakdown)
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Per-platform productive study time counted toward your daily goal
                    </p>
                  </div>
                  <div
                    className="font-mono-stats inline-flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span className="text-rose-500">Total ({formatWatchDuration(summary.totalStudySecs)})</span>
                    <span style={{ color: 'var(--text-muted)' }}>=</span>
                    <span>Hub ({formatWatchDuration(summary.hubSecs)})</span>
                    <span style={{ color: 'var(--text-muted)' }}>+</span>
                    <span className="text-emerald-500">Laptop ({formatWatchDuration(summary.laptopStudySecs)})</span>
                    {summary.mobileStudySecs > 0 && (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>+</span>
                        <span className="text-sky-400">Mobile ({formatWatchDuration(summary.mobileStudySecs)})</span>
                      </>
                    )}
                  </div>
                </div>

                {summary.activeSources.length > 0 && (
                  <div className="flex h-3 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                    {summary.activeSources.map((s) => (
                      <div
                        key={s.key}
                        className={`h-full ${s.color}`}
                        style={{ width: `${Math.max(2, Math.round((s.secs / totalStudy) * 100))}%` }}
                        title={`${s.label}: ${formatWatchDuration(s.secs)}`}
                      />
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {summary.sources.map((s) => (
                    <div
                      key={s.key}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${s.secs > 0 ? '' : 'opacity-55'}`}
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${s.color}`} />
                        <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                          {s.label}
                        </span>
                      </span>
                      <span
                        className={`font-mono-stats shrink-0 font-semibold ${s.secs > 0 ? s.text : ''}`}
                        style={s.secs > 0 ? undefined : { color: 'var(--text-muted)' }}
                      >
                        {formatWatchDuration(s.secs)}
                      </span>
                    </div>
                  ))}
                </div>

                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Songs, Shorts, social/entertainment sites, and uncategorized desktop apps are tracked in the <strong>Laptop</strong> tab and excluded from Study Hours.
                </p>
              </section>
            );
          })()}

          {/* Chronological All-Day Activity Timeline */}
          <section className="surface-card rounded-2xl overflow-hidden" data-testid="all-day-timeline-card">
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  All-Day Activity Timeline
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {visibleTimeline.length} {timelineShowAll ? 'total' : 'study'} item
                  {visibleTimeline.length === 1 ? '' : 's'} across Hub, Laptop &amp; Mobile
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTimelineShowAll((prev) => !prev)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  timelineShowAll
                    ? 'border-amber-500/40 bg-amber-500/12 text-amber-600 dark:text-amber-400'
                    : 'btn-secondary'
                }`}
              >
                {timelineShowAll ? 'Showing All (Study + Non-Study)' : `Show All (incl. ${nonStudyCount} non-study)`}
              </button>
            </div>

            {visibleTimeline.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-1">
                <Clock className="mx-auto h-6 w-6 opacity-35" style={{ color: 'var(--text-muted)' }} />
                <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  No {timelineShowAll ? '' : 'study '}activity logged for this range
                </p>
                {!timelineShowAll && nonStudyCount > 0 && (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Toggle &ldquo;Show All&rdquo; above to view {nonStudyCount} non-study item{nonStudyCount === 1 ? '' : 's'}.
                  </p>
                )}
              </div>
            ) : (
              <div className="divide-y max-h-[420px] overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
                {visibleTimeline.slice(0, 60).map((entry) => {
                  const deviceClass =
                    entry.device === 'Hub'
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-500'
                      : entry.device === 'Laptop'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500'
                        : 'border-sky-500/35 bg-sky-500/10 text-sky-400';

                  return (
                    <div
                      key={entry.id}
                      className="flex flex-col gap-2.5 px-5 py-3 sm:flex-row sm:items-center sm:justify-between hover:bg-black/2 dark:hover:bg-white/2"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <PlatformLogo
                          sourceBucket={entry.sourceBucket}
                          domain={entry.domain}
                          source={
                            entry.device === 'Hub'
                              ? 'learning_hub'
                              : entry.device === 'Mobile'
                                ? 'mobile'
                                : 'browser'
                          }
                          size="sm"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate max-w-[460px] text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {entry.title}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${deviceClass}`}>
                              {entry.device}
                            </span>
                            {entry.isIncognito ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[10px] font-semibold text-rose-500">
                                <EyeOff className="h-2.5 w-2.5" />
                                Incognito
                              </span>
                            ) : entry.isShort ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[10px] font-semibold text-rose-500">
                                <Film className="h-2.5 w-2.5" />
                                Short
                              </span>
                            ) : entry.isCall ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                                <PhoneCall className="h-2.5 w-2.5" />
                                Call
                              </span>
                            ) : entry.isStudy ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                                Study
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-500">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                {entry.classification === 'entertainment' ? 'Entertainment' : entry.classification === 'distraction' ? 'Distraction' : 'Other'}
                              </span>
                            )}
                            {entry.subtitle && <span className="truncate max-w-[260px]">{entry.subtitle}</span>}
                            <span className="font-mono">
                              • {entry.studyDate} {formatClockTime(entry.timestampIso)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                        <span className="font-mono-stats text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          {formatWatchDuration(entry.seconds)}
                        </span>
                        {entry.url && (
                          <a
                            href={entry.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${entry.title}`}
                            className="btn-secondary rounded-lg p-1.5"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Study Consistency Heatmap (standard view for /u/:handle; /dashboard supplies merged librarySection) */}
          {showBuiltinHeatmap && (
            <section
              data-testid="study-heatmap-section"
              className="surface-card rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-rose-500" />
                <div>
                  <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Study Consistency Heatmap
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    20-week daily watch-time record
                  </p>
                </div>
              </div>
              <StudyHeatmap data={studyHeatmapData} weeks={20} accent="study" unitLabel="m studied" />
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Includes My Learning Hub, IITM BS Portal, coding judges, GitHub, Desktop IDEs/Terminal/PDFs, AI tools, docs/research, and YouTube Study. Entertainment, songs, Shorts, and distractions are excluded.
              </p>
            </section>
          )}

          {/* Optional Hub Library Analytics Section (used on /dashboard) */}
          {librarySection}

          {/* Detailed Lecture Activity Log */}
          {showLectureLog && (
            <section className="surface-card rounded-2xl overflow-hidden">
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Lecture Activity Log
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {report.lectureLogs.length} lecture{report.lectureLogs.length === 1 ? '' : 's'} logged
                    {!report.profile.shareLectureTitles && !report.access.isOwner
                      ? ' • Titles hidden by privacy setting'
                      : ''}
                  </p>
                </div>
              </div>

              {report.lectureLogs.length === 0 ? (
                <div className="px-5 py-12 text-center space-y-1.5">
                  <BookOpen className="mx-auto h-6 w-6 opacity-40" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                    No lectures logged for this date range
                  </p>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Try switching to &ldquo;Last 7 Days&rdquo; or &ldquo;Last 30 Days&rdquo; above.
                  </p>
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {report.lectureLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-black/2 dark:hover:bg-white/2"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {log.thumbnailUrl ? (
                          <img
                            src={log.thumbnailUrl}
                            alt={log.title}
                            loading="lazy"
                            className="h-12 w-20 shrink-0 rounded-lg object-cover border"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                        ) : (
                          <div
                            className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg border"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              backgroundColor: 'var(--bg-canvas)',
                            }}
                          >
                            <Play className="h-4 w-4 opacity-50" style={{ color: 'var(--text-muted)' }} />
                          </div>
                        )}

                        <div className="min-w-0 space-y-0.5">
                          <p className="line-clamp-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {log.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            <span
                              className="rounded px-1.5 py-0.5 font-medium"
                              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                            >
                              {log.subjectName}
                            </span>
                            {log.channelName && <span>{log.channelName}</span>}
                            {log.playlistTitle && <span className="truncate max-w-[200px]">• {log.playlistTitle}</span>}
                            <span>• {log.studyDate} {formatClockTime(log.lastWatchedAt)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5 self-end sm:self-center">
                        <span className="font-mono-stats text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                          {formatWatchDuration(log.secondsWatched, log.minutesWatched)}
                          {log.durationSeconds ? ` / ${formatTimestamp(log.durationSeconds)}` : ''}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            log.completed
                              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                              : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                          }`}
                        >
                          {log.completed ? 'Completed' : 'In Progress'}
                        </span>

                        {log.videoId && (
                          <a
                            href={`https://www.youtube.com/watch?v=${encodeURIComponent(log.videoId)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Open lecture on YouTube"
                            className="btn-secondary rounded-lg p-1.5"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* LAPTOP TAB (BROWSER + DESKTOP APPS) */}
      {activeTab === 'laptop' && (
        <BrowserActivityTab
          data={report.browserActivity}
          shareLectureTitles={report.profile.shareLectureTitles}
          isOwner={report.access.isOwner || mode === 'owner'}
        />
      )}

      {/* MOBILE TAB (ANDROID COMPANION APK) */}
      {activeTab === 'mobile' && (
        <MobileActivityTab
          data={report.mobileActivity}
          mobileState={report.profile.mobileState}
          shareLectureTitles={report.profile.shareLectureTitles}
          isOwner={report.access.isOwner || mode === 'owner'}
        />
      )}

      {/* CODING & DEV TAB (ONLY IF CONFIGURED!) */}
      {activeTab === 'coding' && report.coding.hasCoding && (
        <CodingStatsTab
          codolioUsername={report.coding.codolioUsername}
          leetcodeUsername={report.coding.leetcodeUsername}
          githubUsername={report.coding.githubUsername}
          leetcode={report.coding.leetcode}
          github={report.coding.github}
          isSyncing={isSyncingCoding}
          syncWarnings={syncWarnings}
          onSync={onSyncCoding}
        />
      )}
    </div>
  );
}
