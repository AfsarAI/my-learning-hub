import { Heart, ListVideo, PlaySquare, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CategoryChipsBar } from '../components/common/CategoryChipsBar';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { SearchInput } from '../components/common/SearchInput';
import { AddPlaylistModal } from '../components/playlists/AddPlaylistModal';
import { PlaylistCard } from '../components/playlists/PlaylistCard';
import { AddVideoModal } from '../components/videos/AddVideoModal';
import { VideoCard } from '../components/videos/VideoCard';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import type { Playlist, Video } from '../types';

export function FavoritesPage() {
  const {
    data,
    sortedCategories,
    resolvedApi,
    getCategoryById,
    togglePlaylistFavorite,
    deletePlaylist,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
    deleteVideo,
    syncMissingVideosMetadata,
  } = useLearning();
  const { t } = useLanguage();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState<Playlist | null>(null);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<Video | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const allFavPlaylists = useMemo(
    () => data.playlists.filter((p) => p.isFavorite),
    [data.playlists]
  );
  const allFavVideos = useMemo(
    () => data.videos.filter((v) => v.isFavorite),
    [data.videos]
  );

  const missingVideoMetadataCount = useMemo(
    () =>
      allFavVideos.filter(
        (v) => !v.durationFormatted || !v.channelTitle || !v.channelId || v.viewCount === undefined
      ).length,
    [allFavVideos]
  );

  const favPlaylists = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allFavPlaylists.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    });
  }, [allFavPlaylists, query, selectedCategory]);

  const favVideos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allFavVideos.filter((v) => {
      if (selectedCategory !== 'all' && v.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return v.title.toLowerCase().includes(q) || v.description.toLowerCase().includes(q);
    });
  }, [allFavVideos, query, selectedCategory]);

  const hasAnyFav = allFavPlaylists.length > 0 || allFavVideos.length > 0;
  const totalShown = favPlaylists.length + favVideos.length;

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
            {t.nav.favorites}
          </h1>
          <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Your top saved courses, lectures, and reference videos.
          </p>
        </div>

        {resolvedApi.available && missingVideoMetadataCount > 0 && (
          <button
            type="button"
            disabled={syncingAll}
            onClick={() => void handleSyncAll()}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin text-emerald-500' : ''}`} />
            {syncingAll ? 'Syncing...' : `Sync Metadata (${missingVideoMetadataCount})`}
          </button>
        )}
      </div>

      {hasAnyFav && (
        <div className="space-y-3">
          <CategoryChipsBar
            categories={sortedCategories}
            selectedCategoryId={selectedCategory}
            onSelect={setSelectedCategory}
            allCount={allFavPlaylists.length + allFavVideos.length}
            getCount={(catId) =>
              allFavPlaylists.filter((p) => p.categoryId === catId).length +
              allFavVideos.filter((v) => v.categoryId === catId).length
            }
            layoutId="favorites-cat-chip"
          />

          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search favorites..."
            className="max-w-md"
          />
        </div>
      )}

      {totalShown === 0 ? (
        <EmptyState
          icon={Heart}
          title={hasAnyFav ? 'No matching favorites' : 'No favorites yet'}
          description={
            hasAnyFav
              ? 'Try another search term or category chip.'
              : 'Click the heart icon on any playlist or video to bookmark it here for instant access.'
          }
        />
      ) : (
        <div className="space-y-8">
          {favPlaylists.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <ListVideo className="h-4 w-4 text-rose-500" />
                Favorite Playlists ({favPlaylists.length})
              </h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
                {favPlaylists.map((playlist) => (
                  <PlaylistCard
                    key={playlist.id}
                    playlist={playlist}
                    category={getCategoryById(playlist.categoryId)}
                    onToggleFavorite={togglePlaylistFavorite}
                    onEdit={(p) => setEditingPlaylist(p)}
                    onDelete={(p) => setDeletingPlaylist(p)}
                  />
                ))}
              </div>
            </section>
          )}

          {favVideos.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <PlaySquare className="h-4 w-4 text-emerald-500" />
                Favorite Videos ({favVideos.length})
              </h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
                {favVideos.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    category={getCategoryById(video.categoryId)}
                    onToggleFavorite={toggleVideoFavorite}
                    onToggleWatchLater={toggleVideoWatchLater}
                    onToggleCompleted={toggleVideoCompleted}
                    onEdit={(v) => setEditingVideo(v)}
                    onDelete={(v) => setDeletingVideo(v)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <AddPlaylistModal
        isOpen={editingPlaylist !== null}
        onClose={() => setEditingPlaylist(null)}
        editingPlaylist={editingPlaylist}
      />
      <AddVideoModal
        isOpen={editingVideo !== null}
        onClose={() => setEditingVideo(null)}
        editingVideo={editingVideo}
      />
      <ConfirmDialog
        isOpen={deletingPlaylist !== null}
        onClose={() => setDeletingPlaylist(null)}
        onConfirm={() => {
          if (deletingPlaylist) deletePlaylist(deletingPlaylist.id);
        }}
        title="Remove Playlist"
        message={deletingPlaylist ? `Remove "${deletingPlaylist.title}"?` : ''}
        confirmLabel="Remove"
      />
      <ConfirmDialog
        isOpen={deletingVideo !== null}
        onClose={() => setDeletingVideo(null)}
        onConfirm={() => {
          if (deletingVideo) deleteVideo(deletingVideo.id);
        }}
        title="Delete Video"
        message={deletingVideo ? `Delete "${deletingVideo.title}"?` : ''}
        confirmLabel="Delete"
      />
    </div>
  );
}
