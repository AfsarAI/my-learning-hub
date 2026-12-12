import { Heart, ListVideo, PlaySquare } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { SearchInput } from '../components/common/SearchInput';
import { AddPlaylistModal } from '../components/playlists/AddPlaylistModal';
import { PlaylistCard } from '../components/playlists/PlaylistCard';
import { AddVideoModal } from '../components/videos/AddVideoModal';
import { VideoCard } from '../components/videos/VideoCard';
import { useLearning } from '../context/LearningContext';
import type { Playlist, Video } from '../types';

export function FavoritesPage() {
  const {
    data,
    getCategoryById,
    togglePlaylistFavorite,
    deletePlaylist,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
    deleteVideo,
  } = useLearning();

  const [query, setQuery] = useState('');
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState<Playlist | null>(null);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<Video | null>(null);

  const favPlaylists = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.playlists.filter(
      (p) => p.isFavorite && (!q || p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
    );
  }, [data.playlists, query]);

  const favVideos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.videos.filter(
      (v) => v.isFavorite && (!q || v.title.toLowerCase().includes(q) || v.description.toLowerCase().includes(q))
    );
  }, [data.videos, query]);

  const hasAnyFav = data.playlists.some((p) => p.isFavorite) || data.videos.some((v) => v.isFavorite);
  const totalShown = favPlaylists.length + favVideos.length;

  return (
    <div className="space-y-6 pb-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Favorites
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
          Your highest-value courses, lectures, and reference videos.
        </p>
      </div>

      {hasAnyFav && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search favorites..."
          className="max-w-md"
        />
      )}

      {totalShown === 0 ? (
        <EmptyState
          icon={Heart}
          title={hasAnyFav ? 'No matching favorites' : 'No favorites yet'}
          description={
            hasAnyFav
              ? 'Try another search term.'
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
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
