export interface ApiProxyErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

export class ApiProxyError extends Error {
  readonly status: number;
  readonly code: string;
  readonly payload: unknown;

  constructor(status: number, code: string, message: string, payload?: unknown) {
    super(message);
    this.name = 'ApiProxyError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export interface CallApiProxyOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Generalized proxy client for calling Vercel Serverless `/api/proxy` endpoints.
 * Any registered backend provider (e.g. `youtube`, future AI/metadata APIs) shares this helper
 * while keeping shared secret credentials strictly server-side.
 */
export async function callApiProxy<T>(
  provider: string,
  endpoint: string,
  params: Record<string, string | number | boolean | undefined> = {},
  options: CallApiProxyOptions = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const searchParams = new URLSearchParams({
    provider,
    endpoint,
  });

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    if (key === 'provider' || key === 'endpoint' || key === 'key') continue;
    searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  let bodyPayload: string | undefined;
  if (method !== 'GET' && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyPayload = JSON.stringify(options.body);
  }

  const response = await fetch(`/api/proxy?${searchParams.toString()}`, {
    method,
    headers,
    signal: options.signal,
    ...(bodyPayload !== undefined ? { body: bodyPayload } : {}),
  });

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiProxyError(
      response.status || 502,
      'PROXY_UNAVAILABLE',
      'Shared API proxy is unavailable here. Use Vercel deployment, "vercel dev", or enter your personal API key in Settings.'
    );
  }

  const json = (await response.json()) as T & ApiProxyErrorPayload;

  if (!response.ok) {
    const code = json?.error?.code || 'PROXY_ERROR';
    const message =
      json?.error?.message || `Shared ${provider} request failed (${response.status}).`;
    throw new ApiProxyError(response.status, code, message, json);
  }

  return json as T;
}
