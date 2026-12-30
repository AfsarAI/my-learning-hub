import {
  AlertTriangle,
  Clock,
  ExternalLink,
  EyeOff,
  Film,
  GraduationCap,
  PhoneCall,
  Smartphone,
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
import type { MobileActivityData, MobileLiveState } from '../../services/monitorService';
import { reconcileMobileSummary } from '../../utils/dashboardMetrics';
import { formatRelativeTime, formatStudyMinutes, formatTimestamp } from '../../utils/format';
import { PlatformLogo } from './PlatformLogo';

interface MobileActivityTabProps {
  data: MobileActivityData | undefined;
  mobileState?: MobileLiveState | null;
  shareLectureTitles: boolean;
  isOwner: boolean;
}

type MobileFilter = 'all' | 'study' | 'distraction' | 'calls' | 'alerts';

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

export function MobileActivityTab({
  data,
  mobileState,
  shareLectureTitles,
  isOwner,
}: MobileActivityTabProps) {
  const [filter, setFilter] = useState<MobileFilter>('all');

  const summary = data?.summary ?? {
    totalScreenSeconds: 0,
    studySeconds: 0,
    distractionSeconds: 0,
    callsSeconds: 0,
    incognitoAlerts: 0,
    shortsCount: 0,
    totalItems: 0,
  };
  const reconciled = reconcileMobileSummary(summary);

  const logs = data?.logs ?? [];
  const topApps = data?.topApps ?? [];

  const filteredLogs = useMemo(() => {
    switch (filter) {
      case 'study':
        return logs.filter((l) => l.classification === 'study');
      case 'distraction':
        return logs.filter((l) => l.classification === 'distraction');
      case 'calls':
        return logs.filter((l) => l.isCall);
      case 'alerts':
        return logs.filter((l) => l.incognitoOpen || l.isShort);
      default:
        return logs;
    }
  }, [logs, filter]);

  const chartSeries = useMemo(() => {
    return (data?.dailyBreakdown ?? []).map((d) => ({
      date: formatShortDate(d.date),
      Study: d.studyMinutes,
      Distractions: d.distractionMinutes,
      Other: d.otherMinutes,
    }));
  }, [data?.dailyBreakdown]);

  const hasChartData = chartSeries.some(
    (d) => d.Study > 0 || d.Distractions > 0 || d.Other > 0
  );
  const maxAppSec = Math.max(1, ...topApps.map((a) => a.seconds));

  const filterPills: Array<{ id: MobileFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'study', label: 'Mobile Study' },
    { id: 'distraction', label: 'Social & Entertainment' },
    { id: 'calls', label: 'Calls' },
    { id: 'alerts', label: 'Incognito & Shorts' },
  ];

  const isMobileOnline = Boolean(mobileState && mobileState.status !== 'offline');

  return (
    <div className="space-y-5">
      {/* Header Status Strip */}
      <div className="surface-card flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-400">
            <Smartphone className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Android Mobile Companion Activity
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              App screen time, call states (Phone / WhatsApp Voice &amp; Video), and Incognito alerts. Zero screenshots, call audio, SMS/OTP, or chat messages.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isMobileOnline ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {mobileState?.status === 'screen_off'
                ? 'Connected • Screen locked'
                : mobileState?.status === 'idle'
                  ? mobileState.usageAccessGranted === false
                    ? 'Connected • Needs Usage Access'
                    : mobileState.appName === 'Home Screen'
                      ? 'Connected • Home Screen (Idle)'
                      : 'Connected • Idle'
                  : mobileState?.status === 'call' || mobileState?.status === 'video_call' || mobileState?.status === 'incoming_call'
                    ? `Live • ${mobileState.callLabel || 'On Call'}`
                    : `Live • ${mobileState?.title && mobileState.videoId ? mobileState.title.slice(0, 28) : mobileState?.appName || 'Active'}`}
            </span>
          ) : data?.connected && data.lastConnectedAt ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              Last synced {formatRelativeTime(data.lastConnectedAt)}
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              Android APK: Not paired yet
            </span>
          )}
        </div>
      </div>

      {/* Honest Usage Access Diagnostic Banner */}
      {isMobileOnline &&
        (mobileState?.usageAccessGranted === false ||
          (summary.totalScreenSeconds === 0 &&
            (!mobileState?.appName || mobileState.appName === 'Android App') &&
            mobileState?.status !== 'screen_off')) && (
          <div className="flex flex-wrap items-start gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/[0.07] px-4 py-3 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-amber-600 dark:text-amber-300">
                Connected to Android App — waiting for Usage Access permission or first app switch
              </p>
              <p style={{ color: 'var(--text-secondary)' }}>
                On Android 14/15: open <strong>App Info → ⋮ → Allow restricted settings</strong>, then enable <strong>Usage Access</strong> in MLH Monitor v1.3 to track WhatsApp, YouTube, apps &amp; screen time.
              </p>
            </div>
          </div>
        )}

      {/* Incognito / Shorts Alert Summary Banner */}
      {(summary.incognitoAlerts > 0 || summary.shortsCount > 0 || mobileState?.incognitoOpen) && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/[0.06] px-4 py-3 text-xs">
          <EyeOff className="h-4 w-4 shrink-0 text-rose-500" />
          <span className="font-semibold text-rose-500">Alerts in window:</span>
          {(mobileState?.incognitoOpen || summary.incognitoAlerts > 0) && (
            <span className="rounded-full border border-rose-500/40 bg-rose-500/12 px-2.5 py-0.5 font-semibold text-rose-500">
              {mobileState?.incognitoOpen
                ? 'Incognito tab currently open'
                : `${summary.incognitoAlerts} Incognito session${summary.incognitoAlerts === 1 ? '' : 's'}`}
            </span>
          )}
          {summary.shortsCount > 0 && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 font-semibold text-amber-500">
              {summary.shortsCount} Shorts session{summary.shortsCount === 1 ? '' : 's'}
            </span>
          )}
        </div>
      )}

      {/* 4 Reconciled KPI Cards: Mobile Study + Non-Study / Distractions === Total Mobile Active */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Mobile Study
            </span>
            <GraduationCap className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-emerald-500">
            {formatSecDuration(reconciled.studySeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Matches Study Report • Counted in Study Goal
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Non-Study / Distractions
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-amber-500">
            {formatSecDuration(reconciled.nonStudySeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Excluded from Study Goal • Social/Ent. {formatSecDuration(reconciled.distractionSeconds)}
            {reconciled.otherNonStudySeconds > 0 ? ` • Other ${formatSecDuration(reconciled.otherNonStudySeconds)}` : ''}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Total Mobile Active
            </span>
            <Clock className="h-4 w-4 text-sky-500" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {formatSecDuration(reconciled.totalActiveSeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Study + Non-Study • {summary.totalItems} app{summary.totalItems === 1 ? '' : 's'} used
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Calls
            </span>
            <PhoneCall className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="font-mono-stats text-3xl font-bold tracking-tight text-indigo-400">
            {formatSecDuration(reconciled.callsSeconds)}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Phone &amp; WhatsApp voice/video (incl. in total)
          </p>
        </div>
      </section>

      {/* Top Apps + Daily Trend */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              App-wise Breakdown
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Top Android apps by foreground screen time
            </p>
          </div>

          {topApps.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center text-center px-4">
              <Smartphone className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No Android app usage recorded in this window yet.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {topApps.map((app) => (
                <div key={`${app.packageName ?? app.appName}`} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {app.appName}
                      <span className="ml-1.5 text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                        • {app.category}
                      </span>
                    </span>
                    <span className="font-mono-stats shrink-0" style={{ color: 'var(--text-secondary)' }}>
                      {formatSecDuration(app.seconds)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                    <div
                      className={`h-full rounded-full ${
                        app.classification === 'study'
                          ? 'bg-emerald-500'
                          : app.classification === 'distraction'
                            ? 'bg-amber-500'
                            : 'bg-sky-400'
                      }`}
                      style={{ width: `${Math.max(4, Math.round((app.seconds / maxAppSec) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Daily Mobile Trend
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Stacked minutes: Mobile Study vs. Distractions vs. Other
            </p>
          </div>

          {!hasChartData ? (
            <div className="flex h-44 flex-col items-center justify-center text-center px-4">
              <Clock className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Daily mobile chart appears once the Android APK syncs usage deltas.
              </p>
            </div>
          ) : (
            <div className="h-48 w-full">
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
                  <Bar dataKey="Study" stackId="mob" fill="#10b981" />
                  <Bar dataKey="Distractions" stackId="mob" fill="#f59e0b" />
                  <Bar dataKey="Other" stackId="mob" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Chronological Mobile Activity Log */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div
          className="flex flex-col gap-3 px-5 py-4 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h3 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Mobile App Timeline
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Showing {filteredLogs.length} of {logs.length} app{logs.length === 1 ? '' : 's'}
              {!shareLectureTitles && !isOwner ? ' • App names masked by privacy setting' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter mobile activity">
            {filterPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  filter === pill.id
                    ? 'bg-zinc-900 text-white border-transparent dark:bg-zinc-100 dark:text-zinc-950'
                    : 'btn-secondary'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-5 py-12 text-center space-y-2">
            <Smartphone className="mx-auto h-6 w-6 opacity-40" style={{ color: 'var(--text-muted)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
              {logs.length === 0
                ? 'No Mobile activity synced yet'
                : 'No apps match this filter in the selected date range'}
            </p>
            <p className="mx-auto max-w-md text-xs" style={{ color: 'var(--text-muted)' }}>
              {logs.length === 0
                ? isOwner
                  ? 'Install the Android Companion APK (mlh-mobile-monitor.apk from GitHub Actions) and paste your existing mlh_ext_... token from /monitor.'
                  : 'Once the owner pairs the Android Companion APK, live app status, calls, and screen time appear here automatically.'
                : 'Select "All" above to see every tracked app.'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {filteredLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-black/2 dark:hover:bg-white/2"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {log.thumbnailUrl ? (
                    <img
                      src={log.thumbnailUrl}
                      alt={log.appName}
                      loading="lazy"
                      className="h-11 w-[76px] shrink-0 rounded-lg border object-cover bg-black"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    />
                  ) : (
                    <PlatformLogo
                      sourceBucket={log.isCall ? 'call' : log.videoId || log.browserDomain === 'youtube.com' ? 'yt_entertainment' : log.sourceBucket}
                      domain={log.browserDomain || log.packageName || log.appName}
                      source={log.videoId || log.browserDomain === 'youtube.com' ? 'youtube_com' : 'mobile'}
                      label={log.appName}
                      size="sm"
                    />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    {log.url ? (
                      <a
                        href={log.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group inline-flex max-w-full items-center gap-1 hover:text-rose-500 transition-colors"
                      >
                        <p className="line-clamp-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {log.appName}
                        </p>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" style={{ color: 'var(--text-muted)' }} />
                      </a>
                    ) : (
                      <p className="line-clamp-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {log.appName}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {log.incognitoOpen && !log.browserDomain && (
                        <span className="font-medium text-rose-400">Private browsing — site hidden</span>
                      )}
                      {log.channelName && <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>{log.channelName}</span>}
                      {log.browserName && log.browserDomain && !log.appName.includes(log.browserDomain) && (
                        <span>{log.browserName} • <span className="font-mono">{log.browserDomain}</span></span>
                      )}
                      <span>{log.channelName || (log.incognitoOpen && !log.browserDomain) ? `• ${log.category}` : log.category}</span>
                      {typeof log.durationSeconds === 'number' && log.durationSeconds > 0 && (
                        <span className="font-mono-stats">• {formatTimestamp(log.durationSeconds)}</span>
                      )}
                      <span>• {log.studyDate} {formatClock(log.lastWatchedAt)}</span>
                      {log.incognitoOpen && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-rose-500">
                          • <EyeOff className="h-3 w-3" /> Incognito
                        </span>
                      )}
                      {log.isShort && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-rose-500">
                          • <Film className="h-3 w-3" /> Short
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5 self-end sm:self-center">
                  <span className="font-mono-stats text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {formatSecDuration(log.secondsWatched)}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                      log.isCall
                        ? 'border-indigo-500/35 bg-indigo-500/12 text-indigo-400'
                        : log.classification === 'study'
                          ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                          : log.classification === 'distraction'
                            ? 'border-amber-500/40 bg-amber-500/12 text-amber-500'
                            : 'border-zinc-500/30 bg-zinc-500/10 text-zinc-400'
                    }`}
                  >
                    {log.isCall
                      ? 'Call'
                      : log.isShort
                        ? 'Short'
                        : log.classification === 'study'
                          ? 'Study'
                          : log.classification === 'distraction'
                            ? (log.videoId || log.browserDomain === 'youtube.com' ? 'Entertainment' : 'Distraction')
                            : log.browserDomain
                              ? 'Web'
                              : 'App'}
                  </span>
                </div>
              </div>
            ))}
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
