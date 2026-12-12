import { motion } from 'framer-motion';
import { ArrowRight, FolderKanban, ListVideo, PlaySquare, Plus, Radio, Tv } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CategoryCard } from '../components/categories/CategoryCard';
import { CategoryModal } from '../components/categories/CategoryModal';
import { CategoryChipsBar } from '../components/common/CategoryChipsBar';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { ContinueLearning } from '../components/dashboard/ContinueLearning';
import { QuickAccess } from '../components/dashboard/QuickAccess';
import { WelcomeSection } from '../components/dashboard/WelcomeSection';
import { AddPlaylistModal } from '../components/playlists/AddPlaylistModal';
import { PlaylistCard } from '../components/playlists/PlaylistCard';
import { AddVideoModal } from '../components/videos/AddVideoModal';
import { VideoCard } from '../components/videos/VideoCard';
import { useLearning } from '../context/LearningContext';
import type { Category, Playlist, Video } from '../types';

export function Dashboard() {
  const {
    data,
    sortedCategories,
    getCategoryById,
    getCategoryCounts,
    deleteCategory,
    deletePlaylist,
    togglePlaylistFavorite,
    deleteVideo,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
  } = useLearning();
  const [selectedCategoryChip, setSelectedCategoryChip] = useState('all');
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState<Playlist | null>(null);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<Video | null>(null);

  const activeFilterCategory =
    selectedCategoryChip !== 'all' ? getCategoryById(selectedCategoryChip) : undefined;

  const filteredPlaylists = useMemo(
    () =>
      selectedCategoryChip === 'all'
        ? []
        : data.playlists.filter((p) => p.categoryId === selectedCategoryChip),
    [data.playlists, selectedCategoryChip]
  );

  const filteredVideos = useMemo(
    () =>
      selectedCategoryChip === 'all'
        ? []
        : data.videos.filter((v) => v.categoryId === selectedCategoryChip),
    [data.videos, selectedCategoryChip]
  );

  const visibleChannels = useMemo(
    () =>
      selectedCategoryChip === 'all'
        ? data.channels
        : data.channels.filter((c) => c.categoryId === selectedCategoryChip),
    [data.channels, selectedCategoryChip]
  );

  const recentSavedPlaylists = useMemo(
    () => data.playlists.slice(0, 6),
    [data.playlists]
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-8 pb-10"
    >
      {/* Minimal Greeting Strip (No duplicate Search box) */}
      <WelcomeSection />

      {/* YouTube-Style Horizontal Curated Category Filter Chips */}
      {sortedCategories.length > 0 && (
        <CategoryChipsBar
          categories={sortedCategories}
          selectedCategoryId={selectedCategoryChip}
          onSelect={setSelectedCategoryChip}
          allLabel="All Subjects"
          getCount={(catId) => getCategoryCounts(catId).total}
          layoutId="dashboard-cat-chip"
        />
      )}

      {/* Priority #1: Continue Learning AT THE VERY TOP */}
      <ContinueLearning categoryFilter={selectedCategoryChip} />

      {/* Priority #2: Focused Category Shelf or Saved Playlists + Learning Categories Grid */}
      {activeFilterCategory ? (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {activeFilterCategory.name} Library
              </h2>
              {activeFilterCategory.description && (
                <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {activeFilterCategory.description}
                </p>
              )}
            </div>
            <Link
              to={`/category/${activeFilterCategory.id}`}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium"
            >
              Open full shelf
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {filteredPlaylists.length === 0 && filteredVideos.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title={`No playlists or videos in ${activeFilterCategory.name} yet`}
              description="Add a playlist or video to this subject to build your distraction-free curriculum."
              action={
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlaylist(null);
                      setPlaylistModalOpen(true);
                    }}
                    className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <ListVideo className="h-3.5 w-3.5" />
                    Add Playlist
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVideo(null);
                      setVideoModalOpen(true);
                    }}
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Video
                  </button>
                </>
              }
            />
          ) : (
            <div className="space-y-7">
              {filteredPlaylists.length > 0 && (
                <div className="space-y-3.5">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    <ListVideo className="h-3.5 w-3.5 text-rose-500" />
                    Playlists ({filteredPlaylists.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
                    {filteredPlaylists.map((pl) => (
                      <PlaylistCard
                        key={pl.id}
                        playlist={pl}
                        category={activeFilterCategory}
                        onToggleFavorite={togglePlaylistFavorite}
                        onEdit={(p) => {
                          setEditingPlaylist(p);
                          setPlaylistModalOpen(true);
                        }}
                        onDelete={(p) => setDeletingPlaylist(p)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {filteredVideos.length > 0 && (
                <div className="space-y-3.5">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    <PlaySquare className="h-3.5 w-3.5 text-emerald-500" />
                    Videos ({filteredVideos.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
                    {filteredVideos.map((vid) => (
                      <VideoCard
                        key={vid.id}
                        video={vid}
                        category={activeFilterCategory}
                        onToggleFavorite={toggleVideoFavorite}
                        onToggleWatchLater={toggleVideoWatchLater}
                        onToggleCompleted={toggleVideoCompleted}
                        onEdit={(v) => {
                          setEditingVideo(v);
                          setVideoModalOpen(true);
                        }}
                        onDelete={(v) => setDeletingVideo(v)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-8">
          {/* Saved Playlists Showcase when user has playlists */}
          {recentSavedPlaylists.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ListVideo className="h-4.5 w-4.5 text-rose-500" />
                  <h2 className="text-base sm:text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Saved Playlists
                  </h2>
                </div>
                <Link
                  to="/playlists"
                  className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium hover:underline"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  View all ({data.playlists.length})
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
                {recentSavedPlaylists.map((pl) => (
                  <PlaylistCard
                    key={pl.id}
                    playlist={pl}
                    category={getCategoryById(pl.categoryId)}
                    onToggleFavorite={togglePlaylistFavorite}
                    onEdit={(p) => {
                      setEditingPlaylist(p);
                      setPlaylistModalOpen(true);
                    }}
                    onDelete={(p) => setDeletingPlaylist(p)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Learning Categories Grid */}
          <section data-tour="categories" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  My Learning Categories
                </h2>
                <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Focus on one subject at a time. Customize, accent, or reorder anytime.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/categories"
                  className="btn-secondary rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium"
                >
                  Manage all
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategoryModalOpen(true);
                  }}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Category
                </button>
              </div>
            </div>

            {sortedCategories.length === 0 ? (
              <EmptyState
                icon={FolderKanban}
                title="No learning categories yet"
                description="Create categories like Java & DSA, Python & Backend, or System Design to organize your saved playlists and videos."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(null);
                      setCategoryModalOpen(true);
                    }}
                    className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create First Category
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
                {sortedCategories.map((category, idx) => {
                  const counts = getCategoryCounts(category.id);
                  return (
                    <CategoryCard
                      key={category.id}
                      category={category}
                      index={idx}
                      playlistCount={counts.playlists}
                      videoCount={counts.videos}
                      channelCount={counts.channels}
                      totalItems={counts.totalItems}
                      completedItems={counts.completedItems}
                      completionPercent={counts.completionPercent}
                      onEdit={(cat) => {
                        setEditingCategory(cat);
                        setCategoryModalOpen(true);
                      }}
                      onDelete={(cat) => setDeletingCategory(cat)}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Your Channels Row (Positioned lower on Home; also always accessible in Sidebar) */}
      {visibleChannels.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Tv className="h-4.5 w-4.5 text-rose-500" />
              <h2 className="text-base sm:text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                Your Channels
              </h2>
            </div>
            <Link
              to="/channels"
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="no-scrollbar flex items-center gap-3.5 overflow-x-auto pb-1">
            {visibleChannels.map((ch) => (
              <Link
                key={ch.id}
                to={`/channel/${ch.id}`}
                className="surface-card-hover group flex w-40 shrink-0 flex-col items-center gap-2.5 rounded-2xl p-3.5 text-center"
              >
                <div
                  className="flex h-13 w-13 items-center justify-center overflow-hidden rounded-full border transition-transform duration-200 group-hover:scale-105"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  {ch.avatarUrl ? (
                    <img
                      src={ch.avatarUrl}
                      alt={ch.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Radio className="h-4 w-4 text-rose-500" />
                  )}
                </div>
                <div className="w-full min-w-0">
                  <p className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {ch.name}
                  </p>
                  <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                    {ch.handle || 'Open channel'}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <QuickAccess />

      <CategoryModal
        isOpen={categoryModalOpen}
        onClose={() => {
          setCategoryModalOpen(false);
          setEditingCategory(null);
        }}
        editingCategory={editingCategory}
      />

      <AddPlaylistModal
        isOpen={playlistModalOpen}
        onClose={() => {
          setPlaylistModalOpen(false);
          setEditingPlaylist(null);
        }}
        defaultCategoryId={activeFilterCategory?.id}
        editingPlaylist={editingPlaylist}
      />

      <AddVideoModal
        isOpen={videoModalOpen}
        onClose={() => {
          setVideoModalOpen(false);
          setEditingVideo(null);
        }}
        defaultCategoryId={activeFilterCategory?.id}
        editingVideo={editingVideo}
      />

      <ConfirmDialog
        isOpen={deletingCategory !== null}
        onClose={() => setDeletingCategory(null)}
        onConfirm={() => {
          if (deletingCategory) deleteCategory(deletingCategory.id);
        }}
        title="Delete Category"
        message={
          deletingCategory
            ? `Delete "${deletingCategory.name}" and all playlists, videos, and channels inside it? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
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
    </motion.div>
  );
}
