import type { GoogleUserProfile } from '../types';
import {
  getGoogleClientId as loadRuntimeGoogleClientId,
  getGoogleClientIdSync,
} from './runtimeConfigService';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

export const GOOGLE_OAUTH_SCOPES = `openid email profile ${DRIVE_APPDATA_SCOPE}`;

export interface RememberedAccount {
  sub: string;
  email: string;
  name: string;
  givenName?: string;
  picture?: string;
}

export class MissingDriveScopeError extends Error {
  readonly code = 'MISSING_DRIVE_SCOPE' as const;

  constructor() {
    super(
      'Please check the Google Drive permission box so your playlists can sync across devices.'
    );
    this.name = 'MissingDriveScopeError';
  }
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    hint?: string;
    scope?: string;
  }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    hint?: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => TokenClient;
  hasGrantedAllScopes?: (
    tokenResponse: TokenResponse,
    firstScope: string,
    ...restScopes: string[]
  ) => boolean;
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

export function getGoogleClientId(): string {
  return getGoogleClientIdSync();
}

export async function resolveGoogleClientId(): Promise<string> {
  return loadRuntimeGoogleClientId();
}

let gisLoadPromise: Promise<void> | null = null;

export function ensureGisLoaded(): Promise<void> {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="accounts.google.com/gsi/client"]'
    );

    const waitForGlobal = () => {
      const started = Date.now();
      const interval = window.setInterval(() => {
        if (window.google?.accounts?.oauth2) {
          window.clearInterval(interval);
          resolve();
        } else if (Date.now() - started > 8000) {
          window.clearInterval(interval);
          gisLoadPromise = null;
          reject(new Error('Google Identity Services did not initialize in time.'));
        }
      }, 60);
    };

    if (existing) {
      if (window.google?.accounts?.oauth2) {
        resolve();
      } else {
        existing.addEventListener('load', () => waitForGlobal(), { once: true });
        existing.addEventListener(
          'error',
          () => {
            gisLoadPromise = null;
            reject(new Error('Failed to load Google Identity Services script.'));
          },
          { once: true }
        );
        waitForGlobal();
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => waitForGlobal();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Unable to load Google sign-in script. Check your network or ad blocker.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export interface GoogleTokenGrant {
  accessToken: string;
  expiresAt: number;
}

export interface RequestTokenOptions {
  prompt?: '' | 'consent' | 'select_account';
  hint?: string;
}

function verifyDriveScopeGranted(oauth2: GoogleAccountsOAuth2, res: TokenResponse): boolean {
  if (typeof oauth2.hasGrantedAllScopes === 'function') {
    return oauth2.hasGrantedAllScopes(res, DRIVE_APPDATA_SCOPE);
  }
  const granted = (res.scope ?? '').split(/\s+/).filter(Boolean);
  return granted.includes(DRIVE_APPDATA_SCOPE);
}

export async function requestGoogleToken(
  options: RequestTokenOptions = {}
): Promise<GoogleTokenGrant> {
  const { prompt = 'select_account', hint } = options;
  const clientId = await resolveGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Google Sign-In is not configured yet (missing GOOGLE_CLIENT_ID). Add it in Vercel Environment Variables.'
    );
  }

  await ensureGisLoaded();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth client unavailable in this browser.');
  }

  return new Promise<GoogleTokenGrant>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_OAUTH_SCOPES,
      ...(hint ? { hint } : {}),
      callback: (res) => {
        if (res.error || !res.access_token) {
          reject(new Error(res.error_description || res.error || 'Google authentication was cancelled.'));
          return;
        }
        if (!verifyDriveScopeGranted(oauth2, res)) {
          reject(new MissingDriveScopeError());
          return;
        }
        const expiresInSec = typeof res.expires_in === 'number' ? res.expires_in : 3600;
        resolve({
          accessToken: res.access_token,
          expiresAt: Date.now() + expiresInSec * 1000,
        });
      },
      error_callback: (err) => {
        reject(
          new Error(
            err?.type === 'popup_closed'
              ? 'Google sign-in popup was closed.'
              : err?.message || 'Google sign-in popup could not be opened.'
          )
        );
      },
    });

    client.requestAccessToken({
      prompt,
      ...(hint ? { hint } : {}),
    });
  });
}

/**
 * Returning / quick sign-in for a remembered Gmail address.
 * Uses `prompt: ''` + `hint: email` so Google skips re-prompting Drive consent
 * when that account has already authorized appDataFolder.
 */
export function loginWithHint(
  email: string,
  prompt: '' | 'consent' = ''
): Promise<GoogleTokenGrant> {
  return requestGoogleToken({ prompt, hint: email });
}

/**
 * Non-intrusive silent token refresh attempt with a strict timeout so Brave Shields
 * or blocked popups/cookies never stall workspace boot.
 */
export async function attemptSilentTokenRefresh(
  email: string,
  timeoutMs = 2500
): Promise<GoogleTokenGrant | null> {
  if (!email) return null;
  let timer: number | undefined;
  try {
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = window.setTimeout(() => resolve(null), timeoutMs);
    });
    const result = await Promise.race([
      loginWithHint(email, '').catch(() => null),
      timeoutPromise,
    ]);
    return result;
  } catch {
    return null;
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

/**
 * Standard account picker sign-in without forcing `prompt: 'consent'`.
 * Multi-account users can choose an account, and already-authorized accounts
 * skip the Drive consent checkbox screen.
 */
export function loginWithAccountPicker(): Promise<GoogleTokenGrant> {
  return requestGoogleToken({ prompt: 'select_account' });
}

/**
 * Lightweight identity-only OAuth popup (NO Drive scope prompt).
 * Used when an invited viewer unlocks a shared Study Monitor profile via Gmail.
 */
export async function requestGoogleIdentityToken(): Promise<GoogleTokenGrant> {
  const clientId = await resolveGoogleClientId();
  if (!clientId) {
    throw new Error('Google Sign-In is not configured yet.');
  }
  await ensureGisLoaded();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth client unavailable in this browser.');
  }

  return new Promise<GoogleTokenGrant>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      callback: (res) => {
        if (res.error || !res.access_token) {
          reject(new Error(res.error_description || res.error || 'Google sign-in was cancelled.'));
          return;
        }
        const expiresInSec = typeof res.expires_in === 'number' ? res.expires_in : 3600;
        resolve({
          accessToken: res.access_token,
          expiresAt: Date.now() + expiresInSec * 1000,
        });
      },
      error_callback: (err) => {
        reject(
          new Error(
            err?.type === 'popup_closed'
              ? 'Google sign-in popup was closed.'
              : err?.message || 'Google sign-in popup could not be opened.'
          )
        );
      },
    });
    client.requestAccessToken({ prompt: 'select_account' });
  });
}

export async function fetchGoogleUserProfile(accessToken: string): Promise<GoogleUserProfile> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch Google user profile (${res.status}).`);
  }

  const json = (await res.json()) as Partial<GoogleUserProfile>;
  if (!json.sub || !json.email) {
    throw new Error('Google profile response is missing required identity fields.');
  }

  return {
    sub: json.sub,
    name: json.name || json.given_name || json.email.split('@')[0] || 'Learner',
    given_name: json.given_name,
    email: json.email,
    picture: json.picture,
  };
}

/**
 * Explicitly revokes Google OAuth permission on Google's servers.
 * ONLY call this from Settings -> "Revoke Google Drive Access", NEVER on normal Sign Out.
 */
export async function revokeGoogleAccess(accessToken: string | null): Promise<void> {
  if (!accessToken) return;
  try {
    await ensureGisLoaded();
  } catch {
    return;
  }
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 2500);
    try {
      const oauth2 = window.google?.accounts?.oauth2;
      if (!oauth2?.revoke) {
        window.clearTimeout(timer);
        resolve();
        return;
      }
      oauth2.revoke(accessToken, () => {
        window.clearTimeout(timer);
        resolve();
      });
    } catch {
      window.clearTimeout(timer);
      resolve();
    }
  });
}

export function toRememberedAccount(profile: GoogleUserProfile): RememberedAccount {
  return {
    sub: profile.sub,
    email: profile.email,
    name: profile.name,
    givenName: profile.given_name,
    picture: profile.picture,
  };
}

export function fromRememberedAccount(account: RememberedAccount): GoogleUserProfile {
  return {
    sub: account.sub,
    email: account.email,
    name: account.name,
    given_name: account.givenName,
    picture: account.picture,
  };
}
