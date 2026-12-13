import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getProviderConfig } from './_lib/providers/index.js';
import type { HttpMethod } from './_lib/providers/types.js';
import {
  hasDisallowedExplicitOrigin,
  isTrustedProxyCaller,
  scrubSecret,
  scrubSecretsDeep,
  sendJsonError,
} from './_lib/security.js';

function readQueryParam(
  query: VercelRequest['query'],
  name: string
): string | null {
  const raw = query[name];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return null;
}

function isSafeEndpointSlug(endpoint: string): boolean {
  if (!endpoint) return false;
  if (endpoint.includes('..') || endpoint.includes('/') || endpoint.includes('\\')) {
    return false;
  }
  return /^[a-zA-Z0-9_-]+$/.test(endpoint);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Vary', 'Origin');

  if (hasDisallowedExplicitOrigin(req)) {
    sendJsonError(res, 403, 'FORBIDDEN_ORIGIN', 'Origin is not permitted to use this proxy.');
    return;
  }

  const providerId = readQueryParam(req.query, 'provider') ?? '';
  const provider = getProviderConfig(providerId);
  if (!provider) {
    sendJsonError(
      res,
      400,
      'INVALID_PROVIDER',
      `Unknown or missing proxy provider "${providerId || '(none)'}".`
    );
    return;
  }

  const method = (req.method ?? 'GET').toUpperCase();
  if (!provider.allowedMethods.includes(method as HttpMethod)) {
    res.setHeader('Allow', provider.allowedMethods.join(', '));
    sendJsonError(
      res,
      405,
      'METHOD_NOT_ALLOWED',
      `Method ${method} is not allowed for provider "${provider.id}".`
    );
    return;
  }

  const endpoint = readQueryParam(req.query, 'endpoint') ?? '';
  if (!isSafeEndpointSlug(endpoint) || !provider.allowedEndpoints.includes(endpoint)) {
    sendJsonError(
      res,
      400,
      'INVALID_ENDPOINT',
      `Endpoint "${endpoint || '(none)'}" is not permitted for provider "${provider.id}".`
    );
    return;
  }

  if (!isTrustedProxyCaller(req)) {
    sendJsonError(res, 403, 'FORBIDDEN_ORIGIN', 'Missing trusted same-origin context.');
    return;
  }

  const secret = process.env[provider.envKey]?.trim() ?? '';
  if (!secret) {
    sendJsonError(
      res,
      503,
      'PROVIDER_NOT_CONFIGURED',
      `Shared ${provider.id} proxy is not configured.`
    );
    return;
  }

  // Build strict allowlisted upstream query parameters (never forward client auth/key params)
  const upstreamParams = new URLSearchParams();
  const forbiddenAuthParam =
    provider.auth.type === 'query' ? provider.auth.paramName.toLowerCase() : '';

  for (const paramName of provider.allowedQueryParams) {
    if (forbiddenAuthParam && paramName.toLowerCase() === forbiddenAuthParam) {
      continue;
    }
    const rawVal = req.query[paramName];
    if (typeof rawVal === 'string' && rawVal.length > 0) {
      upstreamParams.set(paramName, rawVal);
    } else if (Array.isArray(rawVal) && rawVal.length > 0) {
      const joined = rawVal.filter((v): v is string => typeof v === 'string' && v.length > 0).join(',');
      if (joined) {
        upstreamParams.set(paramName, joined);
      }
    }
  }

  const upstreamHeaders: Record<string, string> = {
    Accept: 'application/json',
  };

  if (provider.auth.type === 'query') {
    upstreamParams.set(provider.auth.paramName, secret);
  } else {
    const prefix = provider.auth.prefix ?? '';
    upstreamHeaders[provider.auth.headerName] = `${prefix}${secret}`;
  }

  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const qs = upstreamParams.toString();
  const upstreamUrl = qs ? `${baseUrl}/${endpoint}?${qs}` : `${baseUrl}/${endpoint}`;

  let requestBody: string | undefined;
  if (method !== 'GET' && req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      requestBody = req.body;
    } else {
      upstreamHeaders['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(req.body);
    }
  }

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method,
      headers: upstreamHeaders,
      ...(requestBody !== undefined ? { body: requestBody } : {}),
    });

    const rawText = await upstreamRes.text();
    let parsed: unknown = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : {};
    } catch {
      parsed = null;
    }

    if (upstreamRes.ok) {
      res.setHeader('Cache-Control', provider.getCacheControl(endpoint));
      if (parsed !== null) {
        res.status(upstreamRes.status).json(parsed);
      } else {
        res.status(upstreamRes.status).send(scrubSecret(rawText, secret));
      }
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    if (parsed !== null && typeof parsed === 'object') {
      res.status(upstreamRes.status).json(scrubSecretsDeep(parsed, secret));
    } else {
      sendJsonError(
        res,
        upstreamRes.status,
        'UPSTREAM_ERROR',
        scrubSecret(rawText || `Upstream returned status ${upstreamRes.status}`, secret)
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to reach upstream provider.';
    sendJsonError(res, 502, 'UPSTREAM_UNREACHABLE', scrubSecret(message, secret));
  }
}
