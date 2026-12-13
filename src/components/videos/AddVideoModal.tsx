import { CheckCircle2, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { fetchVideoMetadata, type FetchedVideoMetadata } from '../../services/youtubeApiService';
import type { Video } from '../../types';
import { formatPublishedRelative, formatViewCount } from '../../utils/format';
import { extractVideoId, getVideoThumbnailUrl } from '../../utils/youtubeUrlParser';
import { CategorySelectWithCreate } from '../common/CategorySelectWithCreate';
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
  const { t } = useLanguage();
  const [urlInput, setUrlInput] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [isWatchLater, setIsWatchLater] = useState(false);
  const [fetchedMeta, setFetchedMeta] = useState<FetchedVideoMetadata | null>(null);
  const [error, setError] = useState('');
  const [fetching, setFetching] = useState(false);
  const lastAutoFetchedIdRef = useRef<string>('');
  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      lastEditIdRef.current = null;
      return;
    }
    const editId = editingVideo?.id ?? null;
    const justOpened = !wasOpenRef.current;
    const targetChanged = editId !== lastEditIdRef.current;
    wasOpenRef.current = true;
    lastEditIdRef.current = editId;
    if (!justOpened && !targetChanged) return;

    if (editingVideo) {
      setUrlInput(`https://www.youtube.com/watch?v=${editingVideo.videoId}`);
      setTitle(editingVideo.title);
      setCategoryId(editingVideo.categoryId);
      setDescription(editingVideo.description);
      setIsFavorite(editingVideo.isFavorite);
      setIsWatchLater(editingVideo.isWatchLater);
      setFetchedMeta(
        editingVideo.channelTitle || editingVideo.durationFormatted
          ? {
              videoId: editingVideo.videoId,
              title: editingVideo.title,
              description: editingVideo.description,
              channelTitle: editingVideo.channelTitle || '',
              channelId: editingVideo.channelId,
              thumbnailUrl: getVideoThumbnailUrl(editingVideo.videoId),
              durationSeconds: editingVideo.durationSeconds ?? 0,
              durationFormatted: editingVideo.durationFormatted ?? '',
              viewCount: editingVideo.viewCount,
              publishedAt: editingVideo.publishedAt,
            }
          : null
      );
      lastAutoFetchedIdRef.current = editingVideo.videoId;
    } else {
      setUrlInput('');
      setTitle('');
      setCategoryId(defaultCategoryId || sortedCategories[0]?.id || '');
      setDescription('');
      setIsFavorite(false);
      setIsWatchLater(false);
      setFetchedMeta(null);
      lastAutoFetchedIdRef.current = '';
    }
    setError('');
    setFetching(false);
  }, [isOpen, editingVideo, defaultCategoryId, sortedCategories]);

  const extractedId = extractVideoId(urlInput);

  const lookupVideoMeta = async (videoId: string, overwriteTitle = false) => {
    if (!resolvedApi.apiKey) return;
    setFetching(true);
    try {
      const meta = await fetchVideoMetadata(videoId, resolvedApi.apiKey);
      if (!meta) return;
      lastAutoFetchedIdRef.current = videoId;
      setFetchedMeta(meta);
      setTitle((prev) => (overwriteTitle || !prev.trim() ? meta.title : prev));
      if (overwriteTitle) {
        toast.success('Synced video details from YouTube');
      }
    } catch {
      // Non-blocking: allow manual save even if lookup fails
    } finally {
      setFetching(false);
    }
  };

  // Auto-fetch official video metadata when pasting any YouTube URL
  useEffect(() => {
    if (!isOpen || editingVideo || !resolvedApi.apiKey) return;
    if (!extractedId || extractedId === lastAutoFetchedIdRef.current) return;

    const timer = window.setTimeout(() => {
      void lookupVideoMeta(extractedId, false);
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extractedId, isOpen, editingVideo, resolvedApi.apiKey]);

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

    let meta = fetchedMeta && fetchedMeta.videoId === videoId ? fetchedMeta : null;
    if (!meta && resolvedApi.apiKey && !editingVideo) {
      setFetching(true);
      try {
        meta = await fetchVideoMetadata(videoId, resolvedApi.apiKey);
      } catch {
        // Non-blocking
      } finally {
        setFetching(false);
      }
    }

    if (editingVideo) {
      updateVideo(editingVideo.id, {
        videoId,
        title: title.trim() || meta?.title || `Video (${videoId})`,
        channelTitle: meta?.channelTitle || editingVideo.channelTitle,
        channelId: meta?.channelId || editingVideo.channelId,
        durationSeconds: meta?.durationSeconds ?? editingVideo.durationSeconds,
        durationFormatted: meta?.durationFormatted || editingVideo.durationFormatted,
        viewCount: meta?.viewCount ?? editingVideo.viewCount,
        publishedAt: meta?.publishedAt || editingVideo.publishedAt,
        categoryId,
        description,
        isFavorite,
        isWatchLater,
      });
      toast.success('Video updated');
      onClose();
      return;
    }

    const result = addVideo({
      videoId,
      title: title.trim() || meta?.title || `Video (${videoId})`,
      channelTitle: meta?.channelTitle,
      channelId: meta?.channelId,
      durationSeconds: meta?.durationSeconds,
      durationFormatted: meta?.durationFormatted,
      viewCount: meta?.viewCount,
      publishedAt: meta?.publishedAt,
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
      title={editingVideo ? t.modals.editVideoTitle : t.modals.addVideoTitle}
      subtitle="Works with regular YouTube links, youtu.be links, and video IDs."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            Video URL or ID *
          </label>
          <div className="flex gap-2">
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
              className="input-field flex-1 rounded-lg px-3 py-2 text-sm"
            />
            {resolvedApi.apiKey && extractedId && (
              <button
                type="button"
                disabled={fetching}
                onClick={() => void lookupVideoMeta(extractedId, true)}
                className="btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
                title="Sync official title, duration & stats from YouTube"
              >
                {fetching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-500" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Sync</span>
              </button>
            )}
          </div>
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
            className="relative overflow-hidden rounded-xl border aspect-video max-h-44 w-full"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <img
              src={getVideoThumbnailUrl(extractedId)}
              alt="Video thumbnail preview"
              className="h-full w-full object-cover"
            />
            {fetchedMeta?.durationFormatted && (
              <span className="font-mono-stats absolute right-2 bottom-2 rounded-md bg-black/85 px-1.5 py-0.5 text-[11px] font-medium text-white">
                {fetchedMeta.durationFormatted}
              </span>
            )}
          </div>
        )}

        {fetchedMeta && (
          <div
            className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-1.5 truncate">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                {fetchedMeta.channelTitle || 'YouTube'}
              </span>
            </span>
            <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
              {[
                fetchedMeta.viewCount !== undefined ? formatViewCount(fetchedMeta.viewCount) : null,
                fetchedMeta.publishedAt ? formatPublishedRelative(fetchedMeta.publishedAt) : null,
              ]
                .filter(Boolean)
                .join(' • ')}
            </span>
          </div>
        )}

        <div>
          <label className="mb-1.5 flex items-center justify-between text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            <span>Video Title {resolvedApi.apiKey && !editingVideo ? '(auto-filled or custom)' : '(optional)'}</span>
            {resolvedApi.apiKey && !editingVideo && (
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
            disabled={fetching}
            placeholder={
              resolvedApi.apiKey && !editingVideo
                ? 'Auto-fills when you paste a link...'
                : 'e.g., Quadratic Equations One Shot'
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
            disabled={fetching}
            selectAriaLabel="Video subject"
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
            disabled={fetching}
            placeholder="Key concepts or timestamps to revise..."
            className="input-field w-full rounded-lg px-3 py-2 text-[15px] resize-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={isFavorite}
              onChange={(e) => setIsFavorite(e.target.checked)}
              className="rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
            />
            Add to Favorites
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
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
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-500">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={fetching}
            className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={fetching}
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {fetching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {editingVideo ? t.common.saveChanges : t.modals.saveVideoBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}
