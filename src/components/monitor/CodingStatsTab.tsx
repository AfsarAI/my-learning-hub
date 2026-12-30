import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Code2,
  ExternalLink,
  Flame,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Layers,
  RefreshCw,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  GitHubStatsData,
  LeetCodeStatsData,
  MonitorSnapshotEnvelope,
} from '../../services/monitorService';
import { formatRelativeTime } from '../../utils/format';
import { StudyHeatmap, type ActivityHeatmapDatum } from './StudyHeatmap';

interface CodingStatsTabProps {
  codolioUsername: string | null;
  leetcodeUsername: string | null;
  githubUsername: string | null;
  leetcode: MonitorSnapshotEnvelope<LeetCodeStatsData> | null;
  github: MonitorSnapshotEnvelope<GitHubStatsData> | null;
  isSyncing: boolean;
  syncWarnings: string[];
  onSync: () => void;
}

const LANG_COLORS = [
  'bg-emerald-500',
  'bg-sky-500',
  'bg-amber-500',
  'bg-violet-500',
  'bg-rose-500',
  'bg-zinc-400',
];

const TIER_BADGE: Record<'Fundamental' | 'Intermediate' | 'Advanced', string> = {
  Fundamental: 'bg-emerald-500/12 text-emerald-500',
  Intermediate: 'bg-amber-500/12 text-amber-500',
  Advanced: 'bg-rose-500/12 text-rose-500',
};

function SolvedRing({ solved, total }: { solved: number; total: number }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.min(1, solved / total) : 0;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          className="text-zinc-200 dark:text-zinc-800"
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="url(#lcSolvedGrad)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
        <defs>
          <linearGradient id="lcSolvedGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="55%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#f43f5e" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono-stats text-2xl font-bold leading-none" style={{ color: 'var(--text-primary)' }}>
          {solved}
        </span>
        <span className="font-mono-stats mt-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
          {total > 0 ? `/ ${total}` : 'Solved'}
        </span>
      </div>
    </div>
  );
}

function DifficultyBar({
  label,
  solved,
  total,
  beats,
  barClass,
  textClass,
}: {
  label: string;
  solved: number;
  total: number;
  beats?: number | null;
  barClass: string;
  textClass: string;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((solved / total) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
        <div className="flex items-center gap-2">
          <span className={`font-semibold ${textClass}`}>{label}</span>
          {typeof beats === 'number' && beats > 0 && (
            <span className="font-mono-stats text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Beats {beats}%
            </span>
          )}
        </div>
        <span className="font-mono-stats" style={{ color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--text-primary)' }}>{solved}</strong>
          {total > 0 ? ` / ${total}` : ''}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${Math.max(pct, solved > 0 ? 3 : 0)}%` }} />
      </div>
    </div>
  );
}

function CodingCardSkeleton() {
  return (
    <div className="space-y-4 py-2">
      <div className="flex items-center gap-4">
        <div className="skeleton-shimmer h-24 w-24 rounded-full shrink-0" />
        <div className="flex-1 space-y-2.5">
          <div className="skeleton-shimmer h-3 w-full rounded" />
          <div className="skeleton-shimmer h-3 w-5/6 rounded" />
          <div className="skeleton-shimmer h-3 w-4/6 rounded" />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="skeleton-shimmer h-14 rounded-xl" />
        <div className="skeleton-shimmer h-14 rounded-xl" />
        <div className="skeleton-shimmer h-14 rounded-xl" />
        <div className="skeleton-shimmer h-14 rounded-xl" />
      </div>
      <div className="skeleton-shimmer h-28 w-full rounded-xl" />
    </div>
  );
}

export function CodingStatsTab({
  codolioUsername,
  leetcodeUsername,
  githubUsername,
  leetcode,
  github,
  isSyncing,
  syncWarnings,
  onSync,
}: CodingStatsTabProps) {
  const lcStats = leetcode?.stats ?? null;
  const ghStats = github?.stats ?? null;

  const [lcAvatarFailed, setLcAvatarFailed] = useState(false);
  const [ghAvatarFailed, setGhAvatarFailed] = useState(false);

  useEffect(() => {
    setLcAvatarFailed(false);
  }, [lcStats?.avatarUrl]);

  useEffect(() => {
    setGhAvatarFailed(false);
  }, [ghStats?.avatarUrl]);

  const lcHeatmapData = useMemo<Record<string, ActivityHeatmapDatum>>(() => {
    const out: Record<string, ActivityHeatmapDatum> = {};
    if (!lcStats?.submissionCalendar) return out;
    for (const [dateKey, count] of Object.entries(lcStats.submissionCalendar)) {
      out[dateKey] = { value: count };
    }
    return out;
  }, [lcStats?.submissionCalendar]);

  const ghHeatmapData = useMemo<Record<string, ActivityHeatmapDatum>>(() => {
    const out: Record<string, ActivityHeatmapDatum> = {};
    if (!ghStats?.contributionCalendar) return out;
    for (const [dateKey, count] of Object.entries(ghStats.contributionCalendar)) {
      out[dateKey] = { value: count };
    }
    return out;
  }, [ghStats?.contributionCalendar]);

  const latestSyncedAt = useMemo(() => {
    const dates = [leetcode?.syncedAt, github?.syncedAt].filter(Boolean) as string[];
    if (dates.length === 0) return null;
    return dates.sort().at(-1) ?? null;
  }, [leetcode?.syncedAt, github?.syncedAt]);

  const maxTopicSolved = useMemo(() => {
    const list = lcStats?.topicBreakdown ?? [];
    if (list.length === 0) return 1;
    return Math.max(1, ...list.map((t) => t.solved));
  }, [lcStats?.topicBreakdown]);

  const bothConfigured = Boolean(leetcodeUsername && githubUsername);
  const showLcHeatmapCard = Boolean(leetcodeUsername && lcStats);
  const showGhHeatmapCard = Boolean(githubUsername && ghStats);
  const showHeatmapBand = showLcHeatmapCard || showGhHeatmapCard;
  const bothHeatmapsVisible = showLcHeatmapCard && showGhHeatmapCard;

  const hasLcSubmissions = Boolean(lcStats && lcStats.recentSubmissions.length > 0);
  const hasGhActivity = Boolean(ghStats && ghStats.recentActivity.length > 0);
  const showFeedsBand = hasLcSubmissions || hasGhActivity;
  const bothFeedsVisible = hasLcSubmissions && hasGhActivity;

  return (
    <div className="space-y-5">
      {/* Unified Codolio-Style Header Bar */}
      <div className="surface-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
            <Code2 className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Live Coding &amp; Development Analytics
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {isSyncing && !latestSyncedAt
                ? 'Fetching live LeetCode & GitHub analytics...'
                : latestSyncedAt
                  ? `Last synced ${formatRelativeTime(latestSyncedAt)}${
                      leetcode?.cached || github?.cached ? ' • Cached snapshot' : ''
                    }`
                  : 'Auto-syncs every 15m • Click Sync Live Stats to refresh'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {codolioUsername && (
            <a
              href={`https://codolio.com/profile/${encodeURIComponent(codolioUsername)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            >
              Codolio
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Syncing...' : 'Sync Live Stats'}
          </button>
        </div>
      </div>

      {syncWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-600 dark:text-amber-300 space-y-1">
          {syncWarnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </div>
      )}

      {/* BAND 1: Balanced Overview Cards (LeetCode + GitHub) */}
      <div className={`grid gap-5 items-stretch ${bothConfigured ? 'xl:grid-cols-2' : 'grid-cols-1'}`}>
        {/* LEETCODE OVERVIEW */}
        {leetcodeUsername && (
          <section className="surface-card flex flex-col rounded-2xl p-5 space-y-5 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {lcStats?.avatarUrl && !lcAvatarFailed ? (
                  <img
                    src={lcStats.avatarUrl}
                    alt={`${leetcodeUsername} LeetCode avatar`}
                    referrerPolicy="no-referrer"
                    onError={() => setLcAvatarFailed(true)}
                    className="h-9 w-9 shrink-0 rounded-xl object-cover border"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500 font-mono text-xs font-bold">
                    LC
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                      LeetCode
                    </h3>
                    {lcStats && (
                      lcStats.solvedToday ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                          <CheckCircle2 className="h-3 w-3" />
                          Solved today ({lcStats.submissionsToday ?? 1})
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          No submissions today yet
                        </span>
                      )
                    )}
                  </div>
                  <p className="truncate font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                    @{leetcodeUsername}
                    {lcStats?.realName ? ` • ${lcStats.realName}` : ''}
                  </p>
                </div>
              </div>
              <a
                href={`https://leetcode.com/u/${encodeURIComponent(leetcodeUsername)}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {!lcStats && isSyncing ? (
              <CodingCardSkeleton />
            ) : !lcStats ? (
              <div className="rounded-xl border border-dashed py-10 text-center px-4 space-y-2" style={{ borderColor: 'var(--border-strong)' }}>
                <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Couldn&apos;t load LeetCode stats for @{leetcodeUsername} yet
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Click &ldquo;Sync Live Stats&rdquo; above or double-check the username in Study Monitor settings.
                </p>
              </div>
            ) : (
              <>
                {/* Ring + Easy/Med/Hard + Beats */}
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <SolvedRing solved={lcStats.totalSolved} total={lcStats.totalQuestions} />
                  <div className="flex-1 space-y-2.5 min-w-0">
                    <DifficultyBar
                      label="Easy"
                      solved={lcStats.easySolved}
                      total={lcStats.easyTotal}
                      beats={lcStats.beats?.easy}
                      barClass="bg-emerald-500"
                      textClass="text-emerald-500"
                    />
                    <DifficultyBar
                      label="Medium"
                      solved={lcStats.mediumSolved}
                      total={lcStats.mediumTotal}
                      beats={lcStats.beats?.medium}
                      barClass="bg-amber-500"
                      textClass="text-amber-500"
                    />
                    <DifficultyBar
                      label="Hard"
                      solved={lcStats.hardSolved}
                      total={lcStats.hardTotal}
                      beats={lcStats.beats?.hard}
                      barClass="bg-rose-500"
                      textClass="text-rose-500"
                    />
                  </div>
                </div>

                {/* 4 Crisp Codolio-Style KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <Trophy className="h-3 w-3 text-amber-500" />
                      Global Rank
                    </div>
                    <p className="font-mono-stats mt-1 text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {lcStats.ranking ? `#${lcStats.ranking.toLocaleString()}` : '—'}
                    </p>
                  </div>

                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <Activity className="h-3 w-3 text-sky-500" />
                      Contest
                    </div>
                    <p className="font-mono-stats mt-1 text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {lcStats.contest ? lcStats.contest.rating : '—'}
                      {lcStats.contest?.topPercentage ? (
                        <span className="ml-1 text-[10px] font-medium text-emerald-500">
                          Top {lcStats.contest.topPercentage}%
                        </span>
                      ) : null}
                    </p>
                  </div>

                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <Flame className="h-3 w-3 text-rose-500" />
                      Streak
                    </div>
                    <p className="font-mono-stats mt-1 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      {lcStats.currentStreak}d
                      <span className="ml-1 text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                        / {lcStats.longestStreak}d
                      </span>
                    </p>
                  </div>

                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      Active Days
                    </div>
                    <p className="font-mono-stats mt-1 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      {lcStats.activeDays}d
                      {lcStats.totalSubmissions ? (
                        <span className="ml-1 text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                          • {lcStats.totalSubmissions} sub
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>

                {/* Contest Metadata Ribbon */}
                {lcStats.contest && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Contests Attended:{' '}
                      <strong className="font-mono-stats" style={{ color: 'var(--text-primary)' }}>
                        {lcStats.contest.attendedContestsCount}
                      </strong>
                    </span>
                    {lcStats.contest.globalRanking && (
                      <span className="font-mono-stats" style={{ color: 'var(--text-muted)' }}>
                        Contest Rank #{lcStats.contest.globalRanking.toLocaleString()}
                      </span>
                    )}
                  </div>
                )}

                {/* Top DSA Topics Breakdown */}
                {lcStats.topicBreakdown && lcStats.topicBreakdown.length > 0 && (
                  <div className="space-y-2.5 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-emerald-500" />
                      <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        DSA Topics Mastery
                      </p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {lcStats.topicBreakdown.slice(0, 10).map((topic) => (
                        <div
                          key={topic.tagName}
                          className="rounded-xl border px-3 py-2 space-y-1.5"
                          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                              {topic.tagName}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${TIER_BADGE[topic.tier]}`}>
                                {topic.tier.slice(0, 3)}
                              </span>
                              <span className="font-mono-stats font-bold" style={{ color: 'var(--text-primary)' }}>
                                {topic.solved}
                              </span>
                            </div>
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-surface)' }}>
                            <div
                              className="h-full rounded-full bg-[#28c244]"
                              style={{ width: `${Math.max(5, Math.round((topic.solved / maxTopicSolved) * 100))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* GITHUB OVERVIEW */}
        {githubUsername && (
          <section className="surface-card flex flex-col rounded-2xl p-5 space-y-5 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {ghStats?.avatarUrl && !ghAvatarFailed ? (
                  <img
                    src={ghStats.avatarUrl}
                    alt={`${githubUsername} GitHub avatar`}
                    referrerPolicy="no-referrer"
                    onError={() => setGhAvatarFailed(true)}
                    className="h-9 w-9 shrink-0 rounded-xl object-cover border"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
                    <GitBranch className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                      GitHub
                    </h3>
                    {ghStats && (
                      ghStats.activeToday ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                          <CheckCircle2 className="h-3 w-3" />
                          Active today
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          No public pushes today
                        </span>
                      )
                    )}
                  </div>
                  <p className="truncate font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                    @{githubUsername}
                    {ghStats?.name ? ` • ${ghStats.name}` : ''}
                  </p>
                </div>
              </div>
              <a
                href={`https://github.com/${encodeURIComponent(githubUsername)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {!ghStats && isSyncing ? (
              <CodingCardSkeleton />
            ) : !ghStats ? (
              <div className="rounded-xl border border-dashed py-10 text-center px-4 space-y-2" style={{ borderColor: 'var(--border-strong)' }}>
                <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Couldn&apos;t load GitHub stats for @{githubUsername} yet
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Click &ldquo;Sync Live Stats&rdquo; above or double-check the username in Study Monitor settings.
                </p>
              </div>
            ) : (
              <>
                {ghStats.bio && (
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {ghStats.bio}
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <GitBranch className="h-3 w-3 text-sky-500" />
                      Repos
                    </div>
                    <p className="font-mono-stats mt-1 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                      {ghStats.publicRepos}
                    </p>
                  </div>
                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <Star className="h-3 w-3 text-amber-500" />
                      Stars
                    </div>
                    <p className="font-mono-stats mt-1 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                      {ghStats.totalStars}
                    </p>
                  </div>
                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <Users className="h-3 w-3 text-emerald-500" />
                      Followers
                    </div>
                    <p className="font-mono-stats mt-1 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                      {ghStats.followers}
                    </p>
                  </div>
                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <Flame className="h-3 w-3 text-rose-500" />
                      {ghStats.hasContributionGraph ? '1Y Contribs' : 'Events Today'}
                    </div>
                    <p className="font-mono-stats mt-1 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                      {ghStats.hasContributionGraph
                        ? (ghStats.totalContributionsYear ?? 0).toLocaleString()
                        : (ghStats.eventsToday ?? 0)}
                    </p>
                  </div>
                </div>

                {/* Top Languages Stacked Bar */}
                {ghStats.topLanguages.length > 0 && (
                  <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                    <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Top Languages (Recent Repos)
                    </p>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                      {ghStats.topLanguages.map((lang, idx) => (
                        <div
                          key={lang.name}
                          className={`h-full ${LANG_COLORS[idx % LANG_COLORS.length]}`}
                          style={{ width: `${Math.max(4, lang.percent)}%` }}
                          title={`${lang.name}: ${lang.percent}%`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {ghStats.topLanguages.map((lang, idx) => (
                        <span key={lang.name} className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${LANG_COLORS[idx % LANG_COLORS.length]}`} />
                          <span>{lang.name}</span>
                          <span className="font-mono-stats" style={{ color: 'var(--text-muted)' }}>
                            {lang.percent}%
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recently Active Repos */}
                {ghStats.recentRepos.length > 0 && (
                  <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                    <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Recently Active Repositories
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {ghStats.recentRepos.slice(0, 6).map((repo) => (
                        <a
                          key={repo.fullName}
                          href={repo.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl border p-3 transition-colors hover:bg-black/4 dark:hover:bg-white/5 flex flex-col justify-between gap-2 min-w-0"
                          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {repo.name}
                            </p>
                            {repo.description && (
                              <p className="mt-0.5 line-clamp-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {repo.description}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            <span className="truncate">{repo.language || 'Code'}</span>
                            <span className="font-mono-stats inline-flex shrink-0 items-center gap-2">
                              <span className="inline-flex items-center gap-0.5">
                                <Star className="h-3 w-3 text-amber-500" />
                                {repo.stars}
                              </span>
                              {typeof repo.forks === 'number' && repo.forks > 0 && (
                                <span className="inline-flex items-center gap-0.5">
                                  <GitFork className="h-3 w-3" />
                                  {repo.forks}
                                </span>
                              )}
                              <span>{formatRelativeTime(repo.updatedAt)}</span>
                            </span>
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>

      {/* BAND 2: Perfectly Horizontal-Aligned 24-Week Activity Heatmaps (Official Brand Greens!) */}
      {showHeatmapBand && (
        <div className={`grid gap-5 items-stretch ${bothHeatmapsVisible ? 'xl:grid-cols-2' : 'grid-cols-1'}`}>
          {showLcHeatmapCard && lcStats && (
            <section
              data-testid="lc-heatmap-card"
              className="surface-card flex flex-col justify-between rounded-2xl p-5 space-y-3 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-[#2da44e] dark:bg-[#28c244]"
                    aria-hidden="true"
                  />
                  <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                    LeetCode Submission Activity
                  </h3>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    24 Weeks
                  </span>
                </div>
                {lcStats.submissionsPastYear ? (
                  <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {lcStats.submissionsPastYear.toLocaleString()} past year
                  </span>
                ) : (
                  <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Streak {lcStats.currentStreak}d • Best {lcStats.longestStreak}d
                  </span>
                )}
              </div>
              <StudyHeatmap data={lcHeatmapData} weeks={24} accent="leetcode" unitLabel=" sub" />
            </section>
          )}

          {showGhHeatmapCard && ghStats && (
            <section
              data-testid="gh-heatmap-card"
              className="surface-card flex flex-col justify-between rounded-2xl p-5 space-y-3 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-[#30a14e] dark:bg-[#39d353]"
                    aria-hidden="true"
                  />
                  <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                    GitHub Contribution Calendar
                  </h3>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    24 Weeks
                  </span>
                </div>
                {ghStats.hasContributionGraph ? (
                  <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {typeof ghStats.totalContributionsYear === 'number'
                      ? `${ghStats.totalContributionsYear.toLocaleString()} / yr • `
                      : ''}
                    {typeof ghStats.currentStreak === 'number'
                      ? `Streak ${ghStats.currentStreak}d`
                      : ''}
                  </span>
                ) : (
                  <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Public Events
                  </span>
                )}
              </div>
              {ghStats.hasContributionGraph ? (
                <StudyHeatmap data={ghHeatmapData} weeks={24} accent="github" unitLabel=" contrib" />
              ) : (
                <div
                  className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-8 text-center"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <CalendarDays className="h-5 w-5 opacity-45" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Full 1-year contribution heatmap unavailable
                  </p>
                  <p className="max-w-xs text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Configure an optional free token in Vercel Environment Variables to display the 24-week GitHub contribution calendar.
                  </p>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* BAND 3: Balanced Recent Activity Feeds */}
      {showFeedsBand && (
        <div className={`grid gap-5 items-stretch ${bothFeedsVisible ? 'xl:grid-cols-2' : 'grid-cols-1'}`}>
          {hasLcSubmissions && lcStats && (
            <section className="surface-card rounded-2xl p-5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Recent Accepted Submissions
                </p>
                <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  LeetCode
                </span>
              </div>
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {lcStats.recentSubmissions.map((sub, idx) => (
                  <a
                    key={`${sub.titleSlug}-${idx}`}
                    href={`https://leetcode.com/problems/${encodeURIComponent(sub.titleSlug)}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors hover:bg-black/4 dark:hover:bg-white/5"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                      {sub.title}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-500">
                        {sub.lang}
                      </span>
                      <span className="font-mono-stats text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {sub.timestamp > 0
                          ? formatRelativeTime(new Date(sub.timestamp * 1000).toISOString())
                          : ''}
                      </span>
                    </span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {hasGhActivity && ghStats && (
            <section className="surface-card rounded-2xl p-5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Recent Public Activity
                </p>
                <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  GitHub
                </span>
              </div>
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {ghStats.recentActivity.slice(0, 12).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      <GitCommitHorizontal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#30a14e] dark:text-[#39d353]" />
                      <div className="min-w-0">
                        <p className="truncate" style={{ color: 'var(--text-primary)' }}>
                          <strong>{ev.summary}</strong>{' '}
                          <span style={{ color: 'var(--text-muted)' }}>in {ev.repo}</span>
                        </p>
                        {ev.detail && (
                          <p className="truncate font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {ev.detail}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono-stats shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {formatRelativeTime(ev.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
