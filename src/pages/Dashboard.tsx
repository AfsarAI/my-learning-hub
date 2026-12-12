import { motion } from 'framer-motion';
import { FolderKanban, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CategoryCard } from '../components/categories/CategoryCard';
import { CategoryModal } from '../components/categories/CategoryModal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { ContinueLearning } from '../components/dashboard/ContinueLearning';
import { LearningProgressOverview } from '../components/dashboard/LearningProgressOverview';
import { QuickAccess } from '../components/dashboard/QuickAccess';
import { QuickSearch } from '../components/dashboard/QuickSearch';
import { StudyStreaksCard } from '../components/dashboard/StudyStreaksCard';
import { WelcomeSection } from '../components/dashboard/WelcomeSection';
import { AddPlaylistModal } from '../components/playlists/AddPlaylistModal';
import { AddVideoModal } from '../components/videos/AddVideoModal';
import { useLearning } from '../context/LearningContext';
import type { Category } from '../types';

export function Dashboard() {
  const { sortedCategories, getCategoryCounts, deleteCategory } = useLearning();
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-8 pb-10"
    >
      <WelcomeSection
        onOpenAddPlaylist={() => setPlaylistModalOpen(true)}
        onOpenAddVideo={() => setVideoModalOpen(true)}
      />

      <QuickSearch />

      <ContinueLearning />

      {/* My Learning Categories */}
      <section data-tour="categories" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              My Learning Categories
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Focus on one subject at a time. Customize, accent, or reorder anytime.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/categories"
              className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              Manage all
            </Link>
            <button
              type="button"
              onClick={() => {
                setEditingCategory(null);
                setCategoryModalOpen(true);
              }}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

      <div data-tour="streaks-analytics">
        <StudyStreaksCard />
      </div>

      <LearningProgressOverview />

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
        onClose={() => setPlaylistModalOpen(false)}
      />

      <AddVideoModal
        isOpen={videoModalOpen}
        onClose={() => setVideoModalOpen(false)}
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
    </motion.div>
  );
}
