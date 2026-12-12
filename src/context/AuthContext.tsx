import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import {
  fetchGoogleUserProfile,
  getGoogleClientId,
  requestGoogleToken,
  revokeGoogleToken,
} from '../services/googleAuthService';
import {
  clearGuestWorkspace,
  isGuestSessionActive,
  setGuestSessionActive,
} from '../services/indexedDbService';
import type { AuthMode, GoogleUserProfile } from '../types';

interface AuthContextValue {
  authMode: AuthMode;
  user: GoogleUserProfile | null;
  isGoogleConfigured: boolean;
  isAuthenticating: boolean;
  authError: string | null;
  clearAuthError: () => void;
  getValidToken: () => Promise<string | null>;
  signInWithGoogle: () => Promise<boolean>;
  reconnectDrive: () => Promise<string | null>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    isGuestSessionActive() ? 'guest' : 'unauthenticated'
  );
  const [user, setUser] = useState<GoogleUserProfile | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Strictly in-memory OAuth token storage — NEVER persisted to localStorage or sessionStorage
  const accessTokenRef = useRef<string | null>(null);
  const tokenExpiresAtRef = useRef<number>(0);

  const isGoogleConfigured = Boolean(getGoogleClientId());

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const getValidToken = useCallback(async (): Promise<string | null> => {
    const token = accessTokenRef.current;
    if (token && Date.now() < tokenExpiresAtRef.current - 60_000) {
      return token;
    }
    if (!isGoogleConfigured) return null;

    try {
      const refreshed = await requestGoogleToken('');
      accessTokenRef.current = refreshed.accessToken;
      tokenExpiresAtRef.current = refreshed.expiresAt;
      return refreshed.accessToken;
    } catch {
      accessTokenRef.current = null;
      tokenExpiresAtRef.current = 0;
      return null;
    }
  }, [isGoogleConfigured]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      const grant = await requestGoogleToken('select_account');
      const profile = await fetchGoogleUserProfile(grant.accessToken);
      accessTokenRef.current = grant.accessToken;
      tokenExpiresAtRef.current = grant.expiresAt;
      setUser(profile);
      setAuthMode('authenticated');
      setGuestSessionActive(false);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setAuthError(message);
      toast.error(message);
      return false;
    } finally {
      setIsAuthenticating(false);
    }
  }, []);

  const reconnectDrive = useCallback(async (): Promise<string | null> => {
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      const grant = await requestGoogleToken('');
      accessTokenRef.current = grant.accessToken;
      tokenExpiresAtRef.current = grant.expiresAt;
      return grant.accessToken;
    } catch {
      try {
        const grant = await requestGoogleToken('select_account');
        accessTokenRef.current = grant.accessToken;
        tokenExpiresAtRef.current = grant.expiresAt;
        return grant.accessToken;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not reconnect Google Drive.';
        setAuthError(message);
        return null;
      }
    } finally {
      setIsAuthenticating(false);
    }
  }, []);

  const enterGuestMode = useCallback(() => {
    setAuthError(null);
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    setUser(null);
    setGuestSessionActive(true);
    setAuthMode('guest');
  }, []);

  const exitGuestMode = useCallback(() => {
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    clearGuestWorkspace();
    setUser(null);
    setAuthError(null);
    setAuthMode('unauthenticated');
    toast.success('Exited Guest Mode');
  }, []);

  const signOut = useCallback(() => {
    const token = accessTokenRef.current;
    revokeGoogleToken(token);
    accessTokenRef.current = null;
    tokenExpiresAtRef.current = 0;
    clearGuestWorkspace();
    setUser(null);
    setAuthError(null);
    setAuthMode('unauthenticated');
    toast.success('Signed out cleanly');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      authMode,
      user,
      isGoogleConfigured,
      isAuthenticating,
      authError,
      clearAuthError,
      getValidToken,
      signInWithGoogle,
      reconnectDrive,
      enterGuestMode,
      exitGuestMode,
      signOut,
    }),
    [
      authMode,
      user,
      isGoogleConfigured,
      isAuthenticating,
      authError,
      clearAuthError,
      getValidToken,
      signInWithGoogle,
      reconnectDrive,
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
