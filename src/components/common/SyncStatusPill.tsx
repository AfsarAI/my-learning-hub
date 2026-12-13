import { AlertTriangle, Cloud, Compass, Loader2, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLearning, useSyncStatus } from '../../context/LearningContext';
import { formatRelativeTime } from '../../utils/format';

export function SyncStatusPill() {
  const {
    authMode,
    needsConsentRetry,
    signInWithGoogle,
    retrySignInWithConsent,
    isAuthenticating,
  } = useAuth();
  const { data } = useLearning();
  const {
    syncStatus,
    lastSyncedAt,
    syncError,
    hasPendingChanges,
    handleReconnectDrive,
    syncNow,
  } = useSyncStatus();

  if (authMode === 'guest') {
    return (
      <button
        type="button"
        data-tour="sync-status-pill"
        onClick={() => void signInWithGoogle()}
        disabled={isAuthenticating}
        title="Guest Mode — click to sign in with Google and save to Drive"
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-500 transition-colors hover:bg-amber-500/18 cursor-pointer disabled:opacity-60"
      >
        <Compass className="h-3 w-3 shrink-0" />
        <span className="sm:hidden">Guest</span>
        <span className="hidden sm:inline">Guest Mode (Unsaved)</span>
      </button>
    );
  }

  if (authMode !== 'authenticated') return null;

  if (syncStatus === 'syncing') {
    return (
      <span
        data-tour="sync-status-pill"
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
        }}
      >
        <Loader2 className="h-3 w-3 animate-spin text-emerald-500" />
        <span>Syncing...</span>
      </span>
    );
  }

  if (syncStatus === 'paused_token_expired') {
    return (
      <button
        type="button"
        data-tour="sync-status-pill"
        onClick={() =>
          void (needsConsentRetry ? retrySignInWithConsent() : handleReconnectDrive())
        }
        disabled={isAuthenticating}
        title={
          needsConsentRetry
            ? 'Click to enable Google Drive sync permission'
            : syncError || 'Saved locally in IndexedDB • Click to refresh Drive sync'
        }
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-90 cursor-pointer disabled:opacity-60"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
        }}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            needsConsentRetry ? 'bg-rose-500' : 'bg-zinc-400 dark:bg-zinc-500'
          }`}
        />
        <span>{needsConsentRetry ? 'Drive permission needed' : 'Sync paused'}</span>
        <RefreshCw className={`h-2.5 w-2.5 opacity-60 ${isAuthenticating ? 'animate-spin' : ''}`} />
      </button>
    );
  }

  if (syncStatus === 'error') {
    return (
      <button
        type="button"
        data-tour="sync-status-pill"
        onClick={() => void syncNow()}
        title={syncError || 'Cloud sync error. Click to retry.'}
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-500 transition-colors hover:bg-rose-500/18 cursor-pointer"
      >
        <AlertTriangle className="h-3 w-3 shrink-0" />
        <span>Sync Error • Retry</span>
      </button>
    );
  }

  if (hasPendingChanges && data.settings.syncMode !== 'auto') {
    return (
      <button
        type="button"
        data-tour="sync-status-pill"
        onClick={() => void syncNow()}
        title="You have local edits queued in IndexedDB. Click to push to Google Drive now."
        className="hidden sm:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-500 transition-colors hover:bg-amber-500/18 cursor-pointer"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        <span>Pending changes • Sync now</span>
        <RefreshCw className="h-2.5 w-2.5 opacity-75 ml-0.5" />
      </button>
    );
  }

  return (
    <button
      type="button"
      data-tour="sync-status-pill"
      onClick={() => void syncNow()}
      title="Synced to Google Drive appDataFolder. Click to sync now."
      className="hidden sm:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-85 cursor-pointer"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
        color: 'var(--text-secondary)',
      }}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      <Cloud className="h-3 w-3 text-emerald-500" />
      <span>Synced to Drive</span>
      {lastSyncedAt && (
        <span className="hidden xl:inline" style={{ color: 'var(--text-muted)' }}>
          • {formatRelativeTime(lastSyncedAt)}
        </span>
      )}
      <RefreshCw className="h-2.5 w-2.5 opacity-55 ml-0.5" />
    </button>
  );
}
