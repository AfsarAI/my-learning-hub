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
import { toast } from 'sonner';
import {
  attemptSilentTokenRefresh,
  fetchGoogleUserProfile,
  fromRememberedAccount,
  getGoogleClientId,
  loginWithAccountPicker,
  loginWithHint,
  MissingDriveScopeError,
  requestGoogleToken,
  revokeGoogleAccess,
  toRememberedAccount,
  type GoogleTokenGrant,
  type RememberedAccount,
} from '../services/googleAuthService';
import {
  clearActiveUserProfile,
  clearCachedMonitorEligibility,
  clearGuestWorkspace,
  clearLastAccount,
  clearPersistedTokenGrant,
  isGuestSessionActive,
  loadActiveUserProfile,
  loadLastAccount,
  loadPersistedTokenGrant,
  saveActiveUserProfile,
  saveLastAccount,
  savePersistedTokenGrant,
  setGuestSessionActive,
} from '../services/indexedDbService';
import {
  getCachedRuntimeConfig,
  getRuntimeConfig,
  subscribeRuntimeConfig,
} from '../services/runtimeConfigService';
import type { AuthMode, GoogleUserProfile } from '../types';

interface AuthContextValue {
  authMode: AuthMode;
  user: GoogleUserProfile | null;
  lastAccount: RememberedAccount | null;
  isGoogleConfigured: boolean;
  isConfigLoading: boolean;
  isAuthenticating: boolean;
  isSessionInitializing: boolean;
  hasLiveToken: boolean;
  tokenVersion: number;
  authError: string | null;
  needsConsentRetry: boolean;
  clearAuthError: () => void;
  clearTokenGrant: () => void;
  getValidToken: () => Promise<string | null>;
  signInWithGoogle: () => Promise<boolean>;
  signInWithHint: (email: string) => Promise<boolean>;
  signInWithAccountPicker: () => Promise<boolean>;
  retrySignInWithConsent: () => Promise<boolean>;
  reconnectDrive: () => Promise<string | null>;
  forgetLastAccount: () => void;
  revokeDriveAccess: () => Promise<boolean>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const TOKEN_SAFETY_MARGIN_MS = 2 * 60 * 1000;
const SILENT_REFRESH_ATTEMPT_KEY = 'mlh_silent_refresh_attempted';

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialGuest = isGuestSessionActive();
  const initialActive = !initialGuest ? loadActiveUserProfile() : null;
  const initialGrant = initialActive ? loadPersistedTokenGrant(initialActive.sub) : null;

  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    initialGuest ? 'guest' : initialActive ? 'authenticated' : 'unauthenticated'
  );
  const [user, setUser] = useState<GoogleUserProfile | null>(() =>
    initialActive ? fromRememberedAccount(initialActive) : null
  );
  const [lastAccount, setLastAccount] = useState<RememberedAccount | null>(() =>
    loadLastAccount()
  );
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsConsentRetry, setNeedsConsentRetry] = useState(false);

  // Short-lived drive.appdata OAuth token synced with persisted session window (0ms restore!)
  const accessTokenRef = useRef<string | null>(initialGrant?.accessToken ?? null);
  const tokenExpiresAtRef = useRef<number>(initialGrant?.expiresAt ?? 0);
  const consentHintRef = useRef<string | undefined>(undefined);
  const silentRefreshAttemptedRef = useRef<string | null>(null);

  const [hasLiveToken, setHasLiveToken] = useState<boolean>(() =>
    Boolean(initialGrant?.accessToken)
  );
  const [tokenVersion, setTokenVersion] = useState<number>(() =>
    initialGrant?.accessToken ? 1 : 0
  );
  const [isSessionInitializing, setIsSessionInitializing] = useState<boolean>(() =>
    Boolean(initialActive && !initialGrant?.accessToken)
  );

  const [isGoogleConfigured, setIsGoogleConfigured] = useState<boolean>(() =>
    Boolean(getGoogleClientId())
  );
  const [isConfigLoading, setIsConfigLoading] = useState<boolean>(() => {
    const cached = getCachedRuntimeConfig();
    return !cached.loadedFromServer && !cached.googleClientId;
  });

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeRuntimeConfig((cfg) => {
      if (cancelled) return;
      setIsGoogleConfigured(Boolean(cfg.googleClientId));
      setIsConfigLoading(false);
    });

    void getRuntimeConfig().then((cfg) => {
      if (cancelled) return;
      setIsGoogleConfigured(Boolean(cfg.googleClientId));
      setIsConfigLoading(false);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setNeedsConsentRetry(false);
  }, []);

  const clearTokenGrant = useCallback(() => {
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    clearPersistedTokenGrant();
    setHasLiveToken(false);
  }, []);

  /**
   * Returns a valid OAuth access token if still inside Google's ~1-hour window
   * minus a 2-minute safety margin (restored synchronously at 0ms across refresh/reopen).
   */
  const getValidToken = useCallback(async (): Promise<string | null> => {
    const token = accessTokenRef.current;
    if (token && Date.now() < tokenExpiresAtRef.current - TOKEN_SAFETY_MARGIN_MS) {
      return token;
    }
    if (accessTokenRef.current) {
      accessTokenRef.current = null;
      tokenExpiresAtRef.current = 0;
      clearPersistedTokenGrant();
      setHasLiveToken(false);
    }
    return null;
  }, []);

  // Attempt one non-intrusive silent token refresh on boot when persisted token is expired
  useEffect(() => {
    if (authMode !== 'authenticated' || !user?.sub || !user?.email) {
      setIsSessionInitializing(false);
      return;
    }

    const activeToken = accessTokenRef.current;
    if (activeToken && Date.now() < tokenExpiresAtRef.current - TOKEN_SAFETY_MARGIN_MS) {
      setHasLiveToken(true);
      setIsSessionInitializing(false);
      return;
    }

    if (silentRefreshAttemptedRef.current === user.sub) {
      setIsSessionInitializing(false);
      return;
    }

    // Avoid repeated popup attempts inside the same tab session (e.g. Brave Shields)
    try {
      const priorKey = window.sessionStorage.getItem(SILENT_REFRESH_ATTEMPT_KEY);
      if (priorKey === user.sub) {
        silentRefreshAttemptedRef.current = user.sub;
        setIsSessionInitializing(false);
        return;
      }
      window.sessionStorage.setItem(SILENT_REFRESH_ATTEMPT_KEY, user.sub);
    } catch {
      // Ignore sessionStorage errors
    }

    if (!isGoogleConfigured) {
      if (isConfigLoading) return;
      silentRefreshAttemptedRef.current = user.sub;
      setIsSessionInitializing(false);
      return;
    }

    silentRefreshAttemptedRef.current = user.sub;
    let cancelled = false;
    setIsSessionInitializing(true);

    void attemptSilentTokenRefresh(user.email, 2500).then((grant) => {
      if (cancelled) return;
      if (grant) {
        accessTokenRef.current = grant.accessToken;
        tokenExpiresAtRef.current = grant.expiresAt;
        savePersistedTokenGrant({
          sub: user.sub,
          accessToken: grant.accessToken,
          expiresAt: grant.expiresAt,
        });
        setHasLiveToken(true);
        setTokenVersion((v) => v + 1);
      } else {
        setHasLiveToken(false);
      }
      setIsSessionInitializing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [authMode, user?.sub, user?.email, isGoogleConfigured, isConfigLoading]);

  const applyGrantAndProfile = useCallback(async (grant: GoogleTokenGrant): Promise<void> => {
    const profile = await fetchGoogleUserProfile(grant.accessToken);
    accessTokenRef.current = grant.accessToken;
    tokenExpiresAtRef.current = grant.expiresAt;

    const remembered = toRememberedAccount(profile);
    saveLastAccount(remembered);
    saveActiveUserProfile(remembered);
    savePersistedTokenGrant({
      sub: profile.sub,
      accessToken: grant.accessToken,
      expiresAt: grant.expiresAt,
    });
    try {
      window.sessionStorage.removeItem(SILENT_REFRESH_ATTEMPT_KEY);
    } catch {
      // Ignore sessionStorage errors
    }
    silentRefreshAttemptedRef.current = profile.sub;
    setLastAccount(remembered);
    setUser(profile);
    setHasLiveToken(true);
    setIsSessionInitializing(false);
    setTokenVersion((v) => v + 1);
    setNeedsConsentRetry(false);
    consentHintRef.current = undefined;
    setGuestSessionActive(false);
    setAuthMode('authenticated');
  }, []);

  const handleAuthError = useCallback((err: unknown, hintEmail?: string) => {
    const message =
      err instanceof Error ? err.message : 'Unable to sign in with Google.';
    if (err instanceof MissingDriveScopeError) {
      consentHintRef.current = hintEmail;
      setNeedsConsentRetry(true);
    } else {
      setNeedsConsentRetry(false);
    }
    setAuthError(message);
    toast.error(message);
  }, []);

  const signInWithHint = useCallback(
    async (email: string): Promise<boolean> => {
      setIsAuthenticating(true);
      setAuthError(null);
      setNeedsConsentRetry(false);
      try {
        const grant = await loginWithHint(email, '');
        await applyGrantAndProfile(grant);
        return true;
      } catch (err) {
        handleAuthError(err, email);
        return false;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [applyGrantAndProfile, handleAuthError]
  );

  const signInWithAccountPicker = useCallback(async (): Promise<boolean> => {
    setIsAuthenticating(true);
    setAuthError(null);
    setNeedsConsentRetry(false);
    try {
      const grant = await loginWithAccountPicker();
      await applyGrantAndProfile(grant);
      return true;
    } catch (err) {
      handleAuthError(err);
      return false;
    } finally {
      setIsAuthenticating(false);
    }
  }, [applyGrantAndProfile, handleAuthError]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    return signInWithAccountPicker();
  }, [signInWithAccountPicker]);

  const retrySignInWithConsent = useCallback(async (): Promise<boolean> => {
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      const hint = consentHintRef.current || lastAccount?.email || user?.email;
      const grant = await requestGoogleToken({
        prompt: 'consent',
        ...(hint ? { hint } : {}),
      });
      await applyGrantAndProfile(grant);
      toast.success('Google Drive access enabled');
      return true;
    } catch (err) {
      handleAuthError(err, consentHintRef.current || lastAccount?.email);
      return false;
    } finally {
      setIsAuthenticating(false);
    }
  }, [applyGrantAndProfile, handleAuthError, lastAccount?.email, user?.email]);

  const reconnectDrive = useCallback(async (): Promise<string | null> => {
    setIsAuthenticating(true);
    setAuthError(null);
    setNeedsConsentRetry(false);
    const hintEmail = user?.email || lastAccount?.email;

    try {
      const grant = hintEmail
        ? await loginWithHint(hintEmail, '')
        : await loginWithAccountPicker();
      accessTokenRef.current = grant.accessToken;
      tokenExpiresAtRef.current = grant.expiresAt;
      const grantSub = user?.sub || lastAccount?.sub;
      if (grantSub) {
        savePersistedTokenGrant({
          sub: grantSub,
          accessToken: grant.accessToken,
          expiresAt: grant.expiresAt,
        });
      }
      setHasLiveToken(true);
      setIsSessionInitializing(false);
      setTokenVersion((v) => v + 1);
      return grant.accessToken;
    } catch (err) {
      if (err instanceof MissingDriveScopeError) {
        consentHintRef.current = hintEmail;
        setNeedsConsentRetry(true);
        toast.error(err.message);
        setAuthError(err.message);
        return null;
      }
      const message =
        err instanceof Error ? err.message : 'Could not reconnect Google Drive.';
      setAuthError(message);
      toast.error(message);
      return null;
    } finally {
      setIsAuthenticating(false);
    }
  }, [lastAccount?.email, lastAccount?.sub, user?.email, user?.sub]);

  const forgetLastAccount = useCallback(() => {
    clearPersistedTokenGrant();
    clearCachedMonitorEligibility(lastAccount?.sub ?? user?.sub);
    clearLastAccount();
    setLastAccount(null);
    setAuthError(null);
    setNeedsConsentRetry(false);
  }, [lastAccount?.sub, user?.sub]);

  const enterGuestMode = useCallback(() => {
    setAuthError(null);
    setNeedsConsentRetry(false);
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    silentRefreshAttemptedRef.current = null;
    clearPersistedTokenGrant();
    clearActiveUserProfile();
    clearCachedMonitorEligibility(user?.sub);
    setHasLiveToken(false);
    setIsSessionInitializing(false);
    setUser(null);
    setGuestSessionActive(true);
    setAuthMode('guest');
  }, [user?.sub]);

  const exitGuestMode = useCallback(() => {
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    silentRefreshAttemptedRef.current = null;
    clearPersistedTokenGrant();
    clearGuestWorkspace();
    clearActiveUserProfile();
    setHasLiveToken(false);
    setIsSessionInitializing(false);
    setUser(null);
    setAuthError(null);
    setNeedsConsentRetry(false);
    setAuthMode('unauthenticated');
    toast.success('Exited Guest Mode');
  }, []);

  /**
   * Normal Sign Out: NEVER revokes OAuth permission on Google's servers.
   * Only clears the short-lived OAuth access token, active session flag, and Monitor cache,
   * while keeping non-sensitive `lastAccount` profile metadata so returning sign-in skips Drive consent.
   */
  const signOut = useCallback(() => {
    const prevSub = user?.sub;
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    silentRefreshAttemptedRef.current = null;
    try {
      window.sessionStorage.removeItem(SILENT_REFRESH_ATTEMPT_KEY);
    } catch {
      // Ignore sessionStorage errors
    }
    clearPersistedTokenGrant();
    clearActiveUserProfile();
    clearCachedMonitorEligibility(prevSub);
    clearGuestWorkspace();
    setHasLiveToken(false);
    setIsSessionInitializing(false);
    setUser(null);
    setAuthError(null);
    setNeedsConsentRetry(false);
    setAuthMode('unauthenticated');
    toast.success('Signed out cleanly');
  }, [user?.sub]);

  /**
   * Explicit Settings -> "Revoke Google Drive Access":
   * Revokes OAuth grant on Google's servers, clears remembered account + active profile,
   * and returns to the sign-in landing page.
   */
  const revokeDriveAccess = useCallback(async (): Promise<boolean> => {
    setIsAuthenticating(true);
    const prevSub = user?.sub ?? lastAccount?.sub;
    try {
      let token = accessTokenRef.current;
      if (!token && user?.email) {
        try {
          const fresh = await loginWithHint(user.email, '');
          token = fresh.accessToken;
        } catch {
          token = null;
        }
      }
      if (token) {
        await revokeGoogleAccess(token);
      }
      accessTokenRef.current = null;
      tokenExpiresAtRef.current = 0;
      silentRefreshAttemptedRef.current = null;
      try {
        window.sessionStorage.removeItem(SILENT_REFRESH_ATTEMPT_KEY);
      } catch {
        // Ignore sessionStorage errors
      }
      clearPersistedTokenGrant();
      clearActiveUserProfile();
      clearCachedMonitorEligibility(prevSub);
      clearLastAccount();
      clearGuestWorkspace();
      setHasLiveToken(false);
      setIsSessionInitializing(false);
      setLastAccount(null);
      setUser(null);
      setAuthError(null);
      setNeedsConsentRetry(false);
      setAuthMode('unauthenticated');
      toast.success('Google Drive access revoked from this session');
      return true;
    } finally {
      setIsAuthenticating(false);
    }
  }, [user?.email, user?.sub, lastAccount?.sub]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authMode,
      user,
      lastAccount,
      isGoogleConfigured,
      isConfigLoading,
      isAuthenticating,
      isSessionInitializing,
      hasLiveToken,
      tokenVersion,
      authError,
      needsConsentRetry,
      clearAuthError,
      clearTokenGrant,
      getValidToken,
      signInWithGoogle,
      signInWithHint,
      signInWithAccountPicker,
      retrySignInWithConsent,
      reconnectDrive,
      forgetLastAccount,
      revokeDriveAccess,
      enterGuestMode,
      exitGuestMode,
      signOut,
    }),
    [
      authMode,
      user,
      lastAccount,
      isGoogleConfigured,
      isConfigLoading,
      isAuthenticating,
      isSessionInitializing,
      hasLiveToken,
      tokenVersion,
      authError,
      needsConsentRetry,
      clearAuthError,
      clearTokenGrant,
      getValidToken,
      signInWithGoogle,
      signInWithHint,
      signInWithAccountPicker,
      retrySignInWithConsent,
      reconnectDrive,
      forgetLastAccount,
      revokeDriveAccess,
      enterGuestMode,
      exitGuestMode,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
