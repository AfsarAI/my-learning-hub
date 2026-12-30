import { scrubSecret } from '../security.js';

const REQUEST_TIMEOUT_MS = 8_000;

export function getSupabaseConfig(): { url: string; serviceKey: string } | null {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

export function isMonitorConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export class SupabaseRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'SupabaseRequestError';
    this.status = status;
    this.code = code;
  }
}

interface SupabaseRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  prefer?: string;
  timeoutMs?: number;
}

export async function supabaseRest<T>(
  pathWithQuery: string,
  options: SupabaseRequestOptions = {}
): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new SupabaseRequestError(
      503,
      'Study Monitor database is not configured on the server.',
      'MONITOR_NOT_CONFIGURED'
    );
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    apikey: cfg.serviceKey,
  };

  // Legacy JWT service_role keys require Authorization Bearer; modern sb_secret_ keys authenticate via apikey.
  if (!cfg.serviceKey.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${cfg.serviceKey}`;
  }

  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  let bodyPayload: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyPayload = JSON.stringify(options.body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);

  try {
    const cleanPath = pathWithQuery.replace(/^\/+/, '');
    const res = await fetch(`${cfg.url}/rest/v1/${cleanPath}`, {
      method: options.method ?? 'GET',
      headers,
      signal: controller.signal,
      ...(bodyPayload !== undefined ? { body: bodyPayload } : {}),
    });

    const rawText = await res.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const errObj =
        parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      const errCode = typeof errObj?.code === 'string' ? errObj.code : undefined;
      const errMessage =
        typeof errObj?.message === 'string'
          ? scrubSecret(errObj.message, cfg.serviceKey)
          : `Database request failed (${res.status}).`;
      throw new SupabaseRequestError(res.status, errMessage, errCode);
    }

    return (parsed ?? ([] as unknown)) as T;
  } catch (err) {
    if (err instanceof SupabaseRequestError) throw err;
    const rawMsg = err instanceof Error ? err.message : 'Database request failed.';
    throw new SupabaseRequestError(502, scrubSecret(rawMsg, cfg.serviceKey), 'DB_UNREACHABLE');
  } finally {
    clearTimeout(timer);
  }
}

export async function pingSupabase(): Promise<boolean> {
  await supabaseRest<Array<{ id: string }>>('monitored_profiles?select=id&limit=1', {
    method: 'GET',
    timeoutMs: 6_000,
  });
  return true;
}
