import { FolderKanban, Plus } from 'lucide-react';
import { useState } from 'react';
import { CategoryCard } from '../components/categories/CategoryCard';
import { CategoryModal } from '../components/categories/CategoryModal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { useLearning } from '../context/LearningContext';
import type { Category } from '../types';

export function CategoriesPage() {
  const { sortedCategories, getCategoryCounts, deleteCategory, reorderCategory } = useLearning();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            All Learning Categories
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Create, edit, reorder, or customize accent tones for your study curriculum.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCategory(null);
            setModalOpen(true);
          }}
          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Category
        </button>
      </div>

      {sortedCategories.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No categories yet"
          description="Add your first learning category to start organizing your YouTube resources."
          action={
            <button
              type="button"
              onClick={() => {
                setEditingCategory(null);
                setModalOpen(true);
              }}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Category
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
          {sortedCategories.map((category, index) => {
            const counts = getCategoryCounts(category.id);
            return (
              <CategoryCard
                key={category.id}
                category={category}
                index={index}
                playlistCount={counts.playlists}
                videoCount={counts.videos}
                channelCount={counts.channels}
                totalItems={counts.totalItems}
                completedItems={counts.completedItems}
                completionPercent={counts.completionPercent}
                showReorder
                onMoveUp={index > 0 ? () => reorderCategory(category.id, 'up') : undefined}
                onMoveDown={
                  index < sortedCategories.length - 1
                    ? () => reorderCategory(category.id, 'down')
                    : undefined
                }
                onEdit={(cat) => {
                  setEditingCategory(cat);
                  setModalOpen(true);
                }}
                onDelete={(cat) => setDeletingCategory(cat)}
              />
            );
          })}
        </div>
      )}

      <CategoryModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingCategory(null);
        }}
        editingCategory={editingCategory}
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
            ? `Delete "${deletingCategory.name}" and all playlists, videos, and channels assigned to it?`
            : ''
        }
        confirmLabel="Delete"
      />
    </div>
  );
}
