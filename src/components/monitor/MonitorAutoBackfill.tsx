import { useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLearning, useSyncStatus } from '../../context/LearningContext';
import { useMonitor } from '../../context/MonitorContext';
import { backfillMonitorHistory } from '../../services/monitorService';
import {
  buildBackfillPayload,
  hasBackfillRun,
  markBackfillDone,
} from '../../utils/monitorBackfill';

/**
 * Automatically performs a one-time idempotent historical Drive/IndexedDB -> Supabase backfill
 * for allowlisted Study Monitor owners once workspace hydration finishes.
 * Lives inside MainLayout (nested inside both MonitorProvider and LearningProvider).
 */
export function MonitorAutoBackfill() {
  const { authMode, getValidToken } = useAuth();
  const { isAllowed, profile } = useMonitor();
  const { data } = useLearning();
  const { hasHydratedOnce } = useSyncStatus();
  const attemptedProfileIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      authMode !== 'authenticated' ||
      !hasHydratedOnce ||
      !isAllowed ||
      !profile?.id ||
      !profile.monitoringEnabled
    ) {
      return;
    }

    if (attemptedProfileIdRef.current === profile.id) return;
    if (hasBackfillRun(profile.id)) {
      attemptedProfileIdRef.current = profile.id;
      return;
    }

    const payload = buildBackfillPayload(data);
    if (payload.activityLog.length === 0 && payload.recentLectures.length === 0) {
      return;
    }

    attemptedProfileIdRef.current = profile.id;
    let cancelled = false;

    void (async () => {
      try {
        const token = await getValidToken();
        if (!token || cancelled) return;
        const res = await backfillMonitorHistory(token, payload);
        if (res.ok) {
          markBackfillDone(profile.id);
        }
      } catch {
        // Non-blocking: owner can always retry manually via "Sync Past Study History" in /monitor
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authMode, hasHydratedOnce, isAllowed, profile?.id, profile?.monitoringEnabled, data, getValidToken]);

  return null;
}
