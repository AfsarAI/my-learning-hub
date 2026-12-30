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
  Smartphone,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MonitorRange, MonitorViewResponse } from '../../services/monitorService';
import { formatStudyMinutes } from '../../utils/format';
import {
  buildAllDayTimeline,
  buildSourceBreakdownSummary,
  formatWatchDuration,
} from '../../utils/monitorTimeline';
import { BrowserActivityTab } from '../monitor/BrowserActivityTab';
import { CodingStatsTab } from '../monitor/CodingStatsTab';
import { MobileActivityTab } from '../monitor/MobileActivityTab';
import { PlatformLogo } from '../monitor/PlatformLogo';

export type DashboardReportTab = 'study' | 'laptop' | 'mobile' | 'coding';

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

interface TrendDatum {
  date: string;
  minutes: number;
  hubMinutes: number;
  laptopMinutes: number;
  mobileMinutes: number;
  lectures: number;
  completed: number;
}

function DailyTrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: TrendDatum }>;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div
      className="rounded-xl border px-3 py-2 text-xs shadow-lg space-y-1"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
        color: 'var(--text-primary)',
      }}
    >
      <p className="font-semibold">{item.date}</p>
      <p className="font-mono-stats font-bold text-rose-500">
        Total: {formatStudyMinutes(item.minutes)}
      </p>
      <div className="space-y-0.5 pt-0.5 text-[11px] font-mono-stats" style={{ color: 'var(--text-secondary)' }}>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            Hub (Drive)
          </span>
          <span>{formatStudyMinutes(item.hubMinutes)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Laptop
          </span>
          <span>{formatStudyMinutes(item.laptopMinutes)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-500" />
            Mobile
          </span>
          <span>{formatStudyMinutes(item.mobileMinutes)}</span>
        </div>
      </div>
    </div>
  );
}

interface DashboardMonitorSectionProps {
  report: MonitorViewResponse;
  range: MonitorRange;
  onRangeChange: (next: MonitorRange) => void;
  selectedDate: string;
  onSelectedDateChange: (date: string) => void;
  activeTab: DashboardReportTab;
  onActiveTabChange: (tab: DashboardReportTab) => void;
  isSyncingCoding: boolean;
  syncWarnings: string[];
  onSyncCoding: () => void;
  mergedCurrentStreak: number;
  mergedLongestStreak: number;
  localHubTodayMinutes: number;
}

export function DashboardMonitorSection({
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
  localHubTodayMinutes,
}: DashboardMonitorSectionProps) {
  const [timelineShowAll, setTimelineShowAll] = useState(false);

  const trendSeries = useMemo<TrendDatum[]>(() => {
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

  const maxSubjectMinutes = useMemo(() => {
    if (report.subjectBreakdown.length === 0) return 1;
    return Math.max(1, ...report.subjectBreakdown.map((s) => s.minutes));
  }, [report.subjectBreakdown]);

  const sbSummary = useMemo(
    () =>
      report.kpis.sourceBreakdown
        ? buildSourceBreakdownSummary(report.kpis.sourceBreakdown)
        : null,
    [report.kpis.sourceBreakdown]
  );

  const allTimelineEntries = useMemo(() => buildAllDayTimeline(report), [report]);
  const nonStudyEntriesCount = useMemo(
    () => allTimelineEntries.filter((e) => !e.isStudy).length,
    [allTimelineEntries]
  );
  const visibleTimeline = useMemo(
    () => (timelineShowAll ? allTimelineEntries : allTimelineEntries.filter((e) => e.isStudy)),
    [allTimelineEntries, timelineShowAll]
  );

  const totalStudySubtitle = useMemo(() => {
    const sb = report.kpis.studyBreakdown;
    const laptopExcludedSecs = sbSummary?.laptopNonStudySecs ?? 0;
    if (sb && ((sb.laptopStudySeconds ?? 0) > 0 || (sb.mobileStudySeconds ?? 0) > 0)) {
      const parts = [
        `Hub ${formatWatchDuration(sb.hubSeconds)}`,
        `Laptop ${formatWatchDuration(sb.laptopStudySeconds)}`,
      ];
      if ((sb.mobileStudySeconds ?? 0) > 0) {
        parts.push(`Mobile ${formatWatchDuration(sb.mobileStudySeconds)}`);
      }
      const eq = parts.join(' + ');
      return laptopExcludedSecs > 0
        ? `${eq} • ${formatWatchDuration(laptopExcludedSecs)} non-study excluded`
        : eq;
    }
    if (report.window.startDate === report.window.endDate) {
      return report.window.startDate;
    }
    return `${report.window.startDate} → ${report.window.endDate}`;
  }, [report.kpis.studyBreakdown, report.window.endDate, report.window.startDate, sbSummary]);

  const hasTrendData = trendSeries.some((d) => d.minutes > 0);
  const showMobileTab =
    Boolean(report.profile.mobileLastConnectedAt) ||
    (report.mobileActivity?.logs.length ?? 0) > 0 ||
    report.access.isOwner;

  return (
    <div className="space-y-5" data-testid="dashboard-monitor-section">
      {/* Tabs + Date Window Pills (Strictly for allowlisted monitor users) */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border p-1"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
          role="tablist"
          aria-label="Cross-device study report sections"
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
          </button>

          {showMobileTab && (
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

      {/* STUDY REPORT TAB (Native /dashboard cards + smooth AreaChart!) */}
      {activeTab === 'study' && (
        <div className="space-y-5">
          {/* 4 Clean KPI Cards */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Total Study Time
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/12 text-rose-500">
                  <Clock className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 space-y-1">
                <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {formatWatchDuration(report.kpis.totalSeconds, report.kpis.totalMinutes)}
                </p>
                <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {totalStudySubtitle}
                </p>
              </div>
            </div>

            <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Goal Attainment
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
                  <Target className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 space-y-1">
                <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {report.kpis.goalPercent}%
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Target: {formatStudyMinutes(report.kpis.goalTargetMinutes)}
                </p>
              </div>
            </div>

            <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Lectures Completed
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-500">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 space-y-1">
                <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {report.kpis.lecturesCompleted}
                  <span className="ml-1.5 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                    / {report.kpis.lecturesWatched} watched
                  </span>
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  In selected window
                </p>
              </div>
            </div>

            <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Current Streak
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
                  <Flame className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {mergedCurrentStreak}
                  <span className="ml-1 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                    days
                  </span>
                </p>
                <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  <Award className="h-3.5 w-3.5 text-violet-400" />
                  Best: {mergedLongestStreak}
                </span>
              </div>
            </div>
          </section>

          {/* Daily Study Trend (Smooth AreaChart with Hub/Laptop/Mobile tooltip) + Subject Breakdown */}
          <section className="grid gap-5 lg:grid-cols-2">
            <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4.5 w-4.5 text-rose-500" />
                  <div>
                    <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                      Daily Study Trend
                    </h2>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Hover any day for Hub, Laptop &amp; Mobile breakdown
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    Combined
                  </span>
                </div>
              </div>

              {!hasTrendData ? (
                <div className="flex h-52 flex-col items-center justify-center text-center px-4">
                  <Clock className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No study minutes recorded across this window yet.
                  </p>
                </div>
              ) : (
                <div className="h-52 w-full" data-testid="dashboard-daily-trend-area">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendSeries} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="dashDailyTrendGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.34} />
                          <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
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
                      <Tooltip content={<DailyTrendTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="minutes"
                        name="Total Study (min)"
                        stroke="#f43f5e"
                        strokeWidth={2.25}
                        fillOpacity={1}
                        fill="url(#dashDailyTrendGrad)"
                        dot={{ r: 3, fill: '#f43f5e', strokeWidth: 0 }}
                        activeDot={{ r: 5, fill: '#f43f5e', stroke: 'var(--bg-surface)', strokeWidth: 2 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4.5 w-4.5 text-emerald-500" />
                <div>
                  <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Subject Breakdown
                  </h2>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Logged lecture &amp; study subjects in window
                  </p>
                </div>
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

          {/* Time by Source (Study Breakdown) with Explicit Drive vs Supabase Attribution */}
          {sbSummary && (
            <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-3.5" data-testid="time-by-source-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Time by Source (Study Breakdown)
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Hub history is backed up in Google Drive ({formatStudyMinutes(localHubTodayMinutes)} local today) • Laptop &amp; Mobile sync read-only from Supabase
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
                  <span className="text-rose-500">Total ({formatWatchDuration(sbSummary.totalStudySecs)})</span>
                  <span style={{ color: 'var(--text-muted)' }}>=</span>
                  <span>Hub (Drive) ({formatWatchDuration(sbSummary.hubSecs)})</span>
                  <span style={{ color: 'var(--text-muted)' }}>+</span>
                  <span className="text-emerald-500">Laptop ({formatWatchDuration(sbSummary.laptopStudySecs)})</span>
                  {sbSummary.mobileStudySecs > 0 && (
                    <>
                      <span style={{ color: 'var(--text-muted)' }}>+</span>
                      <span className="text-sky-400">Mobile ({formatWatchDuration(sbSummary.mobileStudySecs)})</span>
                    </>
                  )}
                </div>
              </div>

              {sbSummary.activeSources.length > 0 && (
                <div className="flex h-3 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                  {sbSummary.activeSources.map((s) => (
                    <div
                      key={s.key}
                      className={`h-full ${s.color}`}
                      style={{
                        width: `${Math.max(2, Math.round((s.secs / Math.max(1, sbSummary.totalStudySecs)) * 100))}%`,
                      }}
                      title={`${s.label}: ${formatWatchDuration(s.secs)}`}
                    />
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {sbSummary.sources.map((s) => (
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
                {sbSummary.laptopNonStudySecs > 0
                  ? `${formatWatchDuration(sbSummary.laptopNonStudySecs)} of Laptop non-study activity (songs, Shorts, distractions, and uncategorized sites/apps) is excluded from Study Hours and shown in the Laptop tab.`
                  : 'Songs, Shorts, social/entertainment sites, and uncategorized desktop apps are tracked in the Laptop tab and excluded from Study Hours.'}
              </p>
            </section>
          )}

          {/* Compact Chronological Daily Study Log / Timeline */}
          <section className="surface-card rounded-2xl overflow-hidden" data-testid="daily-study-timeline-card">
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  Daily Study Log
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {visibleTimeline.length} {timelineShowAll ? 'total' : 'study'} item
                  {visibleTimeline.length === 1 ? '' : 's'} across Hub (Drive), Laptop &amp; Mobile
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
                {timelineShowAll
                  ? 'Showing All (Study + Non-Study)'
                  : `Show All (incl. ${nonStudyEntriesCount} non-study)`}
              </button>
            </div>

            {visibleTimeline.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-1">
                <Clock className="mx-auto h-6 w-6 opacity-35" style={{ color: 'var(--text-muted)' }} />
                <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  No {timelineShowAll ? '' : 'study '}activity logged for this range
                </p>
                {!timelineShowAll && nonStudyEntriesCount > 0 && (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Toggle &ldquo;Show All&rdquo; above to view {nonStudyEntriesCount} non-study item
                    {nonStudyEntriesCount === 1 ? '' : 's'}.
                  </p>
                )}
              </div>
            ) : (
              <div className="divide-y max-h-[380px] overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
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
                          <p className="truncate max-w-[460px] text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {entry.title}
                          </p>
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
                            ) : entry.isStudy ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                                Study
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-500">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                {entry.classification === 'entertainment'
                                  ? 'Entertainment'
                                  : entry.classification === 'distraction'
                                    ? 'Distraction'
                                    : 'Other'}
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
        </div>
      )}

      {/* LAPTOP TAB (Shared sub-view with reconciled Study / Non-Study / Total KPIs) */}
      {activeTab === 'laptop' && (
        <BrowserActivityTab
          data={report.browserActivity}
          shareLectureTitles={report.profile.shareLectureTitles}
          isOwner={report.access.isOwner}
        />
      )}

      {/* MOBILE TAB (Shared sub-view with reconciled Study / Non-Study / Total KPIs) */}
      {activeTab === 'mobile' && (
        <MobileActivityTab
          data={report.mobileActivity}
          mobileState={report.profile.mobileState}
          shareLectureTitles={report.profile.shareLectureTitles}
          isOwner={report.access.isOwner}
        />
      )}

      {/* CODING & DEV TAB (ONLY when configured) */}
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
