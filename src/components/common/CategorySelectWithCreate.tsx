import { Check, FolderPlus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { useLearning } from '../../context/LearningContext';
import type { CategoryAccent } from '../../types';
import { CATEGORY_ACCENT_OPTIONS } from '../../utils/categoryAccents';

const CREATE_OPTION_VALUE = '__create_new_category__';

interface CategorySelectWithCreateProps {
  value: string;
  onChange: (categoryId: string) => void;
  disabled?: boolean;
  variant?: 'form' | 'compact';
  prefixLabel?: string;
  selectAriaLabel?: string;
  selectId?: string;
  selectClassName?: string;
}

/**
 * Reusable Category selector with inline "+ Create new category" workflow.
 * Supports case-insensitive duplicate guarding, instant Workspace/IDB/Drive persistence,
 * and automatic selection of the newly created category.
 */
export function CategorySelectWithCreate({
  value,
  onChange,
  disabled = false,
  variant = 'form',
  prefixLabel = '',
  selectAriaLabel = 'Category',
  selectId,
  selectClassName = '',
}: CategorySelectWithCreateProps) {
  const { sortedCategories, addCategory } = useLearning();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [accent, setAccent] = useState<CategoryAccent>('emerald');
  const [inlineError, setInlineError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (creating) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [creating]);

  const handleSelectChange = (nextVal: string) => {
    if (nextVal === CREATE_OPTION_VALUE) {
      setInlineError('');
      setNewName('');
      setCreating(true);
      return;
    }
    onChange(nextVal);
  };

  const handleCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setInlineError('Enter a category name.');
      return;
    }

    const existing = sortedCategories.find(
      (cat) => cat.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      onChange(existing.id);
      setCreating(false);
      setNewName('');
      setInlineError('');
      toast.info(`Selected existing category "${existing.name}"`);
      return;
    }

    const created = addCategory({
      name: trimmed,
      icon: 'BookOpen',
      accent,
      description: '',
    });

    onChange(created.id);
    setCreating(false);
    setNewName('');
    setInlineError('');
    toast.success(`Created "${created.name}" and selected it`);
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleCreate();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setCreating(false);
      setInlineError('');
    }
  };

  const inlinePanel = (
    <div
      className={`rounded-xl border p-3 space-y-2.5 ${
        variant === 'compact'
          ? 'mt-2 w-full min-w-[260px] shadow-xl'
          : 'mt-2'
      }`}
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          <FolderPlus className="h-3.5 w-3.5 text-rose-500" />
          New Category
        </span>
        <button
          type="button"
          onClick={() => {
            setCreating(false);
            setInlineError('');
          }}
          aria-label="Cancel creating category"
          className="rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value);
            if (inlineError) setInlineError('');
          }}
          onKeyDown={handleInputKeyDown}
          placeholder="e.g., System Design, Rust..."
          className="input-field min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm"
        />
        <button
          type="button"
          onClick={handleCreate}
          className="btn-primary inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          Create
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Accent color
        </span>
        <div className="flex items-center gap-1.5">
          {CATEGORY_ACCENT_OPTIONS.map((opt) => (
            <button
              key={opt.name}
              type="button"
              onClick={() => setAccent(opt.name)}
              title={opt.label}
              aria-label={`Select ${opt.label} accent`}
              className={`h-4 w-4 rounded-full transition-transform cursor-pointer ${opt.dotColor} ${
                accent === opt.name
                  ? 'scale-115 ring-2 ring-offset-1 ring-zinc-900 dark:ring-white dark:ring-offset-zinc-900'
                  : 'opacity-65 hover:opacity-100'
              }`}
            />
          ))}
        </div>
      </div>

      {inlineError && <p className="text-[11px] text-rose-500">{inlineError}</p>}
    </div>
  );

  if (variant === 'compact') {
    return (
      <div className="relative inline-flex flex-col items-start">
        <div className="inline-flex items-center gap-1.5">
          <select
            id={selectId}
            value={value}
            onChange={(e) => handleSelectChange(e.target.value)}
            disabled={disabled}
            aria-label={selectAriaLabel}
            className={`input-field rounded-lg px-2.5 py-1.5 text-xs sm:text-[13px] ${selectClassName}`}
          >
            {sortedCategories.length === 0 && <option value="">Select category</option>}
            {sortedCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {prefixLabel ? `${prefixLabel}${cat.name}` : cat.name}
              </option>
            ))}
            <option value={CREATE_OPTION_VALUE}>+ Create new category...</option>
          </select>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setInlineError('');
              setCreating((prev) => !prev);
            }}
            title="Create new category"
            aria-label="Create new category inline"
            className="btn-secondary inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {creating && (
          <div className="z-40 sm:absolute sm:left-0 sm:top-full">{inlinePanel}</div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <select
          id={selectId}
          value={value}
          onChange={(e) => handleSelectChange(e.target.value)}
          disabled={disabled}
          aria-label={selectAriaLabel}
          className={`input-field min-w-0 flex-1 rounded-lg px-3 py-2 text-sm ${selectClassName}`}
        >
          {sortedCategories.length === 0 && <option value="">No categories available</option>}
          {sortedCategories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {prefixLabel ? `${prefixLabel}${cat.name}` : cat.name}
            </option>
          ))}
          <option value={CREATE_OPTION_VALUE}>+ Create new category...</option>
        </select>

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setInlineError('');
            setCreating((prev) => !prev);
          }}
          className="btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer disabled:opacity-50"
          title="Create a new category right here"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New</span>
        </button>
      </div>

      {creating && inlinePanel}
    </div>
  );
}
