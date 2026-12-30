import {
  AlertTriangle,
  Clock,
  ExternalLink,
  Film,
  GraduationCap,
  Play,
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
import type { VideoClassification, YouTubeActivityData } from '../../services/monitorService';
import { formatRelativeTime, formatStudyMinutes, formatTimestamp } from '../../utils/format';

interface YouTubeActivityTabProps {
  data: YouTubeActivityData | undefined;
  shareLectureTitles: boolean;
  isOwner: boolean;
}

type LogFilter = 'all' | VideoClassification;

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

const BADGE_CONFIG: Record<
  VideoClassification,
  { label: string; className: string }
> = {
  study: {
    label: 'Study',
    className: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
  },
  entertainment: {
    label: 'Entertainment',
    className: 'border-amber-500/40 bg-amber-500/12 text-amber-600 dark:text-amber-400',
  },
  shorts: {
    label: 'Short',
    className: 'border-rose-500/40 bg-rose-500/12 text-rose-500',
  },
};

export function YouTubeActivityTab({
  data,
  shareLectureTitles,
  isOwner,
}: YouTubeActivityTabProps) {
  const [filter, setFilter] = useState<LogFilter>('all');

  const summary = data?.summary ?? {
    totalSeconds: 0,
    studySeconds: 0,
    entertainmentSeconds: 0,
    shortsSeconds: 0,
    totalVideos: 0,
    studyVideos: 0,
    entertainmentVideos: 0,
    shortsCount: 0,
  };

  const logs = data?.logs ?? [];

  const filteredLogs = useMemo(() => {
    if (filter === 'all') return logs;
    return logs.filter((l) => l.classification === filter);
  }, [logs, filter]);

  const splitPcts = useMemo(() => {
    const total = summary.totalSeconds;
    if (total <= 0) return { study: 0, entertainment: 0, shorts: 0 };
    return {
      study: Math.round((summary.studySeconds / total) * 100),
      entertainment: Math.round((summary.entertainmentSeconds / total) * 100),
      shorts: Math.round((summary.shortsSeconds / total) * 100),
    };
  }, [summary]);

  const chartSeries = useMemo(() => {
    return (data?.dailyBreakdown ?? []).map((d) => ({
      date: formatShortDate(d.date),
      Study: d.studyMinutes,
      Entertainment: d.entertainmentMinutes,
      Shorts: d.shortsMinutes,
    }));
  }, [data?.dailyBreakdown]);

  const hasChartData = chartSeries.some(
    (d) => d.Study > 0 || d.Entertainment > 0 || d.Shorts > 0
  );

  return (
    <div className="space-y-5">
      {/* Companion Connection Notice */}
      <div className="surface-card flex flex-col gap-2 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/12 text-red-500">
            <Tv className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Direct YouTube.com Activity Log
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              100% transparent tracking via the Chrome/Brave Companion Extension. Only educational videos count toward official Study Hours.
            </p>
          </div>
        </div>
        <div className="shrink-0">
          {data?.extConnected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {data.extLastConnectedAt
                ? `Extension active ${formatRelativeTime(data.extLastConnectedAt)}`
                : 'Extension paired'}
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              Extension not paired yet
            </span>
          )}
        </div>
      </div>

      {/* 4 Crisp Accountability KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Total on YouTube.com
            </span>
            <Clock className="h-4 w-4 text-sky-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {formatSecDuration(summary.totalSeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {summary.totalVideos} video{summary.totalVideos === 1 ? '' : 's'} tracked
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Educational / Study
            </span>
            <GraduationCap className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-emerald-500">
            {formatSecDuration(summary.studySeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {summary.studyVideos} video{summary.studyVideos === 1 ? '' : 's'} • Counted in Study Hours
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Entertainment / Songs
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-amber-500">
            {formatSecDuration(summary.entertainmentSeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {summary.entertainmentVideos} video{summary.entertainmentVideos === 1 ? '' : 's'} • Excluded from study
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

      {/* Study vs. Distraction Split Bar + Stacked Daily Trend */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Study vs. Distraction Split
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Share of direct youtube.com time in selected window
            </p>
          </div>

          {summary.totalSeconds <= 0 ? (
            <div className="flex h-36 flex-col items-center justify-center text-center px-4">
              <Tv className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No youtube.com watch activity logged in this window yet.
              </p>
            </div>
          ) : (
            <div className="space-y-4 pt-2">
              <div
                className="flex h-4 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-canvas)' }}
              >
                {summary.studySeconds > 0 && (
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${Math.max(2, splitPcts.study)}%` }}
                    title={`Study: ${splitPcts.study}%`}
                  />
                )}
                {summary.entertainmentSeconds > 0 && (
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${Math.max(2, splitPcts.entertainment)}%` }}
                    title={`Entertainment: ${splitPcts.entertainment}%`}
                  />
                )}
                {summary.shortsSeconds > 0 && (
                  <div
                    className="h-full bg-rose-500"
                    style={{ width: `${Math.max(2, splitPcts.shorts)}%` }}
                    title={`Shorts: ${splitPcts.shorts}%`}
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-500">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Study
                  </span>
                  <p className="font-mono-stats mt-1 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {splitPcts.study}%
                  </p>
                </div>
                <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-500">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    Ent.
                  </span>
                  <p className="font-mono-stats mt-1 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {splitPcts.entertainment}%
                  </p>
                </div>
                <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-500">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    Shorts
                  </span>
                  <p className="font-mono-stats mt-1 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {splitPcts.shorts}%
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Daily YouTube.com Breakdown
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Stacked minutes: Study vs. Entertainment vs. Shorts
            </p>
          </div>

          {!hasChartData ? (
            <div className="flex h-36 flex-col items-center justify-center text-center px-4">
              <Clock className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Daily breakdown will appear once videos are watched with the companion extension.
              </p>
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={14}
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
                  <Bar dataKey="Study" stackId="yt" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Entertainment" stackId="yt" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Shorts" stackId="yt" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Chronological YouTube.com Activity Log with Viewer-Side Filter Pills */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div
          className="flex flex-col gap-3 px-5 py-4 border-b sm:flex-row sm:items-center sm:justify-between"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              YouTube.com Watch History
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Showing {filteredLogs.length} of {logs.length} tracked item{logs.length === 1 ? '' : 's'}
              {!shareLectureTitles && !isOwner ? ' • Titles hidden by privacy setting' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter YouTube activity">
            {(
              [
                { id: 'all', label: `All (${logs.length})` },
                { id: 'study', label: `Study (${summary.studyVideos})` },
                { id: 'entertainment', label: `Entertainment (${summary.entertainmentVideos})` },
                { id: 'shorts', label: `Shorts (${summary.shortsCount})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  filter === pill.id
                    ? pill.id === 'study'
                      ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-500'
                      : pill.id === 'entertainment'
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
            <Tv className="mx-auto h-6 w-6 opacity-40" style={{ color: 'var(--text-muted)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
              {logs.length === 0
                ? 'No direct youtube.com activity logged yet'
                : `No ${filter} items in this time range`}
            </p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {logs.length === 0
                ? 'Pair the Chrome/Brave Companion Extension from /monitor to stream youtube.com watch activity live.'
                : 'Switch filter pills above to view all tracked activity.'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {filteredLogs.map((log) => {
              const badge = BADGE_CONFIG[log.classification];
              const linkUrl =
                log.url ||
                (log.videoId
                  ? log.isShort
                    ? `https://www.youtube.com/shorts/${encodeURIComponent(log.videoId)}`
                    : `https://www.youtube.com/watch?v=${encodeURIComponent(log.videoId)}`
                  : null);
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
                        className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        <Play className="h-4 w-4 opacity-50" style={{ color: 'var(--text-muted)' }} />
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      {linkUrl ? (
                        <a
                          href={linkUrl}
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
                        {log.channelName && <span>{log.channelName}</span>}
                        {(log.youtubeCategoryName || log.classificationReason) && (
                          <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                            • {log.youtubeCategoryName || log.classificationReason}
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

                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>

                    {linkUrl && (
                      <a
                        href={linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${log.title} on YouTube`}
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
  );
}
