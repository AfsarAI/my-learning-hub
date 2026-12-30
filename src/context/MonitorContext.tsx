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
  fetchMonitorMe,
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

interface MonitorContextValue {
  isMonitorBackendReady: boolean;
  isAllowed: boolean;
  githubTokenEnabled: boolean;
  profile: MonitorOwnerProfile | null;
  viewers: MonitorViewer[];
  sharedWithMe: SharedProfileSummary[];
  showMonitorNav: boolean;
  isLoading: boolean;
  hasLoaded: boolean;
  refreshMonitor: () => Promise<void>;
  setLocalProfile: (profile: MonitorOwnerProfile | null) => void;
  setLocalViewers: (viewers: MonitorViewer[]) => void;
}

const MonitorContext = createContext<MonitorContextValue | null>(null);

export function MonitorProvider({ children }: { children: ReactNode }) {
  const { authMode, user, getValidToken } = useAuth();

  const [isMonitorBackendReady, setIsMonitorBackendReady] = useState<boolean>(() =>
    Boolean(getCachedRuntimeConfig().providers.monitor)
  );
  const [isAllowed, setIsAllowed] = useState(false);
  const [githubTokenEnabled, setGithubTokenEnabled] = useState(false);
  const [profile, setProfile] = useState<MonitorOwnerProfile | null>(null);
  const [viewers, setViewers] = useState<MonitorViewer[]>([]);
  const [sharedWithMe, setSharedWithMe] = useState<SharedProfileSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  const fetchedForSubRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const unsub = subscribeRuntimeConfig((cfg) => {
      if (cancelled) return;
      setIsMonitorBackendReady(Boolean(cfg.providers.monitor));
    });
    void getRuntimeConfig().then((cfg) => {
      if (cancelled) return;
      setIsMonitorBackendReady(Boolean(cfg.providers.monitor));
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const refreshMonitor = useCallback(async () => {
    if (authMode !== 'authenticated' || !isMonitorBackendReady) {
      return;
    }
    const token = await getValidToken();
    if (!token) {
      setHasLoaded(true);
      return;
    }

    setIsLoading(true);
    try {
      const me = await fetchMonitorMe(token);
      setIsAllowed(Boolean(me.isAllowed));
      setGithubTokenEnabled(Boolean(me.githubTokenEnabled));
      setProfile(me.profile);
      setViewers(me.viewers ?? []);
      setSharedWithMe(me.sharedWithMe ?? []);
    } catch {
      // Silently fail closed — never break core workspace UX
      setIsAllowed(false);
      setProfile(null);
      setViewers([]);
      setSharedWithMe([]);
    } finally {
      setIsLoading(false);
      setHasLoaded(true);
    }
  }, [authMode, isMonitorBackendReady, getValidToken]);

  const userSub = user?.sub ?? null;

  useEffect(() => {
    if (authMode !== 'authenticated' || !userSub) {
      fetchedForSubRef.current = null;
      setIsAllowed(false);
      setProfile(null);
      setViewers([]);
      setSharedWithMe([]);
      setHasLoaded(false);
      return;
    }

    if (!isMonitorBackendReady) return;
    if (fetchedForSubRef.current === userSub) return;
    fetchedForSubRef.current = userSub;

    void refreshMonitor();
  }, [authMode, userSub, isMonitorBackendReady, refreshMonitor]);

  const showMonitorNav = isAllowed || sharedWithMe.length > 0;

  const value = useMemo<MonitorContextValue>(
    () => ({
      isMonitorBackendReady,
      isAllowed,
      githubTokenEnabled,
      profile,
      viewers,
      sharedWithMe,
      showMonitorNav,
      isLoading,
      hasLoaded,
      refreshMonitor,
      setLocalProfile: setProfile,
      setLocalViewers: setViewers,
    }),
    [
      isMonitorBackendReady,
      isAllowed,
      githubTokenEnabled,
      profile,
      viewers,
      sharedWithMe,
      showMonitorNav,
      isLoading,
      hasLoaded,
      refreshMonitor,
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
