export interface RuntimeConfig {
  googleClientId: string;
  providers: {
    youtube?: boolean;
    [key: string]: boolean | undefined;
  };
  loadedFromServer: boolean;
}

function getLocalDevGoogleClientId(): string {
  if (!import.meta.env.DEV) return '';
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
}

let currentConfig: RuntimeConfig = {
  googleClientId: getLocalDevGoogleClientId(),
  providers: {},
  loadedFromServer: false,
};

let configPromise: Promise<RuntimeConfig> | null = null;
const listeners = new Set<(config: RuntimeConfig) => void>();

function notifyListeners(config: RuntimeConfig): void {
  for (const listener of listeners) {
    try {
      listener(config);
    } catch {
      // Ignore subscriber failures
    }
  }
}

export function getCachedRuntimeConfig(): RuntimeConfig {
  return currentConfig;
}

export function subscribeRuntimeConfig(listener: (config: RuntimeConfig) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Fetches GET /api/config once per browser session (memoized promise).
 * Falls back cleanly to local Vite dev env when running `npm run dev` without `vercel dev`.
 */
export function getRuntimeConfig(): Promise<RuntimeConfig> {
  if (configPromise) {
    return configPromise;
  }

  configPromise = (async () => {
    try {
      const response = await fetch('/api/config', {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      });

      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.toLowerCase().includes('application/json')) {
        throw new Error('Runtime config endpoint returned non-JSON response.');
      }

      const json = (await response.json()) as Partial<{
        googleClientId?: string;
        providers?: Record<string, boolean>;
      }>;

      const serverClientId =
        typeof json.googleClientId === 'string' ? json.googleClientId.trim() : '';

      const nextProviders: Record<string, boolean | undefined> = {};
      if (json.providers && typeof json.providers === 'object') {
        for (const [key, val] of Object.entries(json.providers)) {
          nextProviders[key] = Boolean(val);
        }
      }

      currentConfig = {
        googleClientId: serverClientId || getLocalDevGoogleClientId(),
        providers: nextProviders,
        loadedFromServer: true,
      };
      notifyListeners(currentConfig);
      return currentConfig;
    } catch {
      currentConfig = {
        googleClientId: getLocalDevGoogleClientId(),
        providers: {},
        loadedFromServer: false,
      };
      notifyListeners(currentConfig);
      return currentConfig;
    }
  })();

  return configPromise;
}

export async function getGoogleClientId(): Promise<string> {
  const cfg = await getRuntimeConfig();
  return cfg.googleClientId;
}

export function getGoogleClientIdSync(): string {
  return currentConfig.googleClientId;
}

export async function isProviderAvailable(provider: string): Promise<boolean> {
  const cfg = await getRuntimeConfig();
  return Boolean(cfg.providers[provider]);
}

export function isProviderAvailableSync(provider: string): boolean {
  return Boolean(currentConfig.providers[provider]);
}
