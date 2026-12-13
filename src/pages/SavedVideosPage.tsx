import { PlaySquare, Plus, RefreshCw } from 'lucide-react';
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
import type { SortOption, Video } from '../types';

export function SavedVideosPage() {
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
  const [sortBy, setSortBy] = useState<SortOption>('recentAdded');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<Video | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const missingMetadataCount = useMemo(
    () =>
      data.videos.filter(
        (v) => !v.durationFormatted || !v.channelTitle || !v.channelId || v.viewCount === undefined
      ).length,
    [data.videos]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.videos.filter((v) => {
      if (selectedCategory !== 'all' && v.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        (v.channelTitle ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'recentAccessed') {
        const at = a.lastAccessedAt ? new Date(a.lastAccessedAt).getTime() : 0;
        const bt = b.lastAccessedAt ? new Date(b.lastAccessedAt).getTime() : 0;
        return bt - at;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [data.videos, query, selectedCategory, sortBy]);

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
            {t.nav.savedVideos}
          </h1>
          <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            <span className="font-mono-stats">{data.videos.length}</span> saved video{data.videos.length === 1 ? '' : 's'} ready to watch anytime.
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
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t.header.addVideo}
          </button>
        </div>
      </div>

      {data.videos.length > 0 && (
        <div className="space-y-3">
          <CategoryChipsBar
            categories={sortedCategories}
            selectedCategoryId={selectedCategory}
            onSelect={setSelectedCategory}
            allCount={data.videos.length}
            getCount={(catId) => data.videos.filter((v) => v.categoryId === catId).length}
            layoutId="videos-cat-chip"
          />

          <div className="flex flex-col sm:flex-row gap-2.5">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search saved videos by title, channel, or notes..."
              className="flex-1"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="input-field rounded-lg px-3 py-2 text-sm sm:w-44"
            >
              <option value="recentAdded">Recently added</option>
              <option value="recentAccessed">Recently opened</option>
              <option value="title">Title (A–Z)</option>
            </select>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={PlaySquare}
          title={data.videos.length === 0 ? 'No videos saved yet' : 'No matching videos'}
          description={
            data.videos.length === 0
              ? 'Save individual YouTube videos, Shorts, or lectures using their URL.'
              : 'Try adjusting your search query or category chip filter.'
          }
          action={
            data.videos.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setEditingVideo(null);
                  setModalOpen(true);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Video
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
          {filtered.map((video) => (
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
        message={deletingVideo ? `Delete "${deletingVideo.title}" from your saved videos?` : ''}
        confirmLabel="Delete"
      />
    </div>
  );
}
