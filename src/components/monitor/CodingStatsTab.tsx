import {
  CheckCircle2,
  Code2,
  ExternalLink,
  Flame,
  GitBranch,
  GitCommitHorizontal,
  RefreshCw,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import { useMemo } from 'react';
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
  barClass,
  textClass,
}: {
  label: string;
  solved: number;
  total: number;
  barClass: string;
  textClass: string;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((solved / total) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className={`font-semibold ${textClass}`}>{label}</span>
        <span className="font-mono-stats" style={{ color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--text-primary)' }}>{solved}</strong>
          {total > 0 ? ` / ${total}` : ''}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
      </div>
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

  const lcHeatmapData = useMemo<Record<string, ActivityHeatmapDatum>>(() => {
    const out: Record<string, ActivityHeatmapDatum> = {};
    if (!lcStats?.submissionCalendar) return out;
    for (const [dateKey, count] of Object.entries(lcStats.submissionCalendar)) {
      out[dateKey] = { value: count };
    }
    return out;
  }, [lcStats?.submissionCalendar]);

  const latestSyncedAt = useMemo(() => {
    const dates = [leetcode?.syncedAt, github?.syncedAt].filter(Boolean) as string[];
    if (dates.length === 0) return null;
    return dates.sort().at(-1) ?? null;
  }, [leetcode?.syncedAt, github?.syncedAt]);

  return (
    <div className="space-y-5">
      {/* Unified Codolio-Style Action Bar */}
      <div className="surface-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
            <Code2 className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Coding &amp; Development Activity
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {latestSyncedAt
                ? `Last synced ${formatRelativeTime(latestSyncedAt)}${
                    leetcode?.cached || github?.cached ? ' • Cached' : ''
                  }`
                : 'Click Sync to pull fresh LeetCode & GitHub stats'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {codolioUsername && (
            <a
              href={`https://codolio.com/profile/${encodeURIComponent(codolioUsername)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-3.5 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors"
            >
              View Full Codolio Profile
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-emerald-500' : ''}`} />
            {isSyncing ? 'Syncing...' : 'Sync Coding Stats'}
          </button>
        </div>
      </div>

      {syncWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-600 dark:text-amber-300">
          {syncWarnings.join(' • ')}
        </div>
      )}

      {/* Bento Grid: LeetCode + GitHub */}
      <div className={`grid gap-5 ${leetcodeUsername && githubUsername ? 'xl:grid-cols-2' : 'grid-cols-1'}`}>
        {leetcodeUsername && (
          <section className="surface-card rounded-2xl p-5 space-y-5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500 font-mono text-xs font-bold">
                  LC
                </div>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    LeetCode
                  </h3>
                  <p className="truncate font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                    @{leetcodeUsername}
                  </p>
                </div>
              </div>
              <a
                href={`https://leetcode.com/u/${encodeURIComponent(leetcodeUsername)}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                Profile
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {!lcStats ? (
              <div className="rounded-xl border border-dashed py-10 text-center px-4" style={{ borderColor: 'var(--border-strong)' }}>
                <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  No LeetCode snapshot cached yet
                </p>
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Click &ldquo;Sync Coding Stats&rdquo; above to load solved counts and submission heatmap.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <SolvedRing solved={lcStats.totalSolved} total={lcStats.totalQuestions} />
                  <div className="flex-1 space-y-2.5 min-w-0">
                    <DifficultyBar
                      label="Easy"
                      solved={lcStats.easySolved}
                      total={lcStats.easyTotal}
                      barClass="bg-emerald-500"
                      textClass="text-emerald-500"
                    />
                    <DifficultyBar
                      label="Medium"
                      solved={lcStats.mediumSolved}
                      total={lcStats.mediumTotal}
                      barClass="bg-amber-500"
                      textClass="text-amber-500"
                    />
                    <DifficultyBar
                      label="Hard"
                      solved={lcStats.hardSolved}
                      total={lcStats.hardTotal}
                      barClass="bg-rose-500"
                      textClass="text-rose-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <Trophy className="h-3 w-3 text-amber-500" />
                      Rank
                    </div>
                    <p className="font-mono-stats mt-1 text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {lcStats.ranking ? `#${lcStats.ranking.toLocaleString()}` : '—'}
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
                      Active
                    </div>
                    <p className="font-mono-stats mt-1 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      {lcStats.activeDays}d
                    </p>
                  </div>
                </div>

                {/* Submission Heatmap */}
                <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                  <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Submission Activity (16 Weeks)
                  </p>
                  <StudyHeatmap data={lcHeatmapData} weeks={16} accent="amber" unitLabel=" sub" />
                </div>

                {/* Recent Accepted Submissions */}
                {lcStats.recentSubmissions.length > 0 && (
                  <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                    <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Recent Accepted Submissions
                    </p>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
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
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {githubUsername && (
          <section className="surface-card rounded-2xl p-5 space-y-5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
                  <GitBranch className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    GitHub
                  </h3>
                  <p className="truncate font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                    @{githubUsername}
                  </p>
                </div>
              </div>
              <a
                href={`https://github.com/${encodeURIComponent(githubUsername)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                Profile
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {!ghStats ? (
              <div className="rounded-xl border border-dashed py-10 text-center px-4" style={{ borderColor: 'var(--border-strong)' }}>
                <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  No GitHub snapshot cached yet
                </p>
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Click &ldquo;Sync Coding Stats&rdquo; above to pull repos, stars, and commit activity.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2.5">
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
                </div>

                {/* Top Languages Stacked Bar */}
                {ghStats.topLanguages.length > 0 && (
                  <div className="space-y-2">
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
                      {ghStats.recentRepos.slice(0, 4).map((repo) => (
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
                            <span>{repo.language || 'Code'}</span>
                            <span className="font-mono-stats inline-flex items-center gap-1">
                              <Star className="h-3 w-3 text-amber-500" />
                              {repo.stars}
                            </span>
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recent Push / Commit Activity */}
                {ghStats.recentActivity.length > 0 && (
                  <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                    <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Recent Public Activity
                    </p>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {ghStats.recentActivity.slice(0, 8).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                              <strong>{ev.summary}</strong>{' '}
                              <span style={{ color: 'var(--text-muted)' }}>in {ev.repo}</span>
                            </span>
                          </div>
                          <span className="font-mono-stats shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {formatRelativeTime(ev.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
