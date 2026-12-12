import { Clock, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { SearchInput } from '../components/common/SearchInput';
import { AddVideoModal } from '../components/videos/AddVideoModal';
import { VideoCard } from '../components/videos/VideoCard';
import { useLearning } from '../context/LearningContext';
import type { Video } from '../types';

export function WatchLaterPage() {
  const {
    data,
    getCategoryById,
    deleteVideo,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
  } = useLearning();

  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<Video | null>(null);

  const watchLaterVideos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.videos
      .filter((v) => v.isWatchLater)
      .filter((v) => !q || v.title.toLowerCase().includes(q) || v.description.toLowerCase().includes(q))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [data.videos, query]);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Watch Later
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Videos you queued up for your next study session.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingVideo(null);
            setModalOpen(true);
          }}
          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Add Video
        </button>
      </div>

      {data.videos.some((v) => v.isWatchLater) && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search Watch Later..."
          className="max-w-md"
        />
      )}

      {watchLaterVideos.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="Your Watch Later queue is empty"
          description="Click the clock icon on any saved video to add it here for your next focused study session."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {watchLaterVideos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              category={getCategoryById(video.categoryId)}
              onToggleFavorite={toggleVideoFavorite}
              onToggleWatchLater={toggleVideoWatchLater}
              onToggleCompleted={toggleVideoCompleted}
              onEdit={(v) => {
                setEditingVideo(v);
                setModalOpen(true);
              }}
              onDelete={(v) => setDeletingVideo(v)}
            />
          ))}
        </div>
      )}

      <AddVideoModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingVideo(null);
        }}
        editingVideo={editingVideo}
      />

      <ConfirmDialog
        isOpen={deletingVideo !== null}
        onClose={() => setDeletingVideo(null)}
        onConfirm={() => {
          if (deletingVideo) deleteVideo(deletingVideo.id);
        }}
        title="Delete Video"
        message={deletingVideo ? `Delete "${deletingVideo.title}" from your Learning Hub?` : ''}
        confirmLabel="Delete"
      />
    </div>
  );
}
