import { useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLearning, useSyncStatus } from '../../context/LearningContext';
import { useMonitor } from '../../context/MonitorContext';
import { backfillMonitorHistory } from '../../services/monitorService';
import {
  buildBackfillPayload,
  computeBackfillFingerprint,
  loadSavedBackfillFingerprint,
  saveBackfillFingerprint,
} from '../../utils/monitorBackfill';

/**
 * 100% automatic, fingerprint-deduplicated Drive/IndexedDB -> Supabase study history backfill.
 * Waits until Google Drive initial sync completes so fresh browsers never lock in an empty state,
 * then idempotently syncs past study days & lectures whenever historical counts advance.
 */
export function MonitorAutoBackfill() {
  const { authMode, getValidToken } = useAuth();
  const { isAllowed, profile } = useMonitor();
  const { data } = useLearning();
  const { hasHydratedOnce, hasCompletedDriveSync, syncStatus } = useSyncStatus();
  const inFlightKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      authMode !== 'authenticated' ||
      !hasHydratedOnce ||
      !hasCompletedDriveSync ||
      syncStatus === 'syncing' ||
      !isAllowed ||
      !profile?.id ||
      !profile.monitoringEnabled
    ) {
      return;
    }

    const payload = buildBackfillPayload(data);
    if (payload.activityLog.length === 0 && payload.recentLectures.length === 0) {
      return;
    }

    const fingerprint = computeBackfillFingerprint(payload);
    const saved = loadSavedBackfillFingerprint(profile.id);
    if (saved === fingerprint) {
      return;
    }

    const runKey = `${profile.id}:${fingerprint}`;
    if (inFlightKeyRef.current === runKey) return;
    inFlightKeyRef.current = runKey;

    let cancelled = false;

    void (async () => {
      try {
        const token = await getValidToken();
        if (!token || cancelled) return;
        const res = await backfillMonitorHistory(token, payload);
        if (res.ok) {
          saveBackfillFingerprint(profile.id, fingerprint);
        }
      } catch {
        // Non-blocking: automatically retries on next hydrated session/fingerprint check
      } finally {
        if (inFlightKeyRef.current === runKey) {
          inFlightKeyRef.current = null;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    authMode,
    hasHydratedOnce,
    hasCompletedDriveSync,
    syncStatus,
    isAllowed,
    profile?.id,
    profile?.monitoringEnabled,
    data,
    getValidToken,
  ]);

  return null;
}
