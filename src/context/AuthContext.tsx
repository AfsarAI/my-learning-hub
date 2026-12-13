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

  // Short-lived drive.appdata OAuth token synced with persisted 1-hour session window
  const accessTokenRef = useRef<string | null>(initialGrant?.accessToken ?? null);
  const tokenExpiresAtRef = useRef<number>(initialGrant?.expiresAt ?? 0);
  const consentHintRef = useRef<string | undefined>(undefined);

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
  }, []);

  /**
   * Returns a valid OAuth access token if still inside Google's ~1-hour window
   * (restored cleanly across browser close/reopen without opening popups).
   */
  const getValidToken = useCallback(async (): Promise<string | null> => {
    const token = accessTokenRef.current;
    if (token && Date.now() < tokenExpiresAtRef.current - 60_000) {
      return token;
    }
    if (accessTokenRef.current) {
      accessTokenRef.current = null;
      tokenExpiresAtRef.current = 0;
      clearPersistedTokenGrant();
    }
    return null;
  }, []);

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
    setLastAccount(remembered);
    setUser(profile);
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
    clearLastAccount();
    setLastAccount(null);
    setAuthError(null);
    setNeedsConsentRetry(false);
  }, []);

  const enterGuestMode = useCallback(() => {
    setAuthError(null);
    setNeedsConsentRetry(false);
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    clearPersistedTokenGrant();
    clearActiveUserProfile();
    setUser(null);
    setGuestSessionActive(true);
    setAuthMode('guest');
  }, []);

  const exitGuestMode = useCallback(() => {
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    clearPersistedTokenGrant();
    clearGuestWorkspace();
    clearActiveUserProfile();
    setUser(null);
    setAuthError(null);
    setNeedsConsentRetry(false);
    setAuthMode('unauthenticated');
    toast.success('Exited Guest Mode');
  }, []);

  /**
   * Normal Sign Out: NEVER revokes OAuth permission on Google's servers.
   * Only clears the short-lived OAuth access token and active session flag, while keeping
   * non-sensitive `lastAccount` profile metadata so returning sign-in skips Drive consent.
   */
  const signOut = useCallback(() => {
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    clearPersistedTokenGrant();
    clearActiveUserProfile();
    clearGuestWorkspace();
    setUser(null);
    setAuthError(null);
    setNeedsConsentRetry(false);
    setAuthMode('unauthenticated');
    toast.success('Signed out cleanly');
  }, []);

  /**
   * Explicit Settings -> "Revoke Google Drive Access":
   * Revokes OAuth grant on Google's servers, clears remembered account + active profile,
   * and returns to the sign-in landing page.
   */
  const revokeDriveAccess = useCallback(async (): Promise<boolean> => {
    setIsAuthenticating(true);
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
      clearPersistedTokenGrant();
      clearActiveUserProfile();
      clearLastAccount();
      clearGuestWorkspace();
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
  }, [user?.email]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authMode,
      user,
      lastAccount,
      isGoogleConfigured,
      isConfigLoading,
      isAuthenticating,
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
