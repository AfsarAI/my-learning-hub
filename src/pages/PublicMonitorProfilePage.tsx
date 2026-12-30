import {
  Activity,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  GitBranch,
  GraduationCap,
  Laptop,
  Loader2,
  Lock,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BrowserActivityTab } from '../components/monitor/BrowserActivityTab';
import { CodingStatsTab } from '../components/monitor/CodingStatsTab';
import { isMobileActivelyLive, LiveWatchingCard } from '../components/monitor/LiveWatchingCard';
import { MobileActivityTab } from '../components/monitor/MobileActivityTab';
import { StudyHeatmap, type ActivityHeatmapDatum } from '../components/monitor/StudyHeatmap';
import { useAuth } from '../context/AuthContext';
import { requestGoogleIdentityToken } from '../services/googleAuthService';
import {
  subscribeMonitorRealtime,
  type RealtimeConnectionStatus,
} from '../services/monitorRealtime';
import {
  fetchMonitorLive,
  fetchMonitorProfileView,
  MonitorApiError,
  syncExternalCodingStats,
  unlockMonitorProfile,
  type LiveStatus,
  type MonitorRange,
  type MonitorViewResponse,
} from '../services/monitorService';
import { formatRelativeTime, formatStudyMinutes, formatTimestamp, getLocalDateKey } from '../utils/format';

function formatWatchDuration(seconds?: number, minutes?: number): string {
  const s = typeof seconds === 'number' && seconds > 0 ? Math.round(seconds) : (minutes ?? 0) * 60;
  if (s <= 0) return '0s';
  if (s < 60) return `${s}s`;
  if (s < 120) {
    const rem = s % 60;
    return rem > 0 ? `1m ${rem}s` : '1m';
  }
  return formatStudyMinutes(Math.round(s / 60));
}

type ReportTab = 'study' | 'laptop' | 'mobile' | 'coding';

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

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function PublicMonitorProfilePage() {
  const { handle: rawHandle = '' } = useParams<{ handle: string }>();
  const handle = rawHandle.trim().toLowerCase().replace(/^@+/, '');
  const { authMode, getValidToken } = useAuth();

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('mlh_viewer_theme');
      if (saved === 'light') return false;
      if (saved === 'dark') return true;
    } catch {
      // Ignore storage errors
    }
    return document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('mlh_viewer_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  const [range, setRange] = useState<MonitorRange>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateKey());
  const [activeTab, setActiveTab] = useState<ReportTab>('study');

  const [status, setStatus] = useState<'loading' | 'locked' | 'not_found' | 'error' | 'unlocked'>('loading');
  const [lockPinEnabled, setLockPinEnabled] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [report, setReport] = useState<MonitorViewResponse | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Unlock form state
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [viewerToken, setViewerToken] = useState<string | null>(null);

  // Coding sync state
  const [isSyncingCoding, setIsSyncingCoding] = useState(false);
  const [syncWarnings, setSyncWarnings] = useState<string[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const realtimeStatusRef = useRef<RealtimeConnectionStatus>('disconnected');
  realtimeStatusRef.current = realtimeStatus;
  const lastRealtimeRefreshMsRef = useRef(0);
  const autoSyncedHandleRef = useRef<string | null>(null);
  const lastLiveSigRef = useRef<string>('');
  const liveStatusRef = useRef<LiveStatus>('offline');
  const reportRef = useRef<MonitorViewResponse | null>(null);
  reportRef.current = report;
  if (report?.profile.liveStatus) {
    liveStatusRef.current = report.profile.liveStatus;
  }

  const loadReport = useCallback(
    async (opts?: { silent?: boolean; overrideToken?: string | null }) => {
      if (!handle) {
        setStatus('not_found');
        return;
      }
      if (opts?.silent) {
        setIsRefreshing(true);
      } else if (!reportRef.current) {
        setStatus('loading');
      }
      setErrorMessage(null);

      try {
        const existingAuthToken =
          opts?.overrideToken !== undefined
            ? opts.overrideToken
            : viewerToken || (authMode === 'authenticated' ? await getValidToken() : null);

        const data = await fetchMonitorProfileView(handle, {
          range,
          date: range === 'date' ? selectedDate : undefined,
          token: existingAuthToken,
        });
        setReport(data);
        setStatus('unlocked');
        if (!data.coding.hasCoding && activeTab === 'coding') {
          setActiveTab('study');
        }
      } catch (err) {
        if (err instanceof MonitorApiError) {
          if (err.status === 401 && err.code === 'LOCKED') {
            setLockPinEnabled(err.profileMeta?.pinEnabled ?? true);
            setStatus('locked');
            return;
          }
          if (err.status === 404) {
            setStatus('not_found');
            return;
          }
          if (!opts?.silent) {
            setErrorMessage(err.message);
            setStatus('error');
          }
          return;
        }
        if (!opts?.silent) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load study profile.');
          setStatus('error');
        }
      } finally {
        setIsRefreshing(false);
      }
    },
    [handle, range, selectedDate, viewerToken, authMode, getValidToken, activeTab]
  );

  // Initial load + reload on handle/range/date change
  useEffect(() => {
    autoSyncedHandleRef.current = null;
    lastLiveSigRef.current = '';
    void loadReport({ silent: status === 'unlocked' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle, range, selectedDate]);

  // Primary Path: Sub-Second Supabase Realtime Broadcast WebSocket (~150-400ms latency!)
  const realtimeConfig = report?.realtime ?? null;
  useEffect(() => {
    if (status !== 'unlocked' || !realtimeConfig?.url || !realtimeConfig?.anonKey || !realtimeConfig?.topic) {
      setRealtimeStatus('disconnected');
      return;
    }

    const unsubscribe = subscribeMonitorRealtime(realtimeConfig, {
      onStatusChange: (next) => setRealtimeStatus(next),
      onUpdate: (live) => {
        liveStatusRef.current = live.effectiveStatus;
        setReport((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            serverNow: live.serverNow || prev.serverNow,
            profile: {
              ...prev.profile,
              liveStatus: live.effectiveStatus,
              currentlyWatching: live.currentlyWatching,
              visibleSessions: live.visibleSessions ?? (live.currentlyWatching ? [live.currentlyWatching] : []),
              backgroundMedia: live.backgroundMedia ?? [],
              mobileState: live.mobileState ?? prev.profile.mobileState,
              mobileLastConnectedAt: live.mobileLastConnectedAt ?? prev.profile.mobileLastConnectedAt,
              lastActiveAt: live.lastActiveAt ?? prev.profile.lastActiveAt,
              deviceOnlineAt: live.deviceOnlineAt ?? prev.profile.deviceOnlineAt,
              extLastConnectedAt: live.extLastConnectedAt ?? prev.profile.extLastConnectedAt,
              desktopLastConnectedAt: live.desktopLastConnectedAt ?? prev.profile.desktopLastConnectedAt,
            },
            browserActivity: prev.browserActivity
              ? {
                  ...prev.browserActivity,
                  extLastConnectedAt:
                    live.extLastConnectedAt ?? prev.browserActivity.extLastConnectedAt,
                  desktopConnected:
                    Boolean(live.desktopLastConnectedAt) || prev.browserActivity.desktopConnected,
                  desktopLastConnectedAt:
                    live.desktopLastConnectedAt ?? prev.browserActivity.desktopLastConnectedAt,
                }
              : prev.browserActivity,
            mobileActivity: prev.mobileActivity
              ? {
                  ...prev.mobileActivity,
                  connected:
                    Boolean(live.mobileLastConnectedAt) || prev.mobileActivity.connected,
                  lastConnectedAt:
                    live.mobileLastConnectedAt ?? prev.mobileActivity.lastConnectedAt,
                }
              : prev.mobileActivity,
          };
        });

        // Silently refresh full report (throttled ~5s) when session keys/status change
        const visSig = (live.visibleSessions ?? [])
          .map((s) => `${s.clientId ?? s.source}:${s.pageKey ?? s.videoId}`)
          .join(',');
        const mobSig = live.mobileState
          ? `${live.mobileState.status}:${live.mobileState.packageName ?? ''}:${live.mobileState.isShort ? 1 : 0}:${live.mobileState.isPrivateWindow ? 1 : 0}:${live.mobileState.incognitoOpen ? 1 : 0}`
          : '';
        const sig = `${live.effectiveStatus}|${visSig}|${mobSig}`;
        const nowMs = Date.now();
        if (lastLiveSigRef.current && sig !== lastLiveSigRef.current && nowMs - lastRealtimeRefreshMsRef.current > 5_000) {
          lastRealtimeRefreshMsRef.current = nowMs;
          void loadReport({ silent: true });
        }
        lastLiveSigRef.current = sig;
      },
    });

    return () => {
      unsubscribe();
      setRealtimeStatus('disconnected');
    };
  }, [status, realtimeConfig?.url, realtimeConfig?.anonKey, realtimeConfig?.topic, loadReport]);

  // Calm Fallback Polling: 20s ONLY when tab visible AND WebSocket disconnected/reconnecting
  useEffect(() => {
    if (status !== 'unlocked' || !handle) return;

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
        const token = viewerToken || (authMode === 'authenticated' ? await getValidToken() : null);
        const live = await fetchMonitorLive(handle, { token, signal: controller.signal });
        if (cancelled) return;

        liveStatusRef.current = live.effectiveStatus;

        // Patch live state cleanly without resetting scroll, charts, or active tab
        setReport((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            serverNow: live.serverNow,
            profile: {
              ...prev.profile,
              liveStatus: live.effectiveStatus,
              currentlyWatching: live.currentlyWatching,
              visibleSessions: live.visibleSessions ?? (live.currentlyWatching ? [live.currentlyWatching] : []),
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
            browserActivity: prev.browserActivity
              ? {
                  ...prev.browserActivity,
                  extLastConnectedAt:
                    live.extLastConnectedAt ?? prev.browserActivity.extLastConnectedAt,
                  desktopConnected:
                    Boolean(live.desktopLastConnectedAt) || prev.browserActivity.desktopConnected,
                  desktopLastConnectedAt:
                    live.desktopLastConnectedAt ?? prev.browserActivity.desktopLastConnectedAt,
                }
              : prev.browserActivity,
            mobileActivity: prev.mobileActivity
              ? {
                  ...prev.mobileActivity,
                  connected:
                    Boolean(live.mobileLastConnectedAt) || prev.mobileActivity.connected,
                  lastConnectedAt:
                    live.mobileLastConnectedAt ?? prev.mobileActivity.lastConnectedAt,
                }
              : prev.mobileActivity,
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

        // Silently refresh full report when state changes meaningfully
        const visSig = (live.visibleSessions ?? []).map((s) => `${s.clientId ?? s.source}:${s.pageKey ?? s.videoId}`).join(',');
        const sig = `${live.effectiveStatus}|${visSig}|${live.lecturesCountToday}|${live.completedCountToday}|${Math.floor(live.totalSecondsToday / 15)}|${Math.floor((live.ytDistractionSecondsToday ?? 0) / 15)}|${Math.floor((live.browserDistractionSecondsToday ?? 0) / 15)}`;
        if (lastLiveSigRef.current && sig !== lastLiveSigRef.current) {
          void loadReport({ silent: true });
        }
        lastLiveSigRef.current = sig;
      } catch {
        // Silently ignore transient network aborts during polling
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
        inFlightAbort?.abort();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      inFlightAbort?.abort();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [status, handle, viewerToken, authMode, getValidToken, loadReport]);

  const handleSyncCoding = useCallback(
    async (opts?: { auto?: boolean }) => {
      const current = reportRef.current;
      if (!current) return;
      setIsSyncingCoding(true);
      if (!opts?.auto) setSyncWarnings([]);
      try {
        const token = viewerToken || (authMode === 'authenticated' ? await getValidToken() : null);
        const res = await syncExternalCodingStats({
          handle: current.profile.handle,
          token,
          force: !opts?.auto && current.access.isOwner,
          auto: opts?.auto,
        });
        setSyncWarnings(res.warnings ?? []);
        setReport((prev) =>
          prev
            ? {
                ...prev,
                coding: {
                  ...prev.coding,
                  leetcode: res.leetcode ?? prev.coding.leetcode,
                  github: res.github ?? prev.coding.github,
                },
              }
            : prev
        );
      } catch (err) {
        setSyncWarnings([
          err instanceof Error ? err.message : 'Could not sync coding stats right now.',
        ]);
      } finally {
        setIsSyncingCoding(false);
      }
    },
    [viewerToken, authMode, getValidToken]
  );

  // Auto-sync missing or >15m-stale LeetCode/GitHub stats seamlessly on view (no manual click required!)
  useEffect(() => {
    if (status !== 'unlocked' || !report || !report.coding.hasCoding) return;
    if (autoSyncedHandleRef.current === report.profile.handle) return;

    const STALE_MS = 15 * 60 * 1000;
    const now = Date.now();
    const lcNeedsSync =
      Boolean(report.coding.leetcodeUsername) &&
      (!report.coding.leetcode || now - Date.parse(report.coding.leetcode.syncedAt) > STALE_MS);
    const ghNeedsSync =
      Boolean(report.coding.githubUsername) &&
      (!report.coding.github || now - Date.parse(report.coding.github.syncedAt) > STALE_MS);

    autoSyncedHandleRef.current = report.profile.handle;
    if (lcNeedsSync || ghNeedsSync) {
      void handleSyncCoding({ auto: true });
    }
  }, [status, report, handleSyncCoding]);

  const studyHeatmapData = useMemo<Record<string, ActivityHeatmapDatum>>(() => {
    const out: Record<string, ActivityHeatmapDatum> = {};
    if (!report) return out;
    for (const [dateKey, entry] of Object.entries(report.heatmap)) {
      out[dateKey] = {
        value: entry.minutes,
        secondary: `${entry.lectures} lecture${entry.lectures === 1 ? '' : 's'} • ${entry.completed} done`,
      };
    }
    return out;
  }, [report]);

  const trendSeries = useMemo(() => {
    if (!report) return [];
    return report.dailyTrend.map((d) => ({
      date: formatTrendLabel(d.date),
      minutes: d.minutes,
      lectures: d.lectures,
      completed: d.completed,
    }));
  }, [report]);

  const maxSubjectMinutes = useMemo(() => {
    if (!report || report.subjectBreakdown.length === 0) return 1;
    return Math.max(1, ...report.subjectBreakdown.map((s) => s.minutes));
  }, [report]);

  const handlePinUnlock = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{4,6}$/.test(cleaned)) {
      setUnlockError('Please enter a 4 to 6 digit numeric PIN.');
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      await unlockMonitorProfile(handle, { method: 'pin', pin: cleaned });
      setPinInput('');
      await loadReport({ silent: false });
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Incorrect PIN.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleGoogleUnlock = async () => {
    setUnlocking(true);
    setUnlockError(null);
    try {
      const existingToken = authMode === 'authenticated' ? await getValidToken() : null;
      const tokenToUse = existingToken || (await requestGoogleIdentityToken()).accessToken;
      await unlockMonitorProfile(handle, { method: 'google', token: tokenToUse });
      setViewerToken(tokenToUse);
      await loadReport({ silent: false, overrideToken: tokenToUse });
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Google verification failed.');
    } finally {
      setUnlocking(false);
    }
  };

  const dailyGoalPct = report
    ? Math.min(100, Math.round((report.kpis.todayMinutes / Math.max(1, report.kpis.dailyGoalMinutes)) * 100))
    : 0;

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Minimal Standalone Header */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                My Learning Hub
              </p>
              <p className="hidden sm:block truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Private Study Profile
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            {status === 'unlocked' && realtimeStatus === 'connected' && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-500"
                title="Connected via Supabase Realtime Broadcast (sub-second live push)"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Realtime
              </span>
            )}
            {status === 'unlocked' && (
              <button
                type="button"
                onClick={() => void loadReport({ silent: true })}
                disabled={isRefreshing}
                aria-label="Refresh report"
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-rose-500' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="btn-secondary rounded-lg p-2 cursor-pointer"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {authMode === 'authenticated' && (
              <Link
                to="/monitor"
                className="btn-secondary hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Monitor Hub
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
        {/* LOADING */}
        {status === 'loading' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24">
            <Loader2 className="h-6 w-6 animate-spin text-rose-500" />
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Loading private study profile...
            </p>
          </div>
        )}

        {/* 404 NOT FOUND */}
        {status === 'not_found' && (
          <div className="flex flex-1 items-center justify-center py-16">
            <div className="surface-card w-full max-w-md rounded-2xl p-8 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-500/12 text-zinc-400">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  Study profile not found
                </h1>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  No private study profile exists for <span className="font-mono">@{handle || 'unknown'}</span>. Double-check the link with the owner.
                </p>
              </div>
              <Link
                to="/"
                className="btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold"
              >
                Go to My Learning Hub
              </Link>
            </div>
          </div>
        )}

        {/* ERROR */}
        {status === 'error' && (
          <div className="flex flex-1 items-center justify-center py-16">
            <div className="surface-card w-full max-w-md rounded-2xl p-8 text-center space-y-4">
              <h1 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                Unable to load profile
              </h1>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {errorMessage || 'Please try again in a moment.'}
              </p>
              <button
                type="button"
                onClick={() => void loadReport()}
                className="btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          </div>
        )}

        {/* LOCK SCREEN (Zero Private Data Leaked!) */}
        {status === 'locked' && (
          <div className="flex flex-1 items-center justify-center py-10 sm:py-16">
            <div className="surface-card w-full max-w-md rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl">
              <div className="space-y-2 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-500">
                  <Lock className="h-5 w-5" />
                </div>
                <p className="font-mono text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Private Study Profile • @{handle}
                </p>
                <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  Unlock to view study progress
                </h1>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  You only unlock once — this browser remembers your access for 60 days.
                </p>
              </div>

              {unlockError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500">
                  {unlockError}
                </div>
              )}

              {lockPinEnabled && (
                <form onSubmit={(e) => void handlePinUnlock(e)} className="space-y-3">
                  <label
                    htmlFor="monitor-pin-input"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Enter 4–6 digit PIN
                  </label>
                  <div className="relative">
                    <input
                      id="monitor-pin-input"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••"
                      className="input-field font-mono-stats w-full rounded-xl px-4 py-3 pr-11 text-center text-lg tracking-[0.35em]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={unlocking || pinInput.length < 4}
                    className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {unlocking ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" />
                    )}
                    Unlock Profile
                  </button>
                </form>
              )}

              {lockPinEnabled && (
                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
                  <span className="px-3 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Or
                  </span>
                  <div className="flex-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
                </div>
              )}

              <button
                type="button"
                disabled={unlocking}
                onClick={() => void handleGoogleUnlock()}
                className="btn-secondary flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <GoogleMark />
                Sign in with Invited Google Email
              </button>

              <p className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Protected with HttpOnly signed session cookies. Zero study data is exposed before verification.
              </p>
            </div>
          </div>
        )}

        {/* UNLOCKED REPORT DASHBOARD */}
        {status === 'unlocked' && report && (
          <div className="space-y-6 pb-12">
            {/* Hero Profile Header */}
            <section
              className="surface-card rounded-2xl p-5 sm:p-7 space-y-5"
              style={{
                background: isDark
                  ? 'radial-gradient(circle at 92% 8%, rgba(244,63,94,0.09), transparent 44%), radial-gradient(circle at 8% 92%, rgba(16,185,129,0.07), transparent 42%), var(--bg-surface)'
                  : 'radial-gradient(circle at 92% 8%, rgba(225,29,72,0.06), transparent 44%), radial-gradient(circle at 8% 92%, rgba(16,185,129,0.05), transparent 42%), var(--bg-surface)',
              }}
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-4 min-w-0">
                  {report.profile.avatarUrl ? (
                    <img
                      src={report.profile.avatarUrl}
                      alt={report.profile.displayName}
                      className="h-16 w-16 sm:h-18 sm:w-18 shrink-0 rounded-full object-cover border-2"
                      style={{ borderColor: 'var(--border-strong)' }}
                    />
                  ) : (
                    <div className="flex h-16 w-16 sm:h-18 sm:w-18 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-rose-700 text-2xl font-bold text-white">
                      {report.profile.displayName.slice(0, 1).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-2xl font-bold tracking-tight truncate" style={{ color: 'var(--text-primary)' }}>
                        {report.profile.displayName}
                      </h1>
                      <span className="font-mono text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                        @{report.profile.handle}
                      </span>
                      {report.access.isOwner && (
                        <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                          Owner View
                        </span>
                      )}
                    </div>

                    {report.profile.bio && (
                      <p className="max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {report.profile.bio}
                      </p>
                    )}

                    {/* Dual-Device Online / Away / Offline Status Pill */}
                    {!(
                      (report.profile.liveStatus === 'watching' ||
                        report.profile.liveStatus === 'active' ||
                        report.profile.liveStatus === 'paused') &&
                      ((report.profile.visibleSessions && report.profile.visibleSessions.length > 0) ||
                        report.profile.currentlyWatching)
                    ) && (() => {
                      const ls = report.profile.liveStatus;
                      const ms = report.profile.mobileState;
                      const laptopOnline = ls === 'online';
                      const laptopAway = ls === 'away' || ls === 'idle';
                      const mobileStatus = ms?.status ?? 'offline';
                      const mobileActive = isMobileActivelyLive(ms);
                      const mobileIdleOrLocked =
                        mobileStatus === 'idle' ||
                        mobileStatus === 'screen_off' ||
                        (!mobileActive && ms?.appName === 'Home Screen' && mobileStatus !== 'offline');
                      const mobileConnected = mobileActive || mobileIdleOrLocked;

                      const anyOnline = laptopOnline || mobileActive;
                      const anyAwayOnly = !anyOnline && (laptopAway || mobileIdleOrLocked);
                      const lastRef = report.profile.lastSeenAt || report.profile.lastActiveAt;

                      let pillText: string;
                      if (laptopOnline && mobileActive) {
                        pillText = 'Online • Laptop & Mobile active';
                      } else if (laptopOnline && mobileIdleOrLocked) {
                        pillText = 'Online • Laptop active • Mobile idle';
                      } else if (!laptopOnline && !laptopAway && mobileActive) {
                        pillText = 'Online • Mobile active';
                      } else if (laptopOnline && !mobileConnected) {
                        pillText = 'Online • Laptop active';
                      } else if (laptopAway && mobileActive) {
                        pillText = 'Online • Mobile active • Laptop away';
                      } else if (anyAwayOnly) {
                        pillText =
                          !laptopOnline && !laptopAway && mobileIdleOrLocked
                            ? 'Online • Mobile connected (Idle)'
                            : `Online • Away / Idle${report.profile.lastActiveAt ? ` • Active ${formatRelativeTime(report.profile.lastActiveAt)}` : ''}`;
                      } else if (lastRef) {
                        pillText = `Offline • Last seen ${formatRelativeTime(lastRef)}`;
                      } else {
                        pillText = 'Offline • No recent activity yet';
                      }

                      return (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span
                            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
                              anyAwayOnly
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                                : anyOnline
                                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                                  : ''
                            }`}
                            style={
                              anyAwayOnly || anyOnline
                                ? undefined
                                : {
                                    borderColor: 'var(--border-subtle)',
                                    backgroundColor: 'var(--bg-canvas)',
                                    color: 'var(--text-secondary)',
                                  }
                            }
                          >
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                anyAwayOnly
                                  ? 'bg-amber-500'
                                  : anyOnline
                                    ? 'bg-emerald-500'
                                    : 'bg-zinc-400'
                              }`}
                            />
                            {pillText}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* External Quick Badges (ONLY if configured!) */}
                {(report.profile.codolioUsername ||
                  report.profile.leetcodeUsername ||
                  report.profile.githubUsername) && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {report.profile.codolioUsername && (
                      <a
                        href={`https://codolio.com/profile/${encodeURIComponent(report.profile.codolioUsername)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-3 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Codolio
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {report.profile.leetcodeUsername && (
                      <a
                        href={`https://leetcode.com/u/${encodeURIComponent(report.profile.leetcodeUsername)}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
                      >
                        LeetCode
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {report.profile.githubUsername && (
                      <a
                        href={`https://github.com/${encodeURIComponent(report.profile.githubUsername)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        GitHub
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Dedicated Broadcast-Grade LIVE / Split-Screen / Simultaneous Laptop + Mobile Cards */}
              {((report.profile.liveStatus === 'watching' ||
                report.profile.liveStatus === 'active' ||
                report.profile.liveStatus === 'paused') &&
                ((report.profile.visibleSessions && report.profile.visibleSessions.length > 0) ||
                  report.profile.currentlyWatching)) ||
              isMobileActivelyLive(report.profile.mobileState) ||
              report.profile.mobileState?.status === 'screen_off' ||
              Boolean(report.profile.mobileState?.mobileBackgroundMedia?.length) ||
              (report.profile.backgroundMedia && report.profile.backgroundMedia.length > 0) ? (
                <LiveWatchingCard
                  status={report.profile.liveStatus}
                  watching={
                    report.profile.liveStatus === 'watching' ||
                    report.profile.liveStatus === 'active' ||
                    report.profile.liveStatus === 'paused'
                      ? report.profile.currentlyWatching
                      : null
                  }
                  visibleSessions={
                    report.profile.liveStatus === 'watching' ||
                    report.profile.liveStatus === 'active' ||
                    report.profile.liveStatus === 'paused'
                      ? report.profile.visibleSessions
                      : []
                  }
                  backgroundMedia={report.profile.backgroundMedia}
                  mobileState={report.profile.mobileState}
                  serverNow={report.serverNow}
                />
              ) : null}

              {/* Daily Goal Progress Bar */}
              <div
                className="space-y-2 border-t pt-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    <Target className="h-3.5 w-3.5 text-rose-500" />
                    Today&apos;s Study Goal
                  </span>
                  <span className="font-mono-stats font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {formatWatchDuration(report.kpis.todaySeconds, report.kpis.todayMinutes)} / {formatStudyMinutes(report.kpis.dailyGoalMinutes)}
                    <span className={`ml-2 ${dailyGoalPct >= 100 ? 'text-emerald-500' : 'text-rose-500'}`}>
                      ({dailyGoalPct}%)
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      dailyGoalPct >= 100 ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                    style={{ width: `${dailyGoalPct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* Tabs + Time Filter Row */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="inline-flex w-fit flex-wrap items-center gap-1 rounded-xl border p-1"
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
                  onClick={() => setActiveTab('study')}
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
                  onClick={() => setActiveTab('laptop')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'laptop'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  style={activeTab === 'laptop' ? undefined : { color: 'var(--text-secondary)' }}
                >
                  <Laptop className="h-3.5 w-3.5" />
                  Laptop
                  {(report.profile.liveStatus === 'watching' ||
                    report.profile.liveStatus === 'active' ||
                    report.profile.liveStatus === 'paused') &&
                    (report.profile.currentlyWatching?.source === 'youtube_com' ||
                      report.profile.currentlyWatching?.source === 'browser' ||
                      report.profile.currentlyWatching?.source === 'desktop') && (
                      <span
                        className="live-dot-blink h-1.5 w-1.5 rounded-full bg-red-500"
                        aria-label="Live on laptop"
                      />
                    )}
                </button>

                {(Boolean(report.profile.mobileLastConnectedAt) ||
                  (report.mobileActivity?.logs.length ?? 0) > 0 ||
                  report.access.isOwner) && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'mobile'}
                    onClick={() => setActiveTab('mobile')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === 'mobile'
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                    style={activeTab === 'mobile' ? undefined : { color: 'var(--text-secondary)' }}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Mobile
                    {isMobileActivelyLive(report.profile.mobileState) && (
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
                    onClick={() => setActiveTab('coding')}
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
                      onClick={() => setRange(opt.id)}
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
                    <label className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
                      <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                      <input
                        type="date"
                        value={selectedDate}
                        max={report.window.todayKey}
                        onChange={(e) => {
                          if (e.target.value) setSelectedDate(e.target.value);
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
                        ? `Hub ${formatWatchDuration(report.kpis.studyBreakdown.hubSeconds)} + Laptop ${formatWatchDuration(report.kpis.studyBreakdown.laptopStudySeconds)}${
                            (report.kpis.studyBreakdown.mobileStudySeconds ?? 0) > 0
                              ? ` + Mobile ${formatWatchDuration(report.kpis.studyBreakdown.mobileStudySeconds)}`
                              : ''
                          }`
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
                      {report.kpis.currentStreak}
                      <span className="ml-1 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                        days
                      </span>
                    </p>
                    <p className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <Award className="h-3.5 w-3.5 text-violet-400" />
                      Best: {report.kpis.longestStreak} days
                    </p>
                  </div>
                </section>

                {/* Charts Row: Daily Trend + Subject Breakdown */}
                <section className="grid gap-5 lg:grid-cols-2">
                  <div className="surface-card rounded-2xl p-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-rose-500" />
                      <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                        Daily Study Trend
                      </h2>
                    </div>
                    {trendSeries.every((d) => d.minutes === 0) ? (
                      <div className="flex h-52 flex-col items-center justify-center text-center px-4">
                        <Clock className="h-6 w-6 mb-2 opacity-40" style={{ color: 'var(--text-muted)' }} />
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          No watch minutes recorded across this window yet.
                        </p>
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

                {/* Time by Source (Master Sum Breakdown: Hub + Laptop Study = Total Study Time) */}
                {report.kpis.sourceBreakdown && (() => {
                  const sb = report.kpis.sourceBreakdown;
                  const desktopIdeDevSecs = (sb.desktopIdeSeconds ?? 0) + (sb.desktopDevSeconds ?? 0);
                  const desktopDocsSecs = sb.desktopDocsSeconds ?? 0;
                  const mobileStudySecs = sb.mobileStudySeconds ?? 0;
                  const laptopStudySecs =
                    sb.iitmSeconds +
                    sb.leetcodeSeconds +
                    sb.codingOtherSeconds +
                    sb.githubSeconds +
                    desktopIdeDevSecs +
                    desktopDocsSecs +
                    sb.chatgptSeconds +
                    sb.geminiSeconds +
                    sb.otherAiSeconds +
                    sb.docsResearchSeconds +
                    sb.ytStudySeconds;
                  const sources = [
                    { key: 'hub', label: 'My Learning Hub', secs: sb.hubSeconds, color: 'bg-rose-500', text: 'text-rose-500' },
                    { key: 'iitm', label: 'IITM BS Portal', secs: sb.iitmSeconds, color: 'bg-indigo-500', text: 'text-indigo-400' },
                    { key: 'leetcode', label: 'LeetCode & Coding', secs: sb.leetcodeSeconds + sb.codingOtherSeconds, color: 'bg-emerald-500', text: 'text-emerald-500' },
                    { key: 'github', label: 'GitHub', secs: sb.githubSeconds, color: 'bg-violet-500', text: 'text-violet-400' },
                    { key: 'desktop_ide', label: 'IDE & Dev', secs: desktopIdeDevSecs, color: 'bg-blue-500', text: 'text-blue-400' },
                    { key: 'desktop_docs', label: 'Docs & PDFs', secs: desktopDocsSecs, color: 'bg-fuchsia-500', text: 'text-fuchsia-400' },
                    { key: 'chatgpt', label: 'ChatGPT', secs: sb.chatgptSeconds, color: 'bg-teal-500', text: 'text-teal-400' },
                    { key: 'gemini', label: 'Gemini', secs: sb.geminiSeconds, color: 'bg-sky-500', text: 'text-sky-400' },
                    { key: 'other_ai', label: 'Other AI & Docs', secs: sb.otherAiSeconds + sb.docsResearchSeconds, color: 'bg-cyan-500', text: 'text-cyan-400' },
                    { key: 'yt_study', label: 'YouTube Study', secs: sb.ytStudySeconds, color: 'bg-green-500', text: 'text-green-500' },
                    ...(mobileStudySecs > 0
                      ? [{ key: 'mobile_study', label: 'Mobile Study', secs: mobileStudySecs, color: 'bg-sky-500', text: 'text-sky-400' }]
                      : []),
                  ];
                  const activeSources = sources.filter((s) => s.secs > 0);
                  const totalStudy = Math.max(1, sb.totalStudySeconds);
                  return (
                    <section className="surface-card rounded-2xl p-5 space-y-3.5">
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
                          <span className="text-rose-500">Total ({formatWatchDuration(sb.totalStudySeconds)})</span>
                          <span style={{ color: 'var(--text-muted)' }}>=</span>
                          <span>Hub ({formatWatchDuration(sb.hubSeconds)})</span>
                          <span style={{ color: 'var(--text-muted)' }}>+</span>
                          <span className="text-emerald-500">Laptop ({formatWatchDuration(laptopStudySecs)})</span>
                          {mobileStudySecs > 0 && (
                            <>
                              <span style={{ color: 'var(--text-muted)' }}>+</span>
                              <span className="text-sky-400">Mobile ({formatWatchDuration(mobileStudySecs)})</span>
                            </>
                          )}
                        </div>
                      </div>

                      {activeSources.length > 0 && (
                        <div className="flex h-3 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                          {activeSources.map((s) => (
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
                        {sources.map((s) => (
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
                            <span className={`font-mono-stats shrink-0 font-semibold ${s.secs > 0 ? s.text : ''}`} style={s.secs > 0 ? undefined : { color: 'var(--text-muted)' }}>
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

                {/* Study Consistency Heatmap */}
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

                {/* Detailed Lecture Activity Log */}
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
              </div>
            )}

            {/* LAPTOP TAB (BROWSER + DESKTOP APPS) */}
            {activeTab === 'laptop' && (
              <BrowserActivityTab
                data={report.browserActivity}
                shareLectureTitles={report.profile.shareLectureTitles}
                isOwner={report.access.isOwner}
              />
            )}

            {/* MOBILE TAB (ANDROID COMPANION APK) */}
            {activeTab === 'mobile' && (
              <MobileActivityTab
                data={report.mobileActivity}
                mobileState={report.profile.mobileState}
                shareLectureTitles={report.profile.shareLectureTitles}
                isOwner={report.access.isOwner}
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
                onSync={() => void handleSyncCoding()}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
