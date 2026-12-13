import { Globe } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LANGUAGE_OPTIONS } from '../../i18n/translations';

interface LanguageSwitcherProps {
  variant?: 'pill' | 'dropdown' | 'cards';
  onSelectComplete?: () => void;
}

export function LanguageSwitcher({
  variant = 'pill',
  onSelectComplete,
}: LanguageSwitcherProps) {
  const { language, setLanguage, t } = useLanguage();

  if (variant === 'cards') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {LANGUAGE_OPTIONS.map((opt) => {
          const active = language === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => {
                setLanguage(opt.code);
                onSelectComplete?.();
              }}
              aria-pressed={active}
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all cursor-pointer ${
                active
                  ? 'border-rose-500/60 bg-rose-500/8 shadow-xs'
                  : 'hover:bg-black/3 dark:hover:bg-white/4'
              }`}
              style={active ? undefined : { borderColor: 'var(--border-subtle)' }}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${
                  active ? 'bg-rose-600 text-white border-rose-500' : ''
                }`}
                style={
                  active
                    ? undefined
                    : {
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                {opt.code === 'en' ? 'EN' : opt.code === 'hi' ? 'अ' : 'Hi'}
              </div>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {opt.label}
                </p>
                <p className="mt-0.5 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  {opt.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'dropdown') {
    return (
      <div className="px-2.5 py-2 space-y-1.5">
        <div
          className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          <Globe className="h-3 w-3" />
          <span>{t.common.language}</span>
        </div>
        <div
          className="grid grid-cols-3 gap-1 rounded-lg border p-0.5"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = language === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => {
                  setLanguage(opt.code);
                  onSelectComplete?.();
                }}
                aria-pressed={active}
                className={`rounded-md px-1.5 py-1 text-center text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'hover:bg-black/5 dark:hover:bg-white/8'
                }`}
                style={active ? undefined : { color: 'var(--text-secondary)' }}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="inline-flex items-center rounded-lg border p-0.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
      role="group"
      aria-label={t.common.language}
    >
      {LANGUAGE_OPTIONS.map((opt) => {
        const active = language === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => {
              setLanguage(opt.code);
              onSelectComplete?.();
            }}
            aria-pressed={active}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              active
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'hover:bg-black/5 dark:hover:bg-white/8'
            }`}
            style={active ? undefined : { color: 'var(--text-secondary)' }}
          >
            {opt.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
