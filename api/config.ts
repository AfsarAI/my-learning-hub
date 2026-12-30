import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isMonitorConfigured } from './_lib/monitor/supabase.js';
import { getProviderAvailability } from './_lib/providers/index.js';
import { hasDisallowedExplicitOrigin, sendJsonError } from './_lib/security.js';

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Only GET is supported on /api/config.');
    return;
  }

  if (hasDisallowedExplicitOrigin(req)) {
    sendJsonError(res, 403, 'FORBIDDEN_ORIGIN', 'Origin is not permitted.');
    return;
  }

  const googleClientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    ''
  ).trim();

  const providers = {
    ...getProviderAvailability(),
    monitor: isMonitorConfigured(),
  };

  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.setHeader('Vary', 'Origin');
  res.status(200).json({
    googleClientId,
    providers,
  });
}
