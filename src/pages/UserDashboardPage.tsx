import { motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  ListVideo,
  Play,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { UnifiedMultiDeviceLiveStrip } from '../components/monitor/LiveWatchingCard';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import { useMonitor } from '../context/MonitorContext';
import {
  subscribeMonitorRealtime,
  type RealtimeConnectionStatus,
} from '../services/monitorRealtime';
import {
  fetchMonitorLive,
  fetchMonitorProfileView,
  type LiveStatus,
  type MonitorViewResponse,
} from '../services/monitorService';
import { getCategoryAccent } from '../utils/categoryAccents';
import {
  computeUnifiedDashboardMetrics,
  formatStudyDurationExact,
} from '../utils/dashboardMetrics';
import {
  formatRelativeTime,
  formatStudyMinutes,
  formatTimestamp,
  getLocalDateKey,
} from '../utils/format';
import { buildStudyHeatmap, calculateStreakStats, type HeatmapCell } from '../utils/streaks';

// Signature YouTube-inspired Crimson / Coral-Red palette matching /u/:handle Study Consistency Heatmap
const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#f1f1f4] dark:bg-[#1c1c21] border-[#e4e4e7]/80 dark:border-[#2e2e36]/75',
  1: 'bg-[#fecdd3] dark:bg-[#4c141d] border-[#fda4af]/70 dark:border-[#6e1c29]/80',
  2: 'bg-[#fda4af] dark:bg-[#881337] border-[#fb7185]/70 dark:border-[#be123c]/75',
  3: 'bg-[#fb7185] dark:bg-[#e11d48] border-[#e11d48]/60 dark:border-[#fb7185]/60',
  4: 'bg-[#e11d48] dark:bg-[#ff3b4e] border-[#be123c]/75 dark:border-[#ff6b7a]/75',
};

type ChartViewMode = 'minutes' | 'lessons';

export function UserDashboardPage() {
  const { authMode, user, getValidToken } = useAuth();
  const { data, firstName, sortedCategories, recentItems, getCategoryCounts, getCategoryById } =
    useLearning();
  const { isAllowed, profile: monitorProfile } = useMonitor();
  const { t, tf } = useLanguage();
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);
  const [chartMode, setChartMode] = useState<ChartViewMode>('minutes');

  // Unified Monitor Live + Cross-Device Metrics (reuses existing /api/monitor endpoints)
  const monitorHandle =
    authMode === 'authenticated' && isAllowed && monitorProfile?.handle
      ? monitorProfile.handle
      : null;
  const [monitorReport, setMonitorReport] = useState<MonitorViewResponse | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const realtimeStatusRef = useRef<RealtimeConnectionStatus>('disconnected');
  realtimeStatusRef.current = realtimeStatus;
  const lastRealtimeRefreshMsRef = useRef(0);
  const lastLiveSigRef = useRef('');
  const liveStatusRef = useRef<LiveStatus>('offline');
  if (monitorReport?.profile.liveStatus) {
    liveStatusRef.current = monitorReport.profile.liveStatus;
  }

  const loadMonitorReport = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!monitorHandle) return;
      try {
        const token = authMode === 'authenticated' ? await getValidToken() : null;
        if (!token) return;
        const rep = await fetchMonitorProfileView(monitorHandle, {
          range: '30d',
          token,
        });
        setMonitorReport(rep);
      } catch {
        // Keep Dashboard functional even if Monitor API is temporarily unreachable
        if (!opts?.silent) {
          setMonitorReport((prev) => prev);
        }
      }
    },
    [monitorHandle, authMode, getValidToken]
  );

  useEffect(() => {
    if (!monitorHandle) {
      setMonitorReport(null);
      setRealtimeStatus('disconnected');
      lastLiveSigRef.current = '';
      return;
    }
    lastLiveSigRef.current = '';
    void loadMonitorReport();
  }, [monitorHandle, loadMonitorReport]);

  const realtimeConfig = monitorReport?.realtime ?? null;
  useEffect(() => {
    if (!monitorHandle || !realtimeConfig?.url || !realtimeConfig?.anonKey || !realtimeConfig?.topic) {
      setRealtimeStatus('disconnected');
      return;
    }
    const unsubscribe = subscribeMonitorRealtime(realtimeConfig, {
      onStatusChange: (next) => setRealtimeStatus(next),
      onUpdate: (live) => {
        liveStatusRef.current = live.effectiveStatus;
        setMonitorReport((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            serverNow: live.serverNow || prev.serverNow,
            profile: {
              ...prev.profile,
              liveStatus: live.effectiveStatus,
              currentlyWatching: live.currentlyWatching,
              visibleSessions:
                live.visibleSessions ?? (live.currentlyWatching ? [live.currentlyWatching] : []),
              backgroundMedia: live.backgroundMedia ?? [],
              mobileState: live.mobileState ?? prev.profile.mobileState,
              mobileLastConnectedAt: live.mobileLastConnectedAt ?? prev.profile.mobileLastConnectedAt,
              lastActiveAt: live.lastActiveAt ?? prev.profile.lastActiveAt,
              deviceOnlineAt: live.deviceOnlineAt ?? prev.profile.deviceOnlineAt,
              extLastConnectedAt: live.extLastConnectedAt ?? prev.profile.extLastConnectedAt,
              desktopLastConnectedAt: live.desktopLastConnectedAt ?? prev.profile.desktopLastConnectedAt,
            },
          };
        });

        const visSig = (live.visibleSessions ?? [])
          .map((s) => `${s.clientId ?? s.source}:${s.pageKey ?? s.videoId}:${s.isPlaying ? 1 : 0}`)
          .join(',');
        const mobSig = live.mobileState
          ? `${live.mobileState.status}:${live.mobileState.packageName ?? ''}:${live.mobileState.isShort ? 1 : 0}:${live.mobileState.isPrivateWindow ? 1 : 0}:${live.mobileState.incognitoOpen ? 1 : 0}`
          : '';
        const sig = `${live.effectiveStatus}|${visSig}|${mobSig}`;
        const nowMs = Date.now();
        if (lastLiveSigRef.current && sig !== lastLiveSigRef.current && nowMs - lastRealtimeRefreshMsRef.current > 6_000) {
          lastRealtimeRefreshMsRef.current = nowMs;
          void loadMonitorReport({ silent: true });
        }
        lastLiveSigRef.current = sig;
      },
    });
    return () => {
      unsubscribe();
      setRealtimeStatus('disconnected');
    };
  }, [monitorHandle, realtimeConfig?.url, realtimeConfig?.anonKey, realtimeConfig?.topic, loadMonitorReport]);

  // Calm 20s fallback poll ONLY when tab is visible AND Realtime WebSocket is disconnected
  useEffect(() => {
    if (!monitorHandle) return;
    let cancelled = false;
    let timeoutId: number | null = null;
    let inFlightAbort: AbortController | null = null;

    const scheduleNext = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      timeoutId = window.setTimeout(() => {
        void pollOnce();
      }, 20_000);
    };

    const pollOnce = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (realtimeStatusRef.current === 'connected') {
        scheduleNext();
        return;
      }
      inFlightAbort?.abort();
      const controller = new AbortController();
      inFlightAbort = controller;

      try {
        const token = authMode === 'authenticated' ? await getValidToken() : null;
        if (!token) return;
        const live = await fetchMonitorLive(monitorHandle, { token, signal: controller.signal });
        if (cancelled) return;
        liveStatusRef.current = live.effectiveStatus;
        setMonitorReport((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            serverNow: live.serverNow,
            profile: {
              ...prev.profile,
              liveStatus: live.effectiveStatus,
              currentlyWatching: live.currentlyWatching,
              visibleSessions:
                live.visibleSessions ?? (live.currentlyWatching ? [live.currentlyWatching] : []),
              backgroundMedia: live.backgroundMedia ?? [],
              mobileState: live.mobileState ?? prev.profile.mobileState,
              mobileLastConnectedAt: live.mobileLastConnectedAt ?? prev.profile.mobileLastConnectedAt,
              lastActiveAt: live.lastActiveAt,
              deviceOnlineAt: live.deviceOnlineAt ?? prev.profile.deviceOnlineAt,
              extLastConnectedAt: live.extLastConnectedAt ?? prev.profile.extLastConnectedAt,
              desktopLastConnectedAt: live.desktopLastConnectedAt ?? prev.profile.desktopLastConnectedAt,
              activeDeviceSource: live.activeDeviceSource ?? prev.profile.activeDeviceSource,
              lastSeenAt: live.lastSeenAt ?? prev.profile.lastSeenAt,
              currentStreak: live.currentStreak,
              longestStreak: live.longestStreak,
            },
            kpis: {
              ...prev.kpis,
              todayMinutes: Math.max(prev.kpis.todayMinutes, live.totalMinutesToday),
              todaySeconds: live.totalSecondsToday,
              todayStudyBreakdown:
                live.hubSecondsToday !== undefined
                  ? {
                      hubSeconds: live.hubSecondsToday ?? 0,
                      laptopStudySeconds: live.laptopStudySecondsToday ?? 0,
                      mobileStudySeconds: live.mobileStudySecondsToday ?? 0,
                      totalStudySeconds: live.totalSecondsToday,
                    }
                  : prev.kpis.todayStudyBreakdown,
              currentStreak: live.currentStreak,
              longestStreak: live.longestStreak,
            },
          };
        });

        const visSig = (live.visibleSessions ?? [])
          .map((s) => `${s.clientId ?? s.source}:${s.pageKey ?? s.videoId}`)
          .join(',');
        const sig = `${live.effectiveStatus}|${visSig}|${Math.floor(live.totalSecondsToday / 30)}`;
        if (lastLiveSigRef.current && sig !== lastLiveSigRef.current) {
          void loadMonitorReport({ silent: true });
        }
        lastLiveSigRef.current = sig;
      } catch {
        // Ignore transient aborts
      } finally {
        scheduleNext();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        void pollOnce();
      } else {
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
          timeoutId = null;
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    scheduleNext();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      inFlightAbort?.abort();
    };
  }, [monitorHandle, authMode, getValidToken, loadMonitorReport]);

  const todayKey = getLocalDateKey();
  const todayEntry = data.activityLog[todayKey];

  const { totalTrackedItems, fallbackCompletedCount } = useMemo(() => {
    const standaloneTotal = data.videos.length;
    const standaloneDone = data.videos.filter((v) => v.completed).length;
    let playlistItemsTotal = 0;
    let playlistItemsDone = 0;
    for (const pl of data.playlists) {
      const items = pl.items ?? [];
      playlistItemsTotal += items.length;
      playlistItemsDone += items.filter((i) => i.completed).length;
    }
    return {
      totalTrackedItems: standaloneTotal + playlistItemsTotal,
      fallbackCompletedCount: standaloneDone + playlistItemsDone,
    };
  }, [data.videos, data.playlists]);

  const stats = useMemo(
    () => calculateStreakStats(data.activityLog, fallbackCompletedCount),
    [data.activityLog, fallbackCompletedCount]
  );

  const metrics = useMemo(
    () =>
      computeUnifiedDashboardMetrics({
        localActivityLog: data.activityLog,
        localStats: stats,
        monitorReport,
        todayKey,
      }),
    [data.activityLog, stats, monitorReport, todayKey]
  );

  const heatmapWeeks = useMemo(
    () => buildStudyHeatmap(metrics.mergedActivityLog, 20),
    [metrics.mergedActivityLog]
  );

  const activeDaysCount = useMemo(
    () =>
      Object.values(metrics.mergedActivityLog).filter(
        (d) => (d.studyMinutes ?? 0) > 0 || (d.opened ?? 0) > 0 || (d.completed ?? 0) > 0
      ).length,
    [metrics.mergedActivityLog]
  );

  const studySeries14d = metrics.series14d;
  const hasChartMinutes = studySeries14d.some((d) => d.studyMinutes > 0);
  const hasChartLessons = studySeries14d.some((d) => d.opened > 0 || d.completed > 0);

  const categoryProgress = useMemo(() => {
    return sortedCategories
      .map((cat, idx) => {
        const counts = getCategoryCounts(cat.id);
        return {
          id: cat.id,
          name: cat.name,
          accent: getCategoryAccent(cat.accent, cat.id, idx),
          totalItems: counts.totalItems,
          completedItems: counts.completedItems,
          completionPercent: counts.completionPercent,
        };
      })
      .filter((c) => c.totalItems > 0);
  }, [sortedCategories, getCategoryCounts]);

  const activeCourses = useMemo(() => {
    return [...data.playlists]
      .sort((a, b) => {
        const aTime = a.lastAccessedAt ? new Date(a.lastAccessedAt).getTime() : 0;
        const bTime = b.lastAccessedAt ? new Date(b.lastAccessedAt).getTime() : 0;
        return bTime - aTime;
      })
      .slice(0, 6);
  }, [data.playlists]);

  const resumeTarget = useMemo(() => {
    const lp = data.lastPlayed;
    if (lp) {
      if (lp.type === 'playlist') {
        const pl = data.playlists.find((p) => p.id === lp.id);
        if (pl) {
          return {
            hasHistory: true,
            to: lp.videoId
              ? `/watch/playlist/${pl.id}?v=${encodeURIComponent(lp.videoId)}`
              : `/watch/playlist/${pl.id}`,
            title: lp.title,
            positionSeconds: lp.positionSeconds,
          };
        }
      } else if (lp.type === 'video') {
        const vid = data.videos.find((v) => v.id === lp.id);
        if (vid) {
          return {
            hasHistory: true,
            to: `/watch/video/${vid.id}`,
            title: lp.title,
            positionSeconds: lp.positionSeconds,
          };
        }
      }
    }

    const fallbackRecent = recentItems[0];
    if (fallbackRecent) {
      return {
        hasHistory: true,
        to: fallbackRecent.activeVideoId
          ? `/watch/${fallbackRecent.itemType}/${fallbackRecent.id}?v=${encodeURIComponent(
              fallbackRecent.activeVideoId
            )}`
          : `/watch/${fallbackRecent.itemType}/${fallbackRecent.id}`,
        title: fallbackRecent.title,
        positionSeconds: 0,
      };
    }

    const firstCourse = data.playlists[0];
    const firstVideo = data.videos[0];
    return {
      hasHistory: false,
      to: firstCourse
        ? `/watch/playlist/${firstCourse.id}`
        : firstVideo
          ? `/watch/video/${firstVideo.id}`
          : '/',
      title: '',
      positionSeconds: 0,
    };
  }, [data.lastPlayed, data.playlists, data.videos, recentItems]);

  const totalHoursNumeric = (metrics.totalStudyMinutes / 60).toFixed(1);
  const totalHubHoursNumeric = (metrics.totalHubMinutes / 60).toFixed(1);
  const totalDevicesHoursNumeric = (metrics.totalDevicesMinutes / 60).toFixed(1);
  const overallCompletionPct =
    totalTrackedItems > 0 ? Math.round((fallbackCompletedCount / totalTrackedItems) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-7 pb-12"
    >
      {/* Personalized Study Profile Hero */}
      <section
        className="surface-card relative overflow-hidden rounded-2xl p-6 sm:p-7"
        style={{
          background:
            'radial-gradient(circle at 90% 10%, rgba(244, 63, 94, 0.10), transparent 46%), radial-gradient(circle at 12% 90%, rgba(16, 185, 129, 0.08), transparent 42%), var(--bg-surface)',
        }}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            {user?.picture ? (
              <img
                src={user.picture}
                alt={firstName}
                className="h-16 w-16 sm:h-18 sm:w-18 shrink-0 rounded-full object-cover border-2 shadow-md"
                style={{ borderColor: 'var(--border-strong)' }}
              />
            ) : metrics.hasMonitorData ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-rose-500" />
                    Hub
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-emerald-500" />
                    Laptop
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-sky-500" />
                    Mobile
                  </span>
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={studySeries14d} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
                      <Bar dataKey="hubMinutes" name="Hub (min)" stackId="study" fill="#f43f5e" maxBarSize={20} />
                      <Bar dataKey="laptopMinutes" name="Laptop (min)" stackId="study" fill="#10b981" maxBarSize={20} />
                      <Bar dataKey="mobileMinutes" name="Mobile (min)" stackId="study" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <div className="flex h-16 w-16 sm:h-18 sm:w-18 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-rose-700 text-2xl font-bold text-white shadow-md">
                {firstName.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className="text-2xl sm:text-3xl font-bold tracking-tight truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {authMode === 'guest'
                    ? t.dashboard.guestTitle
                    : tf(t.dashboard.userTitle, { name: firstName })}
                </h1>
                {metrics.currentStreak >= 1 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-xs font-semibold text-amber-500">
                    <Sparkles className="h-3.5 w-3.5" />
                    {tf(t.dashboard.dayStreakBadge, { count: metrics.currentStreak })}
                  </span>
                )}
              </div>

              <p className="text-[15px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {authMode === 'guest'
                  ? t.dashboard.guestSub
                  : user?.email || t.dashboard.authSub}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
                <span>{tf(t.home.playlistsCount, { count: data.playlists.length })}</span>
                <span>•</span>
                <span>{tf(t.home.videosCount, { count: data.videos.length })}</span>
                <span>•</span>
                <span>{data.channels.length} channels</span>
                <span>•</span>
                <span>{tf(t.home.subjectsCount, { count: sortedCategories.length })}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
            <Link
              to={resumeTarget.to}
              data-testid="dashboard-resume-btn"
              title={resumeTarget.title || undefined}
              className="btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
            >
              <Play className="h-4 w-4 fill-current" />
              {resumeTarget.hasHistory ? t.dashboard.resumeWatching : t.dashboard.startLearning}
            </Link>
            {resumeTarget.hasHistory && resumeTarget.title && (
              <span
                className="max-w-[260px] truncate text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                {resumeTarget.positionSeconds > 5
                  ? `${tf(t.dashboard.resumedFromPrefix, {
                      time: formatTimestamp(Math.max(0, Math.floor(resumeTarget.positionSeconds) - 5)),
                    })} • `
                  : ''}
                {resumeTarget.title}
              </span>
            )}
          </div>
        </div>

        {/* Today's Cross-Device Study Goal Progress Bar */}
        <div
          className="mt-5 border-t pt-4 space-y-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className="inline-flex items-center gap-1.5 font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              <Target className="h-3.5 w-3.5 text-emerald-500" />
              Today&apos;s Study Goal
            </span>
            <div className="font-mono-stats flex flex-wrap items-center gap-2">
              <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                {formatStudyDurationExact(metrics.todayTotalSeconds, metrics.todayTotalMinutes)}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>
                / {formatStudyMinutes(metrics.dailyGoalMinutes)}
              </span>
              <span className="font-semibold text-emerald-500">{metrics.dailyGoalPercent}%</span>
            </div>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--bg-canvas)' }}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${metrics.dailyGoalPercent}%` }}
            />
          </div>
          {metrics.hasMonitorData && (
            <p className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Hub {formatStudyDurationExact(metrics.todayHubSeconds)} • Laptop{' '}
              {formatStudyDurationExact(metrics.todayLaptopSeconds)} • Mobile{' '}
              {formatStudyDurationExact(metrics.todayMobileSeconds)}
            </p>
          )}
        </div>
      </section>

      {/* Unified Live Multi-Device Monitor Strip (Hub Player + Laptop + Mobile) */}
      {monitorHandle && (
        <UnifiedMultiDeviceLiveStrip
          status={monitorReport?.profile.liveStatus ?? 'offline'}
          watching={monitorReport?.profile.currentlyWatching ?? null}
          visibleSessions={monitorReport?.profile.visibleSessions ?? []}
          backgroundMedia={monitorReport?.profile.backgroundMedia ?? []}
          mobileState={monitorReport?.profile.mobileState ?? monitorProfile?.mobileState ?? null}
          serverNow={monitorReport?.serverNow}
          realtimeStatus={realtimeStatus}
          monitorHandle={monitorHandle}
          lastActiveAt={monitorReport?.profile.lastActiveAt ?? monitorProfile?.lastSeenAt ?? null}
        />
      )}

      {/* Top KPI Stat Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              {t.dashboard.currentStreak}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
              <Flame className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {metrics.currentStreak}
              <span className="ml-1 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                {t.dashboard.days}
              </span>
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              <Award className="h-3.5 w-3.5 text-violet-400" />
              {tf(t.dashboard.bestStreak, { count: metrics.longestStreak })}
            </span>
          </div>
        </div>

        <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              {t.dashboard.studiedToday}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/12 text-rose-500">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {formatStudyDurationExact(metrics.todayTotalSeconds, metrics.todayTotalMinutes)}
              </p>
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {tf(t.dashboard.openedToday, { count: todayEntry?.opened ?? 0 })}
              </span>
            </div>
            {metrics.hasMonitorData && (
              <p className="font-mono-stats truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Hub {formatStudyDurationExact(metrics.todayHubSeconds)} • Laptop{' '}
                {formatStudyDurationExact(metrics.todayLaptopSeconds)} • Mobile{' '}
                {formatStudyDurationExact(metrics.todayMobileSeconds)}
              </p>
            )}
          </div>
        </div>

        <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              {t.dashboard.totalStudyHours}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-500">
              <Timer className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {totalHoursNumeric}
                <span className="ml-1 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                  {t.dashboard.hrs}
                </span>
              </p>
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {tf(t.dashboard.activeDays, { count: activeDaysCount })}
              </span>
            </div>
            {metrics.hasMonitorData && (
              <p className="font-mono-stats truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Hub {totalHubHoursNumeric}h • Devices {totalDevicesHoursNumeric}h
              </p>
            )}
          </div>
        </div>

        <div className="surface-card-hover flex h-full flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              {t.dashboard.lessonsCompleted}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <p className="font-mono-stats text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {stats.totalCompleted}
            </p>
            <span className="font-mono-stats text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {totalTrackedItems > 0
                ? tf(t.dashboard.pctOfLibrary, { pct: overallCompletionPct })
                : t.dashboard.markedDone}
            </span>
          </div>
        </div>
      </section>

      {/* Full-Width GitHub/LeetCode-Style Study Consistency Heatmap */}
      <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
              <Flame className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {t.dashboard.heatmapTitle}
              </h2>
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                {t.dashboard.heatmapSub}
              </p>
            </div>
          </div>

          <span className="font-mono-stats text-xs" style={{ color: 'var(--text-secondary)' }}>
            {hoveredCell
              ? `${hoveredCell.label}: ${formatStudyMinutes(hoveredCell.studyMinutes)} studied • ${hoveredCell.opened} opened • ${hoveredCell.completed} completed`
              : `${activeDaysCount} active day${activeDaysCount === 1 ? '' : 's'} logged`}
          </span>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex flex-col gap-1.5 pr-4">
            <div className="flex gap-1.5 pl-6 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {heatmapWeeks.map((week) => (
                <div
                  key={week.weekIndex}
                  className="relative h-3.5 w-4 shrink-0 overflow-visible font-mono"
                >
                  {week.monthLabel && (
                    <span className="absolute left-0 top-0 whitespace-nowrap">{week.monthLabel}</span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-start gap-1.5">
              <div
                className="flex w-4.5 shrink-0 flex-col gap-1.5 pt-0.5 font-mono text-[9px] leading-4"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="h-4 opacity-0">S</span>
                <span className="h-4">M</span>
                <span className="h-4 opacity-0">T</span>
                <span className="h-4">W</span>
                <span className="h-4 opacity-0">T</span>
                <span className="h-4">F</span>
                <span className="h-4 opacity-0">S</span>
              </div>

              <div className="flex gap-1.5">
                {heatmapWeeks.map((week) => (
                  <div key={week.weekIndex} className="flex flex-col gap-1.5">
                    {week.days.map((cell) => {
                      if (cell.isFuture) {
                        return <div key={cell.dateKey} className="h-4 w-4 shrink-0" aria-hidden="true" />;
                      }
                      return (
                        <button
                          key={cell.dateKey}
                          type="button"
                          onMouseEnter={() => setHoveredCell(cell)}
                          onMouseLeave={() => setHoveredCell(null)}
                          onFocus={() => setHoveredCell(cell)}
                          onBlur={() => setHoveredCell(null)}
                          title={`${cell.label} — ${formatStudyMinutes(cell.studyMinutes)} studied, ${cell.opened} opened, ${cell.completed} completed`}
                          aria-label={`${cell.label}: ${formatStudyMinutes(cell.studyMinutes)} studied, ${cell.opened} opened, ${cell.completed} completed`}
                          className={`h-4 w-4 shrink-0 rounded-[4px] border transition-transform hover:scale-125 ${LEVEL_CLASSES[cell.level]} ${
                            cell.isToday ? 'ring-1 ring-zinc-900 dark:ring-zinc-100' : ''
                          }`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>Hover any square to inspect daily watch minutes and completed lessons</span>
          <div className="flex items-center gap-1.5">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span key={lvl} className={`h-3 w-3 rounded-[3px] border ${LEVEL_CLASSES[lvl]}`} />
            ))}
            <span>More</span>
          </div>
        </div>
      </section>

      {/* Two-Column Analytics Charts: 14-Day Activity + Category Completion */}
      <section className="grid gap-5 lg:grid-cols-2">
        {/* 14-Day Study Activity Chart */}
        <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4.5 w-4.5 text-rose-500" />
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {t.dashboard.activityChartTitle}
              </h2>
            </div>

            <div
              className="inline-flex rounded-lg border p-0.5"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <button
                type="button"
                onClick={() => setChartMode('minutes')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  chartMode === 'minutes' ? 'bg-rose-600 text-white' : 'hover:opacity-80'
                }`}
                style={chartMode === 'minutes' ? undefined : { color: 'var(--text-muted)' }}
              >
                {t.dashboard.studyTimeTab}
              </button>
              <button
                type="button"
                onClick={() => setChartMode('lessons')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  chartMode === 'lessons' ? 'bg-emerald-600 text-white' : 'hover:opacity-80'
                }`}
                style={chartMode === 'lessons' ? undefined : { color: 'var(--text-muted)' }}
              >
                {t.dashboard.lessonsTab}
              </button>
            </div>
          </div>

          {chartMode === 'minutes' ? (
            !hasChartMinutes ? (
              <div className="flex h-56 flex-col items-center justify-center text-center px-4">
                <Clock className="h-7 w-7 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
                <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  No watch time recorded in the last 14 days
                </p>
                <p className="mt-1 text-xs max-w-sm" style={{ color: 'var(--text-muted)' }}>
                  Study minutes accumulate automatically while watching lectures inside the Player.
                </p>
              </div>
            ) : metrics.hasMonitorData ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-rose-500" />
                    Hub
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-emerald-500" />
                    Laptop
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] bg-sky-500" />
                    Mobile
                  </span>
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={studySeries14d} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
                      <Bar dataKey="hubMinutes" name="Hub (min)" stackId="study" fill="#f43f5e" maxBarSize={20} />
                      <Bar dataKey="laptopMinutes" name="Laptop (min)" stackId="study" fill="#10b981" maxBarSize={20} />
                      <Bar dataKey="mobileMinutes" name="Mobile (min)" stackId="study" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={studySeries14d} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="studyMinutesGradient" x1="0" y1="0" x2="0" y2="1">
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
                      dataKey="studyMinutes"
                      name="Minutes Studied"
                      stroke="#f43f5e"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#studyMinutesGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )
          ) : !hasChartLessons ? (
            <div className="flex h-56 flex-col items-center justify-center text-center px-4">
              <BarChart3 className="h-7 w-7 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                No lesson activity recorded in the last 14 days
              </p>
              <p className="mt-1 text-xs max-w-sm" style={{ color: 'var(--text-muted)' }}>
                Lessons opened or marked complete automatically appear here.
              </p>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studySeries14d} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
                  <Bar dataKey="opened" name="Opened" fill="#71717a" radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Category Completion Progress */}
        <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4.5 w-4.5 text-emerald-500" />
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {t.dashboard.categoryMastery}
              </h2>
            </div>
            {totalTrackedItems > 0 && (
              <span className="font-mono-stats text-xs" style={{ color: 'var(--text-muted)' }}>
                {fallbackCompletedCount}/{totalTrackedItems} lessons done
              </span>
            )}
          </div>

          {categoryProgress.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center text-center px-4">
              <BookOpen className="h-7 w-7 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                No tracked courses yet
              </p>
              <p className="mt-1 text-xs max-w-sm" style={{ color: 'var(--text-muted)' }}>
                Add playlists or videos to any learning category to visualize completion mastery here.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5 max-h-56 overflow-y-auto pr-1">
              {categoryProgress.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/category/${cat.id}`}
                  className="block rounded-xl border p-3 transition-colors hover:bg-black/3 dark:hover:bg-white/4"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {cat.name}
                    </span>
                    <span className="font-mono-stats shrink-0 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {cat.completedItems}/{cat.totalItems} ({cat.completionPercent}%)
                    </span>
                  </div>
                  <div
                    className="mt-2 h-2 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${cat.accent.barColor}`}
                      style={{ width: `${cat.completionPercent}%` }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quick Resume In-Progress Courses */}
      <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListVideo className="h-4.5 w-4.5 text-rose-500" />
            <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {t.dashboard.activeCoursesTitle}
            </h2>
          </div>
          <Link
            to="/playlists"
            className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t.dashboard.allPlaylists}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {activeCourses.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-[15px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t.dashboard.noCoursesYet}
            </p>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
              {t.dashboard.noCoursesDesc}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeCourses.map((pl) => {
              const items = pl.items ?? [];
              const done = items.filter((i) => i.completed).length;
              const pct = items.length > 0 ? Math.round((done / items.length) * 100) : 0;
              const cat = getCategoryById(pl.categoryId);
              return (
                <Link
                  key={pl.id}
                  to={`/watch/playlist/${pl.id}`}
                  className="surface-card-hover group flex flex-col justify-between rounded-xl p-4 gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <span className="truncate font-medium">{cat?.name ?? 'Course'}</span>
                      <span className="shrink-0">
                        {pl.lastAccessedAt ? formatRelativeTime(pl.lastAccessedAt) : 'Not started'}
                      </span>
                    </div>
                    <h3
                      className="line-clamp-2 text-[15px] font-semibold leading-snug transition-colors group-hover:text-rose-500"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {pl.title}
                    </h3>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: 'var(--text-muted)' }}>
                        {items.length > 0 ? `${done}/${items.length} lessons` : `${pl.videoCount ?? 0} videos`}
                      </span>
                      <span className="font-mono-stats font-semibold text-emerald-500">
                        {pct}%
                      </span>
                    </div>
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </motion.div>
  );
}
