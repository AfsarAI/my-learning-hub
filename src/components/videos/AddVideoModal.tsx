import { Loader2, Sparkles } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useLearning } from '../../context/LearningContext';
import { fetchVideoMetadata } from '../../services/youtubeApiService';
import type { Video } from '../../types';
import { extractVideoId, getVideoThumbnailUrl } from '../../utils/youtubeUrlParser';
import { Modal } from '../common/Modal';

interface AddVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategoryId?: string;
  editingVideo?: Video | null;
}

export function AddVideoModal({
  isOpen,
  onClose,
  defaultCategoryId,
  editingVideo,
}: AddVideoModalProps) {
  const { sortedCategories, resolvedApi, addVideo, updateVideo } = useLearning();
  const [urlInput, setUrlInput] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [isWatchLater, setIsWatchLater] = useState(false);
  const [error, setError] = useState('');
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingVideo) {
      setUrlInput(`https://www.youtube.com/watch?v=${editingVideo.videoId}`);
      setTitle(editingVideo.title);
      setCategoryId(editingVideo.categoryId);
      setDescription(editingVideo.description);
      setIsFavorite(editingVideo.isFavorite);
      setIsWatchLater(editingVideo.isWatchLater);
    } else {
      setUrlInput('');
      setTitle('');
      setCategoryId(defaultCategoryId || sortedCategories[0]?.id || '');
      setDescription('');
      setIsFavorite(false);
      setIsWatchLater(false);
    }
    setError('');
    setFetching(false);
  }, [isOpen, editingVideo, defaultCategoryId, sortedCategories]);

  const extractedId = extractVideoId(urlInput);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const videoId = extractVideoId(urlInput);
    if (!videoId) {
      setError('Please enter a valid YouTube video URL (watch, youtu.be, or Shorts) or 11-character ID.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category. Create one first if needed.');
      return;
    }

    if (editingVideo) {
      updateVideo(editingVideo.id, {
        videoId,
        title: title.trim() || `Video (${videoId})`,
        categoryId,
        description,
        isFavorite,
        isWatchLater,
      });
      toast.success('Video updated');
      onClose();
      return;
    }

    let meta: Awaited<ReturnType<typeof fetchVideoMetadata>> = null;
    if (resolvedApi.apiKey) {
      setFetching(true);
      try {
        meta = await fetchVideoMetadata(videoId, resolvedApi.apiKey);
      } catch {
        // Non-blocking: allow manual save
      } finally {
        setFetching(false);
      }
    }

    const result = addVideo({
      videoId,
      title: title.trim() || meta?.title || `Video (${videoId})`,
      channelTitle: meta?.channelTitle,
      durationSeconds: meta?.durationSeconds,
      durationFormatted: meta?.durationFormatted,
      categoryId,
      description,
      isFavorite,
      isWatchLater,
    });

    if (result.duplicate) {
      setError('This video is already saved in your Learning Hub.');
      return;
    }

    toast.success('Video saved to library');
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingVideo ? 'Edit Video' : 'Add YouTube Video'}
      subtitle="Supports standard watch links, youtu.be short links, Shorts, and embed URLs."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Video URL or ID *
          </label>
          <input
            type="text"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              if (error) setError('');
            }}
            placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
            autoFocus
            disabled={fetching}
            className="input-field w-full rounded-lg px-3 py-2 text-sm"
          />
          {urlInput.trim() && (
            <p className={`mt-1.5 font-mono-stats text-xs ${extractedId ? 'text-emerald-500' : 'text-amber-500'}`}>
              {extractedId
                ? `Valid Video ID: ${extractedId}`
                : 'No valid YouTube video ID found yet.'}
            </p>
          )}
        </div>

        {extractedId && (
          <div
            className="overflow-hidden rounded-lg border aspect-video max-h-40 w-full"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <img
              src={getVideoThumbnailUrl(extractedId)}
              alt="Video thumbnail preview"
              className="h-full w-full object-cover"
            />
          </div>
        )}

        <div>
          <label className="mb-1.5 flex items-center justify-between text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            <span>Video Title {resolvedApi.apiKey && !editingVideo ? '(optional override)' : '(optional)'}</span>
            {resolvedApi.apiKey && !editingVideo && (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-500">
                <Sparkles className="h-3 w-3" />
                Auto-fetches via API
              </span>
            )}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={fetching}
            placeholder={
              resolvedApi.apiKey && !editingVideo
                ? 'Leave blank to fetch official title & duration'
                : 'e.g., Dynamic Programming Explained'
            }
            className="input-field w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Category *
          </label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={fetching}
            className="input-field w-full rounded-lg px-3 py-2 text-sm"
          >
            {sortedCategories.length === 0 && <option value="">No categories available</option>}
            {sortedCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Study Notes (optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            disabled={fetching}
            placeholder="Key concepts or timestamps to revisit..."
            className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={isFavorite}
              onChange={(e) => setIsFavorite(e.target.checked)}
              className="rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
            />
            Add to Favorites
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={isWatchLater}
              onChange={(e) => setIsWatchLater(e.target.checked)}
              className="rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
            />
            Save to Watch Later
          </label>
        </div>

        {error && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={fetching}
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={fetching}
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {fetching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {editingVideo ? 'Save Changes' : 'Save Video'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
