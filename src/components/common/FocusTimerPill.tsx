import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFocusTimer, type FocusPreset } from '../../context/FocusTimerContext';

const PRESETS: { value: FocusPreset; label: string }[] = [
  { value: 25, label: '25m Focus' },
  { value: 50, label: '50m Deep' },
  { value: 5, label: '5m Break' },
];

export function FocusTimerPill() {
  const { presetMinutes, running, formattedTime, toggleRunning, resetTimer, selectPreset } =
    useFocusTimer();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        title="Study Focus Timer"
        aria-label="Study Focus Timer"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
          running
            ? 'border-rose-500/40 bg-rose-500/12 text-rose-500'
            : 'btn-secondary'
        }`}
      >
        <Timer className={`h-3.5 w-3.5 ${running ? 'animate-pulse' : ''}`} />
        <span className="font-mono-stats">{formattedTime}</span>
      </button>

      {open && (
        <div
          className="surface-card absolute right-0 mt-2 w-60 rounded-xl p-3 shadow-2xl z-50 space-y-3"
          role="dialog"
          aria-label="Focus Timer Controls"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Focus Sprint Timer
            </span>
            <span className="font-mono-stats text-xs font-semibold text-rose-500">
              {formattedTime}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => selectPreset(p.value)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  presetMinutes === p.value
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'btn-secondary'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={toggleRunning}
              className="btn-primary flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {running ? 'Pause' : 'Start'}
            </button>
            <button
              type="button"
              onClick={resetTimer}
              title="Reset timer"
              aria-label="Reset timer"
              className="btn-secondary rounded-lg p-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
