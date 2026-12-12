import { Cloud, GitMerge, HardDrive, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useLearning } from '../../context/LearningContext';
import { formatRelativeTime } from '../../utils/format';
import { Modal } from './Modal';

export function ConflictResolutionModal() {
  const { conflictState, resolveConflict } = useLearning();
  const [resolving, setResolving] = useState<'merge' | 'cloud' | 'local' | null>(null);

  if (!conflictState) return null;

  const { sourceLabel, localData, cloudData } = conflictState;

  const handleChoose = async (choice: 'merge' | 'cloud' | 'local') => {
    setResolving(choice);
    try {
      await resolveConflict(choice);
    } finally {
      setResolving(null);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={() => void handleChoose('merge')}
      title="Workspace Sync Choice"
      subtitle={`Both your ${sourceLabel} and your Google Drive backup contain saved learning data. Choose how to proceed.`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div
            className="rounded-xl border p-3.5 space-y-1.5"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <HardDrive className="h-3.5 w-3.5 text-amber-500" />
              {sourceLabel}
            </div>
            <p className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {localData.playlists.length} playlists • {localData.videos.length} videos • {localData.channels.length} channels
            </p>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Updated {formatRelativeTime(localData.updatedAt)}
            </p>
          </div>

          <div
            className="rounded-xl border p-3.5 space-y-1.5"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Cloud className="h-3.5 w-3.5 text-emerald-500" />
              Google Drive Backup
            </div>
            <p className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {cloudData.playlists.length} playlists • {cloudData.videos.length} videos • {cloudData.channels.length} channels
            </p>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Updated {formatRelativeTime(cloudData.updatedAt)}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={resolving !== null}
            onClick={() => void handleChoose('merge')}
            className="btn-primary flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <span className="flex items-center gap-2.5">
              {resolving === 'merge' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GitMerge className="h-4 w-4" />
              )}
              <span>
                <span className="block">Merge into Cloud (Recommended)</span>
                <span className="block font-normal opacity-75">
                  Combine local items with your Google Drive backup without duplicates
                </span>
              </span>
            </span>
          </button>

          <button
            type="button"
            disabled={resolving !== null}
            onClick={() => void handleChoose('cloud')}
            className="btn-secondary flex w-full items-center justify-between rounded-xl px-4 py-2.5 text-left text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            <span className="flex items-center gap-2.5">
              {resolving === 'cloud' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Cloud className="h-4 w-4 text-emerald-500" />
              )}
              <span>
                <span className="block" style={{ color: 'var(--text-primary)' }}>
                  Load Cloud Backup
                </span>
                <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Discard local changes and use your saved Google Drive workspace
                </span>
              </span>
            </span>
          </button>

          <button
            type="button"
            disabled={resolving !== null}
            onClick={() => void handleChoose('local')}
            className="btn-secondary flex w-full items-center justify-between rounded-xl px-4 py-2.5 text-left text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            <span className="flex items-center gap-2.5">
              {resolving === 'local' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <HardDrive className="h-4 w-4 text-amber-500" />
              )}
              <span>
                <span className="block" style={{ color: 'var(--text-primary)' }}>
                  Overwrite Cloud with Local
                </span>
                <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Replace your Google Drive file with your current local workspace
                </span>
              </span>
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
