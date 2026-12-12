import type { GoogleUserProfile } from '../types';

export const GOOGLE_OAUTH_SCOPES =
  'openid email profile https://www.googleapis.com/auth/drive.appdata';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => TokenClient;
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
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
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

export async function requestGoogleToken(
  prompt: '' | 'consent' | 'select_account' = 'select_account'
): Promise<GoogleTokenGrant> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Google Sign-In is not configured yet (missing VITE_GOOGLE_CLIENT_ID). Add it to .env.local or Vercel Environment Variables.'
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
      callback: (res) => {
        if (res.error || !res.access_token) {
          reject(new Error(res.error_description || res.error || 'Google authentication was cancelled.'));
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

    client.requestAccessToken({ prompt });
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

export function revokeGoogleToken(accessToken: string | null): void {
  if (!accessToken) return;
  try {
    window.google?.accounts?.oauth2?.revoke(accessToken, () => {});
  } catch {
    // Ignore revoke errors when offline or script unloaded
  }
}
