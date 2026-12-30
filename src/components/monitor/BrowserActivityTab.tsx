import {
  AlertTriangle,
  Bot,
  Clock,
  Code2,
  ExternalLink,
  FileText,
  Film,
  GitBranch,
  Globe,
  GraduationCap,
  Laptop,
  Monitor,
  Sparkles,
  Terminal,
  Tv,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BrowserActivityData,
  BrowserActivityLogView,
} from '../../services/monitorService';
import { formatRelativeTime, formatStudyMinutes, formatTimestamp } from '../../utils/format';

interface BrowserActivityTabProps {
  data: BrowserActivityData | undefined;
  shareLectureTitles: boolean;
  isOwner: boolean;
}

type FilterPill =
  | 'all'
  | 'youtube'
  | 'iitm'
  | 'coding'
  | 'github'
  | 'ai'
  | 'desktop'
  | 'distractions'
  | 'shorts';

function formatSecDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return '0s';
  if (s < 60) return `${s}s`;
  if (s < 120) {
    const rem = s % 60;
    return rem > 0 ? `1m ${rem}s` : '1m';
  }
  return formatStudyMinutes(Math.round(s / 60));
}

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatShortDate(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const BUCKET_META: Record<string, { label: string; badgeClass: string }> = {
  yt_study: { label: 'YouTube Study', badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500' },
  yt_entertainment: { label: 'YouTube Ent.', badgeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-500' },
  yt_shorts: { label: 'Short', badgeClass: 'border-rose-500/40 bg-rose-500/12 text-rose-500' },
  iitm: { label: 'IITM Portal', badgeClass: 'border-indigo-500/35 bg-indigo-500/12 text-indigo-400' },
  leetcode: { label: 'LeetCode', badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500' },
  coding_other: { label: 'Coding', badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500' },
  github: { label: 'GitHub', badgeClass: 'border-violet-500/35 bg-violet-500/12 text-violet-400' },
  chatgpt: { label: 'ChatGPT', badgeClass: 'border-teal-500/35 bg-teal-500/12 text-teal-400' },
  gemini: { label: 'Gemini', badgeClass: 'border-sky-500/35 bg-sky-500/12 text-sky-400' },
  other_ai: { label: 'AI / Cloud', badgeClass: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-400' },
  docs_research: { label: 'Docs & Research', badgeClass: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-400' },
  desktop_ide: { label: 'IDE / Coding', badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500' },
  desktop_dev: { label: 'Terminal / Dev', badgeClass: 'border-sky-500/35 bg-sky-500/12 text-sky-400' },
  desktop_docs: { label: 'Docs / PDFs', badgeClass: 'border-violet-500/35 bg-violet-500/12 text-violet-400' },
  desktop_other: { label: 'Desktop App', badgeClass: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-400' },
  mobile_study: { label: 'Mobile Study', badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500' },
  mobile_other: { label: 'Mobile App', badgeClass: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-400' },
  distraction: { label: 'Distraction', badgeClass: 'border-amber-500/45 bg-amber-500/15 text-amber-500' },
  other: { label: 'Browsing', badgeClass: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-400' },
};

function renderItemIcon(log: BrowserActivityLogView) {
  if (log.sourceKind === 'youtube_com') return <Tv className="h-4 w-4 text-red-500" />;
  if (log.sourceBucket === 'iitm') return <GraduationCap className="h-4 w-4 text-indigo-400" />;
  if (log.sourceBucket === 'leetcode' || log.sourceBucket === 'coding_other' || log.sourceBucket === 'desktop_ide') return <Code2 className="h-4 w-4 text-emerald-500" />;
  if (log.sourceBucket === 'desktop_dev') return <Terminal className="h-4 w-4 text-sky-400" />;
  if (log.sourceBucket === 'desktop_docs') return <FileText className="h-4 w-4 text-violet-400" />;
  if (log.sourceBucket === 'desktop_other') return <Monitor className="h-4 w-4 text-zinc-400" />;
  if (log.sourceBucket === 'github') return <GitBranch className="h-4 w-4 text-violet-400" />;
  if (log.sourceBucket === 'chatgpt') return <Bot className="h-4 w-4 text-teal-400" />;
  if (log.sourceBucket === 'gemini' || log.sourceBucket === 'other_ai') return <Sparkles className="h-4 w-4 text-sky-400" />;
  if (log.sourceBucket === 'distraction') return <AlertTriangle className="h-4 w-4 text-amber-500" />;
  return <Globe className="h-4 w-4 opacity-70" style={{ color: 'var(--text-muted)' }} />;
}

export function BrowserActivityTab({
  data,
  shareLectureTitles,
  isOwner,
}: BrowserActivityTabProps) {
  const [filter, setFilter] = useState<FilterPill>('all');

  const summary = data?.summary ?? {
    totalSeconds: 0,
    studySeconds: 0,
    distractionSeconds: 0,
    shortsSeconds: 0,
    otherSeconds: 0,
    totalItems: 0,
    studyItems: 0,
    distractionItems: 0,
    shortsCount: 0,
    otherItems: 0,
  };

  const logs = data?.logs ?? [];
  const topSites = data?.topSites ?? [];

  const filteredLogs = useMemo(() => {
    switch (filter) {
      case 'youtube':
        return logs.filter((l) => l.sourceKind === 'youtube_com');
      case 'iitm':
        return logs.filter((l) => l.sourceBucket === 'iitm');
      case 'coding':
        return logs.filter((l) => l.sourceBucket === 'leetcode' || l.sourceBucket === 'coding_other');
      case 'github':
        return logs.filter((l) => l.sourceBucket === 'github');
      case 'ai':
        return logs.filter((l) => l.sourceBucket === 'chatgpt' || l.sourceBucket === 'gemini' || l.sourceBucket === 'other_ai');
      case 'desktop':
        return logs.filter((l) => l.sourceKind === 'desktop' || l.sourceBucket.startsWith('desktop_'));
      case 'distractions':
        return logs.filter((l) => l.classification === 'distraction' || l.sourceBucket === 'yt_entertainment');
      case 'shorts':
        return logs.filter((l) => l.isShort || l.sourceBucket === 'yt_shorts');
      default:
        return logs;
    }
  }, [logs, filter]);

  const splitPcts = useMemo(() => {
    const total = summary.totalSeconds;
    if (total <= 0) return { study: 0, distraction: 0, shorts: 0, other: 0 };
    return {
      study: Math.round((summary.studySeconds / total) * 100),
      distraction: Math.round((summary.distractionSeconds / total) * 100),
      shorts: Math.round((summary.shortsSeconds / total) * 100),
      other: Math.round((summary.otherSeconds / total) * 100),
    };
  }, [summary]);

  const chartSeries = useMemo(() => {
    return (data?.dailyBreakdown ?? []).map((d) => ({
      date: formatShortDate(d.date),
      Study: d.studyMinutes,
      Distractions: d.distractionMinutes,
      Shorts: d.shortsMinutes,
      Other: d.otherMinutes,
    }));
  }, [data?.dailyBreakdown]);

  const hasChartData = chartSeries.some(
    (d) => d.Study > 0 || d.Distractions > 0 || d.Shorts > 0 || d.Other > 0
  );

  const filterPills: Array<{ id: FilterPill; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'youtube', label: 'YouTube.com' },
    { id: 'iitm', label: 'IITM Portal' },
    { id: 'coding', label: 'LeetCode & Coding' },
    { id: 'github', label: 'GitHub' },
    { id: 'ai', label: 'ChatGPT & Gemini' },
    { id: 'desktop', label: 'Desktop Apps' },
    { id: 'distractions', label: 'Distractions' },
    { id: 'shorts', label: 'Shorts' },
  ];

  const maxSiteSec = Math.max(1, ...topSites.map((s) => s.seconds));

  return (
    <div className="space-y-5">
      {/* Header Status Strip: Browser Extension + Ubuntu Desktop Agent */}
      <div className="surface-card flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-rose-500">
            <Laptop className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Laptop Activity (Browser + Desktop Apps)
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Unified accountability feed for Browser Extension v2.1 (YouTube, IITM, LeetCode, GitHub, AI tools) and Ubuntu Desktop Agent (AntiGravity, VS Code, Terminal, PDFs).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {data?.extConnected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {data.extLastConnectedAt
                ? `Browser Ext: ${formatRelativeTime(data.extLastConnectedAt)}`
                : 'Browser Ext: Paired'}
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              Browser Ext: Not paired
            </span>
          )}
          {data?.desktopConnected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/35 bg-sky-500/12 px-3 py-1 text-[11px] font-semibold text-sky-400">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              {data.desktopLastConnectedAt
                ? `Desktop Agent: ${formatRelativeTime(data.desktopLastConnectedAt)}`
                : 'Desktop Agent: Active'}
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              Desktop Agent: Not configured
            </span>
          )}
        </div>
      </div>

      {/* 4 Crisp Accountability KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Total Tracked
            </span>
            <Clock className="h-4 w-4 text-sky-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {formatSecDuration(summary.totalSeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {summary.totalItems} item{summary.totalItems === 1 ? '' : 's'} in window
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Productive / Study
            </span>
            <GraduationCap className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-emerald-500">
            {formatSecDuration(summary.studySeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {summary.studyItems} item{summary.studyItems === 1 ? '' : 's'} • Counted in Study Hours
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Distractions &amp; Songs
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-amber-500">
            {formatSecDuration(summary.distractionSeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {summary.distractionItems} item{summary.distractionItems === 1 ? '' : 's'} • Excluded from study
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              YouTube Shorts
            </span>
            <Film className="h-4 w-4 text-rose-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-rose-500">
            {formatSecDuration(summary.shortsSeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {summary.shortsCount} Short{summary.shortsCount === 1 ? '' : 's'} • Excluded from study
          </p>
        </div>
      </section>

      {/* Split Bar + Stacked Daily Trend + Top Sites */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Study vs. Distraction Split
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Share of tracked Laptop activity (Browser + Desktop apps)
            </p>
          </div>

          {summary.totalSeconds <= 0 ? (
            <div className="flex h-36 flex-col items-center justify-center text-center px-4">
              <Globe className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No Laptop activity recorded in this window yet.
              </p>
            </div>
          ) : (
            <div className="space-y-4 pt-1">
              <div className="flex h-4 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                {summary.studySeconds > 0 && <div className="h-full bg-emerald-500" style={{ width: `${Math.max(2, splitPcts.study)}%` }} />}
                {summary.distractionSeconds > 0 && <div className="h-full bg-amber-500" style={{ width: `${Math.max(2, splitPcts.distraction)}%` }} />}
                {summary.shortsSeconds > 0 && <div className="h-full bg-rose-500" style={{ width: `${Math.max(2, splitPcts.shorts)}%` }} />}
                {summary.otherSeconds > 0 && <div className="h-full bg-zinc-400" style={{ width: `${Math.max(2, splitPcts.other)}%` }} />}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="text-[10px] font-semibold text-emerald-500">Study</span>
                  <p className="font-mono-stats mt-0.5 text-base font-bold" style={{ color: 'var(--text-primary)' }}>{splitPcts.study}%</p>
                </div>
                <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="text-[10px] font-semibold text-amber-500">Distract.</span>
                  <p className="font-mono-stats mt-0.5 text-base font-bold" style={{ color: 'var(--text-primary)' }}>{splitPcts.distraction}%</p>
                </div>
                <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="text-[10px] font-semibold text-rose-500">Shorts</span>
                  <p className="font-mono-stats mt-0.5 text-base font-bold" style={{ color: 'var(--text-primary)' }}>{splitPcts.shorts}%</p>
                </div>
                <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>Other</span>
                  <p className="font-mono-stats mt-0.5 text-base font-bold" style={{ color: 'var(--text-primary)' }}>{splitPcts.other}%</p>
                </div>
              </div>
            </div>
          )}

          {topSites.length > 0 && (
            <div className="space-y-2 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Top Sites &amp; Apps
              </p>
              <div className="space-y-1.5">
                {topSites.slice(0, 5).map((site) => (
                  <div key={site.domain} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-mono" style={{ color: 'var(--text-primary)' }}>{site.domain}</span>
                      <span className="font-mono-stats" style={{ color: 'var(--text-secondary)' }}>{formatSecDuration(site.seconds)}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                      <div
                        className={`h-full rounded-full ${
                          site.classification === 'study'
                            ? 'bg-emerald-500'
                            : site.classification === 'shorts'
                              ? 'bg-rose-500'
                              : site.classification === 'entertainment' || site.classification === 'distraction'
                                ? 'bg-amber-500'
                                : 'bg-zinc-400'
                        }`}
                        style={{ width: `${Math.max(4, Math.round((site.seconds / maxSiteSec) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Daily Laptop Trend
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Stacked minutes: Study vs. Distractions vs. Shorts vs. Other
            </p>
          </div>

          {!hasChartData ? (
            <div className="flex h-48 flex-col items-center justify-center text-center px-4">
              <Clock className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Daily stacked trend will appear once Laptop activity syncs from Extension v2.1 or Desktop Agent.
              </p>
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                  <XAxis dataKey="date" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={14} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Bar dataKey="Study" stackId="br" fill="#10b981" />
                  <Bar dataKey="Distractions" stackId="br" fill="#f59e0b" />
                  <Bar dataKey="Shorts" stackId="br" fill="#f43f5e" />
                  <Bar dataKey="Other" stackId="br" fill="#71717a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Chronological Unified Timeline */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div
          className="flex flex-col gap-3 px-5 py-4 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                Laptop Timeline
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Showing {filteredLogs.length} of {logs.length} tracked item{logs.length === 1 ? '' : 's'}
                {!shareLectureTitles && !isOwner ? ' • Titles hidden by privacy setting' : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter browser activity">
            {filterPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  filter === pill.id
                    ? pill.id === 'distractions'
                      ? 'border-amber-500/45 bg-amber-500/12 text-amber-500'
                      : pill.id === 'shorts'
                        ? 'border-rose-500/45 bg-rose-500/12 text-rose-500'
                        : 'bg-zinc-900 text-white border-transparent dark:bg-zinc-100 dark:text-zinc-950'
                    : 'btn-secondary'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-5 py-12 text-center space-y-1.5">
            <Globe className="mx-auto h-6 w-6 opacity-40" style={{ color: 'var(--text-muted)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
              {logs.length === 0
                ? 'No Laptop activity logged yet'
                : 'No items match this filter in the selected date range'}
            </p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {logs.length === 0
                ? 'Reload Browser Extension v2.1 or install desktop-agent/ from /monitor to stream activity live.'
                : 'Select "All" above to see every tracked item.'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {filteredLogs.map((log) => {
              const bMeta = BUCKET_META[log.sourceBucket] ?? BUCKET_META.other;
              return (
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
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        {renderItemIcon(log)}
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      {log.url ? (
                        <a
                          href={log.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="line-clamp-1 text-sm font-semibold hover:text-rose-500 transition-colors"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {log.title}
                        </a>
                      ) : (
                        <p className="line-clamp-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {log.title}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        <span className="font-mono">{log.domain}</span>
                        {log.contextBadge && (
                          <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                            • {log.contextBadge}
                          </span>
                        )}
                        <span>• {log.studyDate} {formatClock(log.lastWatchedAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5 self-end sm:self-center">
                    <span className="font-mono-stats text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {formatSecDuration(log.secondsWatched)}
                      {log.durationSeconds ? ` / ${formatTimestamp(log.durationSeconds)}` : ''}
                    </span>

                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${bMeta.badgeClass}`}>
                      {bMeta.label}
                    </span>

                    {log.url && (
                      <a
                        href={log.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${log.title}`}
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

        <div
          className="border-t px-5 py-3 text-[11px]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          Detailed logs kept for {data?.retentionDays ?? 30} days • Daily totals &amp; heatmap saved permanently.
        </div>
      </section>
    </div>
  );
}
