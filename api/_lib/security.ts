import type { VercelRequest, VercelResponse } from '@vercel/node';

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
  };
}

export function sendJsonError(
  res: VercelResponse,
  status: number,
  code: string,
  message: string
): void {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json({
    error: {
      code,
      message,
    },
  } satisfies ApiErrorEnvelope);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Removes any occurrence of the provider secret (raw or URL-encoded)
 * and common auth query parameters from outbound error strings/payloads.
 */
export function scrubSecret(input: string, secret?: string): string {
  let sanitized = input;

  if (secret) {
    const variants = new Set([secret, encodeURIComponent(secret)]);
    for (const variant of variants) {
      if (!variant) continue;
      sanitized = sanitized.replace(new RegExp(escapeRegExp(variant), 'g'), '[REDACTED]');
    }
  }

  sanitized = sanitized.replace(
    /([?&](?:key|api_key|apikey|token|secret|access_token)=)[^&\s"']+/gi,
    '$1[REDACTED]'
  );

  return sanitized;
}

export function scrubSecretsDeep<T>(value: T, secret?: string): T {
  if (typeof value === 'string') {
    return scrubSecret(value, secret) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSecretsDeep(item, secret)) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrubSecretsDeep(v, secret);
    }
    return out as T;
  }
  return value;
}

function normalizeHostname(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withScheme).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function getAllowedHostnames(requestHostHeader?: string): Set<string> {
  const allowed = new Set<string>(['localhost', '127.0.0.1', '[::1]', '::1']);

  const hostCandidates = [
    requestHostHeader,
    process.env.VERCEL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
  ];

  for (const candidate of hostCandidates) {
    if (!candidate) continue;
    const hostname = normalizeHostname(candidate);
    if (hostname) allowed.add(hostname);
  }

  const extraOrigins = process.env.ALLOWED_ORIGINS ?? '';
  for (const entry of extraOrigins.split(',')) {
    const hostname = normalizeHostname(entry);
    if (hostname) allowed.add(hostname);
  }

  return allowed;
}

export function isAllowedOriginHost(originOrReferer: string, requestHostHeader?: string): boolean {
  const hostname = normalizeHostname(originOrReferer);
  if (!hostname) return false;

  const allowedHosts = getAllowedHostnames(requestHostHeader);
  if (allowedHosts.has(hostname)) return true;

  // Permit Vercel preview and production deployment domains strictly by suffix
  if (hostname.endsWith('.vercel.app') && hostname.length > '.vercel.app'.length) {
    return true;
  }

  return false;
}

function firstHeader(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

/**
 * Checks whether an explicitly cross-site browser Origin/Referer is present and untrusted.
 */
export function hasDisallowedExplicitOrigin(req: VercelRequest): boolean {
  const host = firstHeader(req.headers['x-forwarded-host']) || firstHeader(req.headers.host);
  const secFetchSite = firstHeader(req.headers['sec-fetch-site']).trim().toLowerCase();
  const origin = firstHeader(req.headers.origin);
  const referer = firstHeader(req.headers.referer);

  if (secFetchSite === 'cross-site') {
    return true;
  }
  if (origin && !isAllowedOriginHost(origin, host)) {
    return true;
  }
  if (referer && !isAllowedOriginHost(referer, host)) {
    return true;
  }
  return false;
}

/**
 * Full origin/referer verification before dispatching an upstream secret-injected call.
 * Allows valid Origin/Referer/same-origin requests and localhost dev, while rejecting
 * third-party sites and un-refererred external bots in Vercel production.
 */
export function isTrustedProxyCaller(req: VercelRequest): boolean {
  if (hasDisallowedExplicitOrigin(req)) {
    return false;
  }

  const host = firstHeader(req.headers['x-forwarded-host']) || firstHeader(req.headers.host);
  const secFetchSite = firstHeader(req.headers['sec-fetch-site']).trim().toLowerCase();
  const origin = firstHeader(req.headers.origin);
  const referer = firstHeader(req.headers.referer);

  if (origin || referer || secFetchSite === 'same-origin') {
    return true;
  }

  const hostName = normalizeHostname(host);
  if (hostName === 'localhost' || hostName === '127.0.0.1' || hostName === '[::1]') {
    return true;
  }

  // Require Origin, Referer, or Fetch Metadata same-origin header in deployed environments
  return process.env.VERCEL_ENV !== 'production' && process.env.NODE_ENV !== 'production';
}
