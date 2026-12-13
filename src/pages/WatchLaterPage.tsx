import { Clock, Plus, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CategoryChipsBar } from '../components/common/CategoryChipsBar';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { SearchInput } from '../components/common/SearchInput';
import { AddVideoModal } from '../components/videos/AddVideoModal';
import { VideoCard } from '../components/videos/VideoCard';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import type { Video } from '../types';

export function WatchLaterPage() {
  const {
    data,
    sortedCategories,
    resolvedApi,
    getCategoryById,
    deleteVideo,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
    syncMissingVideosMetadata,
  } = useLearning();
  const { t } = useLanguage();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<Video | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const allWatchLater = useMemo(
    () => data.videos.filter((v) => v.isWatchLater),
    [data.videos]
  );

  const missingMetadataCount = useMemo(
    () =>
      allWatchLater.filter(
        (v) => !v.durationFormatted || !v.channelTitle || !v.channelId || v.viewCount === undefined
      ).length,
    [allWatchLater]
  );

  const watchLaterVideos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allWatchLater
      .filter((v) => {
        if (selectedCategory !== 'all' && v.categoryId !== selectedCategory) return false;
        if (!q) return true;
        return (
          v.title.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          (v.channelTitle ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [allWatchLater, query, selectedCategory]);

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      await syncMissingVideosMetadata();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to sync video metadata.');
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {t.nav.watchLater}
          </h1>
          <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Videos you saved for your next study session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resolvedApi.available && missingMetadataCount > 0 && (
            <button
              type="button"
              disabled={syncingAll}
              onClick={() => void handleSyncAll()}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin text-emerald-500' : ''}`} />
              {syncingAll ? 'Syncing...' : `Sync Metadata (${missingMetadataCount})`}
            </button>
          )}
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
      </div>

      {allWatchLater.length > 0 && (
        <div className="space-y-3">
          <CategoryChipsBar
            categories={sortedCategories}
            selectedCategoryId={selectedCategory}
            onSelect={setSelectedCategory}
            allCount={allWatchLater.length}
            getCount={(catId) => allWatchLater.filter((v) => v.categoryId === catId).length}
            layoutId="watch-later-cat-chip"
          />

          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search Watch Later..."
            className="max-w-md"
          />
        </div>
      )}

      {watchLaterVideos.length === 0 ? (
        <EmptyState
          icon={Clock}
          title={allWatchLater.length === 0 ? 'Your Watch Later queue is empty' : 'No matching queued videos'}
          description={
            allWatchLater.length === 0
              ? 'Click the clock icon on any saved video (or in Channel Explorer) to add it here for your next study sprint.'
              : 'Try adjusting your search query or category chip.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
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
