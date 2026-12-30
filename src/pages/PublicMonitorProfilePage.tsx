import {
  Code2,
  ExternalLink,
  Eye,
  EyeOff,
  GitBranch,
  Loader2,
  Lock,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sun,
  Target,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { isMobileActivelyLive, LiveWatchingCard } from '../components/monitor/LiveWatchingCard';
import {
  MonitorReportBody,
  type MonitorReportTab,
} from '../components/monitor/MonitorReportBody';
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
import { formatStudyMinutes, getLocalDateKey } from '../utils/format';
import { buildCombinedPresence, formatWatchDuration } from '../utils/monitorTimeline';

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
  const [activeTab, setActiveTab] = useState<MonitorReportTab>('study');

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
                      const presence = buildCombinedPresence({
                        liveStatus: report.profile.liveStatus,
                        visibleSessions: report.profile.visibleSessions,
                        currentlyWatching: report.profile.currentlyWatching,
                        mobileState: report.profile.mobileState,
                        lastActiveAt: report.profile.lastActiveAt,
                        lastSeenAt: report.profile.lastSeenAt,
                      });
                      const anyAwayOnly = presence.tone === 'away';
                      const anyOnline = presence.tone === 'online';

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
                            {presence.text}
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

            <MonitorReportBody
              mode={report.access.isOwner ? 'owner' : 'public'}
              report={report}
              range={range}
              onRangeChange={setRange}
              selectedDate={selectedDate}
              onSelectedDateChange={setSelectedDate}
              activeTab={activeTab}
              onActiveTabChange={setActiveTab}
              isSyncingCoding={isSyncingCoding}
              syncWarnings={syncWarnings}
              onSyncCoding={() => void handleSyncCoding()}
            />
          </div>
        )}
      </main>
    </div>
  );
}
