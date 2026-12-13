import { Check, FolderPlus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '../../context/LanguageContext';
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
 * Automatically reveals inline creation inside forms when `categories.length === 0`.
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
  const { t } = useLanguage();
  const hasCategories = sortedCategories.length > 0;
  const autoOpenInline = variant === 'form' && !hasCategories;

  const [creating, setCreating] = useState(autoOpenInline);
  const [newName, setNewName] = useState('');
  const [accent, setAccent] = useState<CategoryAccent>('emerald');
  const [inlineError, setInlineError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (variant === 'form' && !hasCategories) {
      setCreating(true);
    }
  }, [variant, hasCategories]);

  useEffect(() => {
    if (creating && hasCategories) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [creating, hasCategories]);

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
      setInlineError(t.categories.nameRequired);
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
      toast.info(`Selected existing subject "${existing.name}"`);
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
    toast.success(`Created "${created.name}"`);
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleCreate();
    } else if (e.key === 'Escape' && hasCategories) {
      e.preventDefault();
      e.stopPropagation();
      setCreating(false);
      setInlineError('');
    }
  };

  const inlinePanel = (
    <div
      className={`rounded-xl border p-3.5 space-y-3 ${
        variant === 'compact'
          ? 'mt-2 w-full min-w-[280px] shadow-xl'
          : !hasCategories
            ? ''
            : 'mt-2'
      }`}
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-sm font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          <FolderPlus className="h-4 w-4 text-rose-500" />
          {!hasCategories ? t.categories.createInlineHeader : t.categories.modalCreateTitle}
        </span>
        {hasCategories && (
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
            <X className="h-4 w-4" />
          </button>
        )}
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
          placeholder={t.categories.namePlaceholder}
          className="input-field min-w-0 flex-1 rounded-lg px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={handleCreate}
          className="btn-primary inline-flex shrink-0 items-center gap-1 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          {t.common.create}
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {t.categories.accentLabel}
        </span>
        <div className="flex items-center gap-1.5">
          {CATEGORY_ACCENT_OPTIONS.map((opt) => (
            <button
              key={opt.name}
              type="button"
              onClick={() => setAccent(opt.name)}
              title={opt.label}
              aria-label={`Select ${opt.label} accent`}
              className={`h-4.5 w-4.5 rounded-full transition-transform cursor-pointer ${opt.dotColor} ${
                accent === opt.name
                  ? 'scale-115 ring-2 ring-offset-1 ring-zinc-900 dark:ring-white dark:ring-offset-zinc-900'
                  : 'opacity-65 hover:opacity-100'
              }`}
            />
          ))}
        </div>
      </div>

      {inlineError && <p className="text-xs text-rose-500">{inlineError}</p>}
    </div>
  );

  if (variant === 'compact') {
    return (
      <div className="relative inline-flex flex-col items-start">
        {!hasCategories ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setInlineError('');
              setCreating((prev) => !prev);
            }}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg border border-dashed px-3 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
          >
            <FolderPlus className="h-3.5 w-3.5 text-rose-500" />
            <span>{t.categories.createInlineHeader}</span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-1.5">
            <select
              id={selectId}
              value={value}
              onChange={(e) => handleSelectChange(e.target.value)}
              disabled={disabled}
              aria-label={selectAriaLabel}
              className={`input-field rounded-lg px-2.5 py-1.5 text-xs sm:text-sm ${selectClassName}`}
            >
              {sortedCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {prefixLabel ? `${prefixLabel}${cat.name}` : cat.name}
                </option>
              ))}
              <option value={CREATE_OPTION_VALUE}>{t.categories.createNewOption}</option>
            </select>

            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setInlineError('');
                setCreating((prev) => !prev);
              }}
              title={t.categories.modalCreateTitle}
              aria-label="Create new category inline"
              className="btn-secondary inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {creating && (
          <div className="z-40 sm:absolute sm:left-0 sm:top-full">{inlinePanel}</div>
        )}
      </div>
    );
  }

  if (!hasCategories) {
    return <div>{inlinePanel}</div>;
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
          {sortedCategories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {prefixLabel ? `${prefixLabel}${cat.name}` : cat.name}
            </option>
          ))}
          <option value={CREATE_OPTION_VALUE}>{t.categories.createNewOption}</option>
        </select>

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setInlineError('');
            setCreating((prev) => !prev);
          }}
          className="btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-50"
          title={t.categories.modalCreateTitle}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New</span>
        </button>
      </div>

      {creating && inlinePanel}
    </div>
  );
}
