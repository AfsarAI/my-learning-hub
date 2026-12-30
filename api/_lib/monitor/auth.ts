import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { MonitoredProfileRow, VerifiedGoogleUser, ViewerSessionPayload } from './types.js';

const VIEWER_COOKIE_MAX_AGE_SEC = 60 * 24 * 60 * 60; // 60 days
const TOKEN_CACHE_TTL_MS = 60_000;
const TOKEN_CACHE_MAX_SIZE = 150;
const PIN_MAX_FAILED_ATTEMPTS = 8;
const PIN_WINDOW_MS = 10 * 60 * 1000;

const tokenCache = new Map<string, { user: VerifiedGoogleUser; expiresAt: number }>();
const pinRateLimit = new Map<string, { count: number; resetAt: number }>();

function firstHeader(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export function getAllowedMonitorEmails(): Set<string> {
  const raw = process.env.MONITOR_ALLOWED_EMAILS ?? '';
  const set = new Set<string>();
  for (const part of raw.split(',')) {
    const cleaned = part.trim().toLowerCase();
    if (cleaned) set.add(cleaned);
  }
  return set;
}

export function isEmailAllowlisted(email: string): boolean {
  const allowed = getAllowedMonitorEmails();
  if (allowed.has('*')) return true;
  return allowed.has(email.trim().toLowerCase());
}

export function hashExtensionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function extractExtensionToken(req: VercelRequest): string | null {
  const raw = firstHeader(req.headers['x-extension-token']).trim();
  return raw.length >= 24 && raw.startsWith('mlh_ext_') ? raw : null;
}

export function isExtensionOrigin(req: VercelRequest): boolean {
  const origin = firstHeader(req.headers.origin).trim().toLowerCase();
  return origin.startsWith('chrome-extension://');
}

export function applyExtensionCors(req: VercelRequest, res: VercelResponse): void {
  const origin = firstHeader(req.headers.origin).trim();
  if (origin && origin.toLowerCase().startsWith('chrome-extension://')) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Extension-Token');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
}

export function extractBearerToken(req: VercelRequest): string | null {
  const header = firstHeader(req.headers.authorization).trim();
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 16 ? token : null;
}

export async function verifyGoogleBearer(req: VercelRequest): Promise<VerifiedGoogleUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  const cacheKey = crypto.createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);

  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      sub?: unknown;
      email?: unknown;
      email_verified?: unknown;
      name?: unknown;
      given_name?: unknown;
      picture?: unknown;
    };

    if (typeof json.sub !== 'string' || typeof json.email !== 'string') return null;
    if (json.email_verified === false) return null;

    const email = json.email.trim().toLowerCase();
    if (!email) return null;

    const user: VerifiedGoogleUser = {
      sub: json.sub,
      email,
      name:
        (typeof json.name === 'string' && json.name.trim()) ||
        (typeof json.given_name === 'string' && json.given_name.trim()) ||
        email.split('@')[0] ||
        'Learner',
      ...(typeof json.picture === 'string' && json.picture.trim()
        ? { picture: json.picture.trim() }
        : {}),
    };

    if (tokenCache.size >= TOKEN_CACHE_MAX_SIZE) {
      const oldestKey = tokenCache.keys().next().value;
      if (oldestKey) tokenCache.delete(oldestKey);
    }
    tokenCache.set(cacheKey, { user, expiresAt: now + TOKEN_CACHE_TTL_MS });
    return user;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPin(pin: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(pin, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getSigningSecret(): string | null {
  const secret = (process.env.MONITOR_SIGNING_SECRET ?? '').trim();
  return secret.length >= 16 ? secret : null;
}

export function hasSigningSecret(): boolean {
  return getSigningSecret() !== null;
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function getViewerCookieName(handle: string): string {
  const safe = handle.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return `mlh_vs_${safe}`;
}

function parseCookies(req: VercelRequest): Record<string, string> {
  const raw = firstHeader(req.headers.cookie);
  const cookies: Record<string, string> = {};
  if (!raw) return cookies;
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function createViewerSessionToken(payload: ViewerSessionPayload): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(body, secret);
  return `${body}.${sig}`;
}

export function readViewerSessionCookie(
  req: VercelRequest,
  handle: string
): ViewerSessionPayload | null {
  const secret = getSigningSecret();
  if (!secret) return null;

  const cookies = parseCookies(req);
  const token = cookies[getViewerCookieName(handle)];
  if (!token) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const body = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!body || !providedSig) return null;

  const expectedSig = signPayload(body, secret);
  try {
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<ViewerSessionPayload>;
    if (
      typeof decoded.profileId !== 'string' ||
      typeof decoded.handle !== 'string' ||
      (decoded.grantType !== 'pin' && decoded.grantType !== 'email') ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }

    if (decoded.exp <= Date.now()) return null;
    if (decoded.handle.toLowerCase() !== handle.toLowerCase()) return null;

    return decoded as ViewerSessionPayload;
  } catch {
    return null;
  }
}

export function setViewerSessionCookie(
  req: VercelRequest,
  res: VercelResponse,
  profile: MonitoredProfileRow,
  grant: { grantType: 'pin' } | { grantType: 'email'; viewerEmail: string }
): boolean {
  const payload: ViewerSessionPayload = {
    profileId: profile.id,
    handle: profile.handle,
    grantType: grant.grantType,
    ...(grant.grantType === 'pin'
      ? { pinVersion: profile.pin_version }
      : { viewerEmail: grant.viewerEmail.toLowerCase() }),
    exp: Date.now() + VIEWER_COOKIE_MAX_AGE_SEC * 1000,
  };

  const token = createViewerSessionToken(payload);
  if (!token) return false;

  const host = (firstHeader(req.headers['x-forwarded-host']) || firstHeader(req.headers.host)).toLowerCase();
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const cookieName = getViewerCookieName(profile.handle);

  const attrs = [
    `${cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${VIEWER_COOKIE_MAX_AGE_SEC}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(isLocal ? [] : ['Secure']),
  ];

  const existing = res.getHeader('Set-Cookie');
  const cookieStr = attrs.join('; ');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
  return true;
}

export function getClientIp(req: VercelRequest): string {
  const forwarded = firstHeader(req.headers['x-forwarded-for']).split(',')[0]?.trim();
  return forwarded || firstHeader(req.headers['x-real-ip']).trim() || 'unknown';
}

export function isPinRateLimited(handle: string, ip: string): boolean {
  const key = `${handle.toLowerCase()}:${ip}`;
  const entry = pinRateLimit.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    pinRateLimit.delete(key);
    return false;
  }
  return entry.count >= PIN_MAX_FAILED_ATTEMPTS;
}

export function recordFailedPinAttempt(handle: string, ip: string): void {
  const key = `${handle.toLowerCase()}:${ip}`;
  const now = Date.now();
  const entry = pinRateLimit.get(key);
  if (!entry || now > entry.resetAt) {
    pinRateLimit.set(key, { count: 1, resetAt: now + PIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearPinAttempts(handle: string, ip: string): void {
  pinRateLimit.delete(`${handle.toLowerCase()}:${ip}`);
}

export function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
