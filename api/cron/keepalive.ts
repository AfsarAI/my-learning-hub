import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runRollingRetention } from '../_lib/monitor/retention.js';
import { isMonitorConfigured, pingSupabase } from '../_lib/monitor/supabase.js';
import { sendJsonError } from '../_lib/security.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Only GET is supported on /api/cron/keepalive.');
    return;
  }

  // Optional protection when CRON_SECRET is configured in Vercel
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = Array.isArray(req.headers.authorization)
      ? req.headers.authorization[0]
      : req.headers.authorization;
    if (authHeader !== `Bearer ${cronSecret}`) {
      sendJsonError(res, 401, 'UNAUTHORIZED', 'Invalid cron authorization.');
      return;
    }
  }

  if (!isMonitorConfigured()) {
    res.status(200).json({
      ok: true,
      configured: false,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  try {
    await pingSupabase();
    let retention: Awaited<ReturnType<typeof runRollingRetention>> | null = null;
    try {
      retention = await runRollingRetention();
    } catch {
      // Keep-alive remains healthy even if optional retention pass hits a transient error
    }
    res.status(200).json({
      ok: true,
      configured: true,
      retention,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    sendJsonError(
      res,
      502,
      'KEEPALIVE_FAILED',
      err instanceof Error ? err.message : 'Supabase keep-alive ping failed.'
    );
  }
}
