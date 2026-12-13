import { motion } from 'framer-motion';
import {
  ArrowRight,
  FolderKanban,
  KeyRound,
  ListVideo,
  PlaySquare,
  Plus,
  Radio,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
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
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import type { Category, Playlist, Video } from '../types';

const SESSION_STRIP_DISMISSED_KEY = 'mlh_session_api_strip_dismissed';

function readSessionFlag(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function Dashboard() {
  const { authMode } = useAuth();
  const { t, tf } = useLanguage();
  const {
    data,
    sortedCategories,
    resolvedApi,
    tourOpen,
    tourJustCompleted,
    getCategoryById,
    getCategoryCounts,
    deleteCategory,
    deletePlaylist,
    togglePlaylistFavorite,
    deleteVideo,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
    updateSettings,
  } = useLearning();
  const [selectedCategoryChip, setSelectedCategoryChip] = useState('all');
  const [sessionStripDismissed, setSessionStripDismissed] = useState(() =>
    readSessionFlag(SESSION_STRIP_DISMISSED_KEY)
  );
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

  // Smart API Key Nudges (strictly hidden once personal key is saved or while AppTour is open)
  const completedTour = data.settings.onboarding.completedTour;
  const apiWelcomeDismissed = Boolean(data.settings.onboarding.apiWelcomeDismissed);
  const needsPersonalKey = resolvedApi.mode !== 'personal';

  const showPostTourWelcomeBanner =
    needsPersonalKey &&
    !tourOpen &&
    completedTour &&
    tourJustCompleted &&
    !apiWelcomeDismissed;

  const showFreshSessionReminderStrip =
    needsPersonalKey &&
    !tourOpen &&
    completedTour &&
    authMode === 'authenticated' &&
    !tourJustCompleted &&
    !sessionStripDismissed;

  const handleDismissWelcomeBanner = () => {
    try {
      window.sessionStorage.setItem(SESSION_STRIP_DISMISSED_KEY, '1');
    } catch {
      // Ignore
    }
    setSessionStripDismissed(true);
    updateSettings({
      onboarding: {
        ...data.settings.onboarding,
        apiWelcomeDismissed: true,
      },
    });
  };

  const handleDismissSessionStrip = () => {
    try {
      window.sessionStorage.setItem(SESSION_STRIP_DISMISSED_KEY, '1');
    } catch {
      // Ignore
    }
    setSessionStripDismissed(true);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-8 pb-10"
    >
      {/* Slim Dismissible Reminder Strip on Fresh Browser Open (Returning User Without Personal Key) */}
      {showFreshSessionReminderStrip && (
        <div
          data-testid="api-nudge-strip"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-2.5 text-sm"
          style={{
            borderColor: 'rgba(245, 158, 11, 0.35)',
            backgroundColor: 'rgba(245, 158, 11, 0.08)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="h-4 w-4 shrink-0 text-amber-500" />
            <span className="text-[15px] leading-snug">{t.home.apiStripText}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0 ml-auto">
            <Link
              to="/settings?tab=youtube-api"
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1 text-xs sm:text-sm font-semibold text-zinc-950 transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              {t.home.apiStripCta}
            </Link>
            <button
              type="button"
              onClick={handleDismissSessionStrip}
              aria-label={t.common.dismiss}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Minimal Greeting Strip (No duplicate Search box) */}
      <WelcomeSection />

      {/* Post-Tour Inline Welcome Banner Card (Distinct from Spotlight Tour) */}
      {showPostTourWelcomeBanner && (
        <div
          data-testid="api-nudge-welcome-card"
          className="surface-card relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border p-5 sm:p-6 shadow-sm"
          style={{
            borderColor: 'rgba(244, 63, 94, 0.35)',
            background:
              'radial-gradient(circle at 92% 20%, rgba(244, 63, 94, 0.10), transparent 52%), var(--bg-surface)',
          }}
        >
          <div className="flex items-start gap-3.5 pr-10 sm:pr-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-600/12 text-rose-500 border border-rose-500/25">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                {t.home.apiWelcomeTitle}
              </h2>
              <p className="text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {t.home.apiWelcomeBody}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/settings?tab=youtube-api"
              className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4" />
              {t.home.apiWelcomeCta}
            </Link>
            <button
              type="button"
              onClick={handleDismissWelcomeBanner}
              aria-label={t.common.dismiss}
              className="absolute right-3.5 top-3.5 sm:static inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* YouTube-Style Horizontal Curated Category Filter Chips */}
      {sortedCategories.length > 0 && (
        <CategoryChipsBar
          categories={sortedCategories}
          selectedCategoryId={selectedCategoryChip}
          onSelect={setSelectedCategoryChip}
          allLabel={t.home.allSubjects}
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
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    {t.home.savedPlaylists}
                  </h2>
                </div>
                <Link
                  to="/playlists"
                  className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {tf(t.home.viewAllCount, { count: data.playlists.length })}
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
                <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {t.home.mySubjectsTitle}
                </h2>
                <p className="text-[15px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t.home.mySubjectsDesc}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/categories"
                  className="btn-secondary rounded-lg px-3.5 py-2 text-sm font-medium"
                >
                  {t.home.manageAll}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategoryModalOpen(true);
                  }}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  {t.home.newSubject}
                </button>
              </div>
            </div>

            {sortedCategories.length === 0 ? (
              <EmptyState
                icon={FolderKanban}
                title={t.home.emptySubjectsTitle}
                description={t.home.emptySubjectsDesc}
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(null);
                      setCategoryModalOpen(true);
                    }}
                    className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    {t.home.createCategoryBtn}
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
              <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {t.home.yourChannels}
              </h2>
            </div>
            <Link
              to="/channels"
              className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.home.viewAll}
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
