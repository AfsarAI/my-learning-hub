import type { CurrentlyWatchingInfo, LiveStatus, MobileLiveState } from './monitorService';

export type RealtimeConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface RealtimeConfig {
  url: string;
  anonKey: string;
  topic: string;
}

export interface RealtimePresencePayload {
  effectiveStatus: LiveStatus;
  currentlyWatching: CurrentlyWatchingInfo | null;
  visibleSessions: CurrentlyWatchingInfo[];
  backgroundMedia: CurrentlyWatchingInfo[];
  mobileState: MobileLiveState | null;
  extLastConnectedAt: string | null;
  desktopLastConnectedAt: string | null;
  mobileLastConnectedAt: string | null;
  deviceOnlineAt: string | null;
  lastActiveAt: string | null;
  serverNow: string;
  version?: number;
}

/**
 * Tiny zero-dependency native WebSocket client for Supabase Realtime Phoenix Broadcast.
 * Connects using ONLY the public anon/publishable key + unguessable HMAC topic.
 */
export function subscribeMonitorRealtime(
  config: RealtimeConfig,
  callbacks: {
    onUpdate: (payload: RealtimePresencePayload) => void;
    onStatusChange?: (status: RealtimeConnectionStatus) => void;
  }
): () => void {
  let disposed = false;
  let ws: WebSocket | null = null;
  let heartbeatTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let refCounter = 1;
  let backoffMs = 1_000;
  let lastVersion = 0;

  const setStatus = (next: RealtimeConnectionStatus) => {
    if (!disposed) callbacks.onStatusChange?.(next);
  };

  const buildWsUrl = () => {
    const httpBase = config.url.trim().replace(/\/+$/, '');
    const wsBase = httpBase.replace(/^http/i, 'ws');
    return `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(config.anonKey)}&vsn=1.0.0`;
  };

  const clearTimers = () => {
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const closeSocket = () => {
    clearTimers();
    if (ws) {
      const sock = ws;
      ws = null;
      try {
        sock.onopen = null;
        sock.onmessage = null;
        sock.onerror = null;
        sock.onclose = null;
        sock.close(1000, 'cleanup');
      } catch {
        // Ignore close errors
      }
    }
  };

  const scheduleReconnect = () => {
    if (disposed || document.visibilityState !== 'visible') return;
    if (reconnectTimer !== null) return;
    const delay = backoffMs;
    backoffMs = Math.min(15_000, backoffMs * 2);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    if (disposed || document.visibilityState !== 'visible') return;
    closeSocket();
    setStatus('connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(buildWsUrl());
    } catch {
      setStatus('disconnected');
      scheduleReconnect();
      return;
    }
    ws = socket;

    const joinRef = String(refCounter++);
    const channelTopic = `realtime:${config.topic}`;

    socket.onopen = () => {
      if (disposed || ws !== socket) return;
      try {
        socket.send(
          JSON.stringify({
            topic: channelTopic,
            event: 'phx_join',
            payload: {
              config: {
                broadcast: { self: false, ack: false },
                presence: { key: '' },
              },
            },
            ref: joinRef,
          })
        );
      } catch {
        setStatus('disconnected');
        return;
      }

      heartbeatTimer = window.setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(
              JSON.stringify({
                topic: 'phoenix',
                event: 'heartbeat',
                payload: {},
                ref: String(refCounter++),
              })
            );
          } catch {
            // Reconnect handled by onclose
          }
        }
      }, 25_000);
    };

    socket.onmessage = (evt) => {
      if (disposed || ws !== socket || typeof evt.data !== 'string') return;
      try {
        const msg = JSON.parse(evt.data) as {
          topic?: string;
          event?: string;
          payload?: Record<string, unknown>;
          ref?: string;
        };

        if (msg.event === 'phx_reply' && msg.ref === joinRef) {
          if (msg.payload?.status === 'ok') {
            backoffMs = 1_000;
            setStatus('connected');
          } else {
            setStatus('disconnected');
          }
          return;
        }

        if (msg.event === 'broadcast' && msg.topic === channelTopic) {
          const inner = msg.payload as {
            event?: string;
            payload?: RealtimePresencePayload;
          } | undefined;
          if (inner?.event === 'presence_update' && inner.payload) {
            const ver = typeof inner.payload.version === 'number' ? inner.payload.version : 0;
            if (ver > 0 && ver < lastVersion) return;
            if (ver > 0) lastVersion = ver;
            callbacks.onUpdate(inner.payload);
          }
        }
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onerror = () => {
      setStatus('disconnected');
    };

    socket.onclose = () => {
      clearTimers();
      if (ws === socket) {
        ws = null;
        setStatus('disconnected');
        scheduleReconnect();
      }
    };
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      backoffMs = 1_000;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        connect();
      }
    } else {
      closeSocket();
      setStatus('disconnected');
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);
  connect();

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', handleVisibility);
    closeSocket();
  };
}
