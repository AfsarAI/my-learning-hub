import { Loader2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { fetchPlaylistWithItems } from '../../services/youtubeApiService';
import type { Playlist } from '../../types';
import { extractPlaylistId } from '../../utils/youtubeUrlParser';
import { CategorySelectWithCreate } from '../common/CategorySelectWithCreate';
import { Modal } from '../common/Modal';

interface AddPlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategoryId?: string;
  editingPlaylist?: Playlist | null;
}

export function AddPlaylistModal({
  isOpen,
  onClose,
  defaultCategoryId,
  editingPlaylist,
}: AddPlaylistModalProps) {
  const { sortedCategories, resolvedApi, addPlaylist, updatePlaylist } = useLearning();
  const { t } = useLanguage();
  const [urlInput, setUrlInput] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      lastEditIdRef.current = null;
      return;
    }
    const editId = editingPlaylist?.id ?? null;
    const justOpened = !wasOpenRef.current;
    const targetChanged = editId !== lastEditIdRef.current;
    wasOpenRef.current = true;
    lastEditIdRef.current = editId;
    if (!justOpened && !targetChanged) return;

    if (editingPlaylist) {
      setUrlInput(`https://www.youtube.com/playlist?list=${editingPlaylist.playlistId}`);
      setTitle(editingPlaylist.title);
      setCategoryId(editingPlaylist.categoryId);
      setDescription(editingPlaylist.description);
    } else {
      setUrlInput('');
      setTitle('');
      setCategoryId(defaultCategoryId || sortedCategories[0]?.id || '');
      setDescription('');
    }
    setError('');
    setSyncing(false);
  }, [isOpen, editingPlaylist, defaultCategoryId, sortedCategories]);

  const extractedId = extractPlaylistId(urlInput);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const playlistId = extractPlaylistId(urlInput);
    if (!playlistId) {
      setError('Please enter a valid YouTube playlist URL (containing ?list=...) or playlist ID.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category. Create one first if needed.');
      return;
    }

    if (editingPlaylist) {
      updatePlaylist(editingPlaylist.id, {
        playlistId,
        title: title.trim() || `Playlist (${playlistId})`,
        categoryId,
        description,
      });
      toast.success('Playlist updated');
      onClose();
      return;
    }

    // Check duplicate before hitting API
    let fetchedBundle: Awaited<ReturnType<typeof fetchPlaylistWithItems>> | null = null;
    if (resolvedApi.available) {
      setSyncing(true);
      setError('');
      try {
        fetchedBundle = await fetchPlaylistWithItems(playlistId, resolvedApi);
      } catch (err) {
        // If user entered a manual title, allow saving even if API fetch fails
        if (!title.trim()) {
          setSyncing(false);
          setError(
            err instanceof Error
              ? `${err.message} (Or enter a manual title below to save without API sync.)`
              : 'Could not fetch playlist metadata. Enter a manual title to save offline.'
          );
          return;
        }
        toast.warning('Saved without video list — API sync failed');
      } finally {
        setSyncing(false);
      }
    }

    const result = addPlaylist({
      playlistId,
      title: title.trim() || fetchedBundle?.title || `Playlist (${playlistId})`,
      categoryId,
      description: description.trim() || fetchedBundle?.description || '',
      thumbnailUrl: fetchedBundle?.thumbnailUrl,
      channelTitle: fetchedBundle?.channelTitle,
      videoCount: fetchedBundle?.videoCount,
      items: fetchedBundle?.items,
      skippedUnavailableCount: fetchedBundle?.skippedUnavailableCount,
      lastSyncedAt: fetchedBundle ? new Date().toISOString() : undefined,
    });

    if (result.duplicate) {
      setError('This playlist is already saved in your Learning Hub.');
      return;
    }

    if (fetchedBundle) {
      toast.success(`Playlist synced — ${fetchedBundle.items.length} videos loaded`);
    } else {
      toast.success('Playlist saved');
    }

    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingPlaylist ? t.modals.editPlaylistTitle : t.modals.addPlaylistTitle}
      subtitle={
        resolvedApi.available && !editingPlaylist
          ? 'Paste a YouTube playlist link — videos and durations will load automatically.'
          : 'Paste a YouTube playlist link to save and watch with zero distractions.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            Playlist URL or ID *
          </label>
          <input
            type="text"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              if (error) setError('');
            }}
            placeholder="https://www.youtube.com/playlist?list=PLxxxxxxxx"
            autoFocus
            disabled={syncing}
            className="input-field w-full rounded-lg px-3 py-2 text-[15px]"
          />
          {urlInput.trim() && (
            <p className={`mt-1.5 text-xs font-mono-stats ${extractedId ? 'text-emerald-500' : 'text-amber-500'}`}>
              {extractedId
                ? `Valid ID: ${extractedId}`
                : 'No valid playlist ID detected yet (requires ?list=...)'}
            </p>
          )}
        </div>

        <div>
          <label className="mb-1.5 flex items-center justify-between text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            <span>Playlist Title {resolvedApi.available && !editingPlaylist ? '(optional)' : '(optional)'}</span>
            {resolvedApi.available && !editingPlaylist && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-500">
                <Sparkles className="h-3 w-3" />
                Auto-fills
              </span>
            )}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={syncing}
            placeholder={
              resolvedApi.available && !editingPlaylist
                ? 'Leave empty to use the YouTube title'
                : 'e.g., Class 10 Science Full Course'
            }
            className="input-field w-full rounded-lg px-3 py-2 text-[15px]"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.modals.categoryLabel}
          </label>
          <CategorySelectWithCreate
            value={categoryId}
            onChange={setCategoryId}
            disabled={syncing}
            selectAriaLabel="Playlist subject"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            Study Notes (optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            disabled={syncing}
            placeholder="Why you saved this playlist or chapters to focus on..."
            className="input-field w-full rounded-lg px-3 py-2 text-[15px] resize-none"
          />
        </div>

        {error && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-500">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={syncing}
            className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer disabled:opacity-50"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={syncing}
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {syncing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {syncing
              ? 'Loading Videos...'
              : editingPlaylist
                ? t.common.saveChanges
                : resolvedApi.available
                  ? t.modals.saveSyncPlaylistBtn
                  : t.modals.savePlaylistBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}
