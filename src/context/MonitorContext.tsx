import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  clearCachedMonitorEligibility,
  loadCachedMonitorEligibility,
  saveCachedMonitorEligibility,
} from '../services/indexedDbService';
import {
  fetchMonitorMe,
  MonitorApiError,
  type MonitorOwnerProfile,
  type MonitorViewer,
  type SharedProfileSummary,
} from '../services/monitorService';
import {
  getCachedRuntimeConfig,
  getRuntimeConfig,
  subscribeRuntimeConfig,
} from '../services/runtimeConfigService';
import { useAuth } from './AuthContext';

export type MonitorStatus = 'idle' | 'loading' | 'ready' | 'error';

interface MonitorContextValue {
  isMonitorBackendReady: boolean;
  status: MonitorStatus;
  isAllowed: boolean;
  githubTokenEnabled: boolean;
  profile: MonitorOwnerProfile | null;
  cachedHandle: string | null;
  viewers: MonitorViewer[];
  sharedWithMe: SharedProfileSummary[];
  showMonitorNav: boolean;
  hasCachedEligibility: boolean;
  isLoading: boolean;
  hasLoaded: boolean;
  hasServerChecked: boolean;
  isMonitorCheckPending: boolean;
  refreshMonitor: () => Promise<void>;
  setLocalProfile: (profile: MonitorOwnerProfile | null) => void;
  setLocalViewers: (viewers: MonitorViewer[]) => void;
}

const MonitorContext = createContext<MonitorContextValue | null>(null);

export function MonitorProvider({ children }: { children: ReactNode }) {
  const {
    authMode,
    user,
    hasLiveToken,
    tokenVersion,
    isSessionInitializing,
    getValidToken,
    clearTokenGrant,
  } = useAuth();

  const userSub = user?.sub ?? null;
  const userEmail = user?.email ?? '';

  const initialCache =
    authMode === 'authenticated' && userSub
      ? loadCachedMonitorEligibility(userSub)
      : null;

  const [isMonitorBackendReady, setIsMonitorBackendReady] = useState<boolean>(() => {
    const cached = getCachedRuntimeConfig();
    return Boolean(cached.providers.monitor);
  });
  const [status, setStatus] = useState<MonitorStatus>('idle');
  const [isAllowed, setIsAllowed] = useState<boolean>(() => Boolean(initialCache?.isAllowed));
  const [cachedHasSharedWithMe, setCachedHasSharedWithMe] = useState<boolean>(() =>
    Boolean(initialCache?.hasSharedWithMe)
  );
  const [hasCachedEligibility, setHasCachedEligibility] = useState<boolean>(() =>
    Boolean(initialCache)
  );
  const [cachedHandle, setCachedHandle] = useState<string | null>(() =>
    initialCache?.isAllowed ? (initialCache.handle ?? null) : null
  );
  const [githubTokenEnabled, setGithubTokenEnabled] = useState(false);
  const [profile, setProfile] = useState<MonitorOwnerProfile | null>(null);
  const [viewers, setViewers] = useState<MonitorViewer[]>([]);
  const [sharedWithMe, setSharedWithMe] = useState<SharedProfileSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [hasServerChecked, setHasServerChecked] = useState(false);

  const hydratedCacheSubRef = useRef<string | null>(initialCache?.userSub ?? null);
  const fetchedKeyRef = useRef<string | null>(null);
  const runtimeConfigLoadedRef = useRef<boolean>(getCachedRuntimeConfig().loadedFromServer);
  const monitorEnabledRef = useRef<boolean>(Boolean(getCachedRuntimeConfig().providers.monitor));

  useEffect(() => {
    let cancelled = false;
    const unsub = subscribeRuntimeConfig((cfg) => {
      if (cancelled) return;
      runtimeConfigLoadedRef.current = cfg.loadedFromServer;
      monitorEnabledRef.current = Boolean(cfg.providers.monitor);
      setIsMonitorBackendReady(Boolean(cfg.providers.monitor));
    });
    void getRuntimeConfig().then((cfg) => {
      if (cancelled) return;
      runtimeConfigLoadedRef.current = cfg.loadedFromServer;
      monitorEnabledRef.current = Boolean(cfg.providers.monitor);
      setIsMonitorBackendReady(Boolean(cfg.providers.monitor));
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Synchronously apply per-user eligibility cache whenever userSub changes (0ms Sidebar!)
  useEffect(() => {
    if (authMode !== 'authenticated' || !userSub) {
      hydratedCacheSubRef.current = null;
      fetchedKeyRef.current = null;
      setStatus('idle');
      setIsAllowed(false);
      setCachedHasSharedWithMe(false);
      setHasCachedEligibility(false);
      setCachedHandle(null);
      setProfile(null);
      setViewers([]);
      setSharedWithMe([]);
      setIsLoading(false);
      setHasLoaded(false);
      setHasServerChecked(false);
      return;
    }

    if (hydratedCacheSubRef.current !== userSub) {
      hydratedCacheSubRef.current = userSub;
      fetchedKeyRef.current = null;
      const cached = loadCachedMonitorEligibility(userSub);
      setHasCachedEligibility(Boolean(cached));
      setCachedHandle(cached?.isAllowed ? (cached.handle ?? null) : null);
      setIsAllowed(Boolean(cached?.isAllowed));
      setCachedHasSharedWithMe(Boolean(cached?.hasSharedWithMe));
      setProfile(null);
      setViewers([]);
      setSharedWithMe([]);
      setHasServerChecked(false);
      setHasLoaded(false);
      setStatus('idle');
    }
  }, [authMode, userSub]);

  const refreshMonitor = useCallback(async () => {
    if (authMode !== 'authenticated' || !userSub) return;

    // Skip network call only if server definitively reported Monitor disabled
    if (runtimeConfigLoadedRef.current && !monitorEnabledRef.current) {
      setStatus('ready');
      setHasLoaded(true);
      setHasServerChecked(true);
      return;
    }

    const token = await getValidToken();
    if (!token) {
      // Wait for silent token refresh before marking server check done
      if (!isSessionInitializing) {
        setHasLoaded(true);
      }
      return;
    }

    setStatus('loading');
    setIsLoading(true);
    try {
      const me = await fetchMonitorMe(token);
      const nextAllowed = Boolean(me.isAllowed);
      const nextShared = me.sharedWithMe ?? [];
      const nextHasShared = nextShared.length > 0;

      setIsAllowed(nextAllowed);
      setCachedHasSharedWithMe(nextHasShared);
      setGithubTokenEnabled(Boolean(me.githubTokenEnabled));
      setProfile(nextAllowed ? me.profile : null);
      setCachedHandle(nextAllowed ? (me.profile?.handle ?? null) : null);
      setViewers(nextAllowed ? (me.viewers ?? []) : []);
      setSharedWithMe(nextShared);
      setIsMonitorBackendReady(true);
      setHasCachedEligibility(true);
      setStatus('ready');
      setHasServerChecked(true);

      saveCachedMonitorEligibility({
        userSub,
        email: userEmail,
        isAllowed: nextAllowed,
        hasSharedWithMe: nextHasShared,
        handle: nextAllowed ? (me.profile?.handle ?? null) : null,
        monitoringEnabled: Boolean(nextAllowed && me.profile?.monitoringEnabled),
        cachedAt: Date.now(),
      });
    } catch (err) {
      if (err instanceof MonitorApiError) {
        if (err.status === 401) {
          clearTokenGrant();
          setStatus('error');
          setHasServerChecked(false);
          return;
        }
        if (err.status === 403 || err.status === 503) {
          if (err.status === 503) setIsMonitorBackendReady(false);
          clearCachedMonitorEligibility(userSub);
          setHasCachedEligibility(false);
          setCachedHandle(null);
          setIsAllowed(false);
          setCachedHasSharedWithMe(false);
          setProfile(null);
          setViewers([]);
          setSharedWithMe([]);
          setStatus('ready');
          setHasServerChecked(true);
          return;
        }
      }
      // Transient network error: preserve cached eligibility so Sidebar doesn't flicker away
      setStatus('error');
      setHasServerChecked(true);
    } finally {
      setIsLoading(false);
      setHasLoaded(true);
    }
  }, [authMode, userSub, userEmail, getValidToken, isSessionInitializing, clearTokenGrant]);

  // Trigger /api/monitor?action=me immediately on boot AND whenever tokenVersion advances (null -> valid!)
  useEffect(() => {
    if (authMode !== 'authenticated' || !userSub) return;
    if (runtimeConfigLoadedRef.current && !monitorEnabledRef.current) {
      setHasServerChecked(true);
      setHasLoaded(true);
      setStatus('ready');
      return;
    }
    if (!hasLiveToken) {
      return;
    }

    const fetchKey = `${userSub}:${tokenVersion}`;
    if (fetchedKeyRef.current === fetchKey) return;
    fetchedKeyRef.current = fetchKey;

    void refreshMonitor();
  }, [authMode, userSub, hasLiveToken, tokenVersion, isMonitorBackendReady, refreshMonitor]);

  const setLocalProfile = useCallback(
    (nextProfile: MonitorOwnerProfile | null) => {
      setProfile(nextProfile);
      setCachedHandle(nextProfile?.handle ?? null);
      if (authMode === 'authenticated' && userSub) {
        setHasCachedEligibility(true);
        saveCachedMonitorEligibility({
          userSub,
          email: userEmail,
          isAllowed,
          hasSharedWithMe: sharedWithMe.length > 0 || cachedHasSharedWithMe,
          handle: nextProfile?.handle ?? null,
          monitoringEnabled: Boolean(nextProfile?.monitoringEnabled),
          cachedAt: Date.now(),
        });
      }
    },
    [authMode, userSub, userEmail, isAllowed, sharedWithMe.length, cachedHasSharedWithMe]
  );

  const showMonitorNav = isAllowed || sharedWithMe.length > 0 || cachedHasSharedWithMe;
  const isMonitorCheckPending =
    authMode === 'authenticated' &&
    !hasServerChecked &&
    (isSessionInitializing || hasLiveToken || isLoading || status === 'loading');

  const value = useMemo<MonitorContextValue>(
    () => ({
      isMonitorBackendReady,
      status,
      isAllowed,
      githubTokenEnabled,
      profile,
      cachedHandle,
      viewers,
      sharedWithMe,
      showMonitorNav,
      hasCachedEligibility,
      isLoading,
      hasLoaded,
      hasServerChecked,
      isMonitorCheckPending,
      refreshMonitor,
      setLocalProfile,
      setLocalViewers: setViewers,
    }),
    [
      isMonitorBackendReady,
      status,
      isAllowed,
      githubTokenEnabled,
      profile,
      cachedHandle,
      viewers,
      sharedWithMe,
      showMonitorNav,
      hasCachedEligibility,
      isLoading,
      hasLoaded,
      hasServerChecked,
      isMonitorCheckPending,
      refreshMonitor,
      setLocalProfile,
    ]
  );

  return <MonitorContext.Provider value={value}>{children}</MonitorContext.Provider>;
}

export function useMonitor(): MonitorContextValue {
  const ctx = useContext(MonitorContext);
  if (!ctx) {
    throw new Error('useMonitor must be used within a MonitorProvider');
  }
  return ctx;
}
