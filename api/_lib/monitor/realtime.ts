import crypto from 'node:crypto';
import { getSupabaseConfig } from './supabase.js';

const BROADCAST_TIMEOUT_MS = 1_500;

function getSigningSecret(): string {
  return (process.env.MONITOR_SIGNING_SECRET ?? '').trim();
}

export function computeRealtimeTopic(profileId: string): string | null {
  const secret = getSigningSecret();
  if (!secret || !profileId) return null;
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${profileId}:live`)
    .digest('hex')
    .slice(0, 32);
  return `mlh-live-${digest}`;
}

export interface PublicRealtimeConfig {
  url: string;
  anonKey: string;
  topic: string;
}

/**
 * Returns strictly the PUBLIC Supabase anon/publishable key + unguessable HMAC topic.
 * NEVER expose SUPABASE_SERVICE_ROLE_KEY or call this on locked/unauthenticated responses!
 */
export function getPublicRealtimeConfig(profileId: string): PublicRealtimeConfig | null {
  const cfg = getSupabaseConfig();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const topic = computeRealtimeTopic(profileId);
  if (!cfg || !anonKey || !topic) return null;
  return {
    url: cfg.url,
    anonKey,
    topic,
  };
}

/**
 * Fire-and-forget HTTP Broadcast push to Supabase Realtime (~150-400ms viewer delivery).
 * Keeps RLS 100% locked down (`service_role` only). Strict 1.5s timeout.
 */
export async function broadcastPresenceUpdate(
  profileId: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  const topic = computeRealtimeTopic(profileId);
  if (!cfg || !topic) return false;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: cfg.serviceKey,
  };
  // Legacy JWT service_role keys require Authorization Bearer; modern sb_secret_ keys authenticate via apikey.
  if (!cfg.serviceKey.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${cfg.serviceKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BROADCAST_TIMEOUT_MS);

  try {
    const res = await fetch(`${cfg.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        messages: [
          {
            topic,
            event: 'presence_update',
            payload: {
              ...payload,
              version: Date.now(),
            },
          },
        ],
      }),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
