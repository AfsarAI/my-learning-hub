import { useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import type { Category, CategoryAccent, CategoryIconName } from '../../types';
import { CATEGORY_ACCENT_OPTIONS } from '../../utils/categoryAccents';
import { CATEGORY_ICON_OPTIONS, getCategoryIcon } from '../../utils/icons';
import { Modal } from '../common/Modal';

interface CategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingCategory?: Category | null;
}

export function CategoryModal({ isOpen, onClose, editingCategory }: CategoryModalProps) {
  const { addCategory, updateCategory } = useLearning();
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<CategoryIconName>('BookOpen');
  const [accent, setAccent] = useState<CategoryAccent>('emerald');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingCategory) {
      setName(editingCategory.name);
      setDescription(editingCategory.description);
      setIcon(editingCategory.icon);
      setAccent(editingCategory.accent ?? 'emerald');
    } else {
      setName('');
      setDescription('');
      setIcon('BookOpen');
      setAccent('emerald');
    }
    setError('');
  }, [isOpen, editingCategory]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t.categories.nameRequired);
      return;
    }

    if (editingCategory) {
      updateCategory(editingCategory.id, { name, description, icon, accent });
    } else {
      addCategory({ name, description, icon, accent });
    }
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingCategory ? t.categories.modalEditTitle : t.categories.modalCreateTitle}
      subtitle={t.categories.modalSubtitle}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.categories.nameLabel}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder={t.categories.namePlaceholder}
            autoFocus
            className="input-field w-full rounded-lg px-3 py-2 text-[15px]"
          />
          {error && <p className="mt-1 text-xs text-rose-500">{error}</p>}
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.categories.descLabel}
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder={t.categories.descPlaceholder}
            className="input-field w-full rounded-lg px-3 py-2 text-[15px] resize-none"
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.categories.accentLabel}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {CATEGORY_ACCENT_OPTIONS.map((option) => {
              const selected = accent === option.name;
              return (
                <button
                  key={option.name}
                  type="button"
                  onClick={() => setAccent(option.name)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'border-zinc-900 bg-zinc-900/8 text-zinc-950 dark:border-zinc-200 dark:bg-white/10 dark:text-zinc-50'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  style={
                    selected
                      ? undefined
                      : { borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }
                  }
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${option.dotColor}`} />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.categories.iconLabel}
          </label>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
            {CATEGORY_ICON_OPTIONS.map((option) => {
              const Icon = getCategoryIcon(option.name);
              const selected = icon === option.name;
              return (
                <button
                  key={option.name}
                  type="button"
                  onClick={() => setIcon(option.name)}
                  title={option.label}
                  aria-label={option.label}
                  className={`flex h-9 w-full items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'border-zinc-900 bg-zinc-900/8 text-zinc-950 dark:border-zinc-200 dark:bg-white/12 dark:text-zinc-50'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  style={
                    selected
                      ? undefined
                      : {
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            className="btn-primary rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            {editingCategory ? t.common.saveChanges : t.categories.modalCreateTitle}
          </button>
        </div>
      </form>
    </Modal>
  );
}
