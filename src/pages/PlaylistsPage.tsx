import { ListPlus, ListVideo } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryChipsBar } from '../components/common/CategoryChipsBar';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { SearchInput } from '../components/common/SearchInput';
import { AddPlaylistModal } from '../components/playlists/AddPlaylistModal';
import { PlaylistCard } from '../components/playlists/PlaylistCard';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import type { Playlist, SortOption } from '../types';

export function PlaylistsPage() {
  const {
    data,
    sortedCategories,
    getCategoryById,
    deletePlaylist,
    togglePlaylistFavorite,
  } = useLearning();
  const { t } = useLanguage();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState<SortOption>('recentAdded');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState<Playlist | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.playlists.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.channelTitle ?? '').toLowerCase().includes(q)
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
  }, [data.playlists, query, selectedCategory, sortBy]);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {t.nav.myPlaylists}
          </h1>
          <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            <span className="font-mono-stats">{data.playlists.length}</span> saved playlist{data.playlists.length === 1 ? '' : 's'} organized for calm, focused study.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingPlaylist(null);
            setModalOpen(true);
          }}
          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
        >
          <ListPlus className="h-4 w-4" />
          {t.header.addPlaylist}
        </button>
      </div>

      {data.playlists.length > 0 && (
        <div className="space-y-3">
          <CategoryChipsBar
            categories={sortedCategories}
            selectedCategoryId={selectedCategory}
            onSelect={setSelectedCategory}
            allCount={data.playlists.length}
            getCount={(catId) => data.playlists.filter((p) => p.categoryId === catId).length}
            layoutId="playlists-cat-chip"
          />

          <div className="flex flex-col sm:flex-row gap-2.5">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search saved playlists by title, channel, or notes..."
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
          icon={ListVideo}
          title={data.playlists.length === 0 ? 'No playlists saved yet' : 'No matching playlists'}
          description={
            data.playlists.length === 0
              ? 'Add any YouTube playlist URL to sync its full video list and watch distraction-free.'
              : 'Try adjusting your search query or category chip filter.'
          }
          action={
            data.playlists.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setEditingPlaylist(null);
                  setModalOpen(true);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <ListPlus className="h-3.5 w-3.5" />
                Add First Playlist
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
          {filtered.map((playlist) => (
            <PlaylistCard
              key={playlist.id}
              playlist={playlist}
              category={getCategoryById(playlist.categoryId)}
              onToggleFavorite={togglePlaylistFavorite}
              onEdit={(p) => {
                setEditingPlaylist(p);
                setModalOpen(true);
              }}
              onDelete={(p) => setDeletingPlaylist(p)}
            />
          ))}
        </div>
      )}

      <AddPlaylistModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingPlaylist(null);
        }}
        editingPlaylist={editingPlaylist}
      />

      <ConfirmDialog
        isOpen={deletingPlaylist !== null}
        onClose={() => setDeletingPlaylist(null)}
        onConfirm={() => {
          if (deletingPlaylist) deletePlaylist(deletingPlaylist.id);
        }}
        title="Remove Playlist"
        message={deletingPlaylist ? `Remove "${deletingPlaylist.title}" from your saved playlists?` : ''}
        confirmLabel="Remove"
      />
    </div>
  );
}
