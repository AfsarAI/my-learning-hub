import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  FolderKanban,
  Flame,
  PanelLeft,
  Plus,
  Search,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { useLearning } from '../../context/LearningContext';
import { useAuth } from '../../context/AuthContext';

interface TourStep {
  id: string;
  selector: string;
  fallbackSelector?: string;
  title: string;
  description: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    selector: '[data-tour="welcome"]',
    title: 'Welcome to My Learning Hub',
    description:
      'Your distraction-free YouTube study workspace. Zero algorithmic feeds, zero Shorts, and zero unrelated recommendations — only content you intentionally curate.',
    hint: 'Step 1 of 7 • Use Left/Right arrows or Esc anytime',
    icon: Sparkles,
  },
  {
    id: 'search',
    selector: '[data-tour="header-search"]',
    fallbackSelector: '[data-tour="mobile-search-trigger"]',
    title: 'Unified YouTube & Library Search',
    description:
      'Type right in the top YouTube-style search bar to filter your saved courses for free, or switch to live YouTube Search in-app. Press Ctrl/Cmd + K anytime for quick jump commands.',
    hint: 'Shortcut: Ctrl/Cmd + K from anywhere',
    icon: Search,
  },
  {
    id: 'add-actions',
    selector: '[data-tour="add-actions"]',
    title: 'Add Playlists, Videos & Channels',
    description:
      'Use + Add in the top bar to sync a full playlist, save an individual video, or follow an educational channel — even creating new categories inline as you save.',
    hint: 'Supports youtube.com, youtu.be & @handles',
    icon: Plus,
  },
  {
    id: 'categories',
    selector: '[data-tour="categories"]',
    title: 'Organize Into Learning Categories',
    description:
      'Group your courses into dedicated subjects like Java & DSA, Python, or System Design. Create, customize icons, reorder, or remove categories whenever you want.',
    hint: 'Click any card to enter its curated shelf',
    icon: FolderKanban,
  },
  {
    id: 'sidebar-nav',
    selector: '[data-tour="sidebar-nav"]',
    fallbackSelector: '[data-tour="mobile-menu-trigger"]',
    title: 'Sidebar Channels & Study Views',
    description:
      'Use the top-left menu button to collapse into a compact YouTube mini-rail, jump straight into saved Channels, or collapse and expand your Learning Categories.',
    hint: 'Collapsible rail on desktop • Drawer on mobile',
    icon: PanelLeft,
  },
  {
    id: 'streaks-analytics',
    selector: '[data-tour="account-menu-trigger"]',
    title: 'Study Dashboard & Streaks',
    description:
      'Open your User Profile menu (or Library in the sidebar) to view Study Dashboard — tracking real study hours, daily streaks, 20-week consistency heatmaps, and course charts.',
    hint: '100% real data from lessons you watch & complete',
    icon: Flame,
  },
  {
    id: 'sync-settings',
    selector: '[data-tour="sync-settings"]',
    fallbackSelector: '[data-tour="account-menu-trigger"]',
    title: 'Appearance, Cloud Sync & BYOK Settings',
    description:
      'Signed-in accounts sync automatically to your private Google Drive App Data folder. Open Settings from the sidebar or profile menu to customize Light/Dark theme or add your YouTube API v3 key (BYOK).',
    hint: 'Clean tabbed Settings with sticky Save Changes bar',
    icon: Settings2,
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function AppTour() {
  const { tourOpen, closeTour } = useLearning();
  const { authMode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });

  const currentStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Reset step index and return to dashboard when tour opens
  useEffect(() => {
    if (!tourOpen) return;
    setStepIndex(0);
    if (location.pathname !== '/') {
      navigate('/');
    }
  }, [tourOpen, location.pathname, navigate]);

  const resolveVisibleTarget = useCallback((step: TourStep): HTMLElement | null => {
    const candidates = [step.selector, step.fallbackSelector].filter(Boolean) as string[];
    for (const sel of candidates) {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return el;
      }
    }
    return null;
  }, []);

  const measureCurrentTarget = useCallback(() => {
    if (!tourOpen) return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });

    const el = resolveVisibleTarget(currentStep);
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [tourOpen, currentStep, resolveVisibleTarget]);

  // Scroll target smoothly into view whenever step changes
  useLayoutEffect(() => {
    if (!tourOpen) return;
    const el = resolveVisibleTarget(currentStep);
    if (el) {
      const rect = el.getBoundingClientRect();
      const outOfView =
        rect.top < 72 || rect.bottom > window.innerHeight - 96;
      if (outOfView) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }

    measureCurrentTarget();
    const t1 = window.setTimeout(measureCurrentTarget, 120);
    const t2 = window.setTimeout(measureCurrentTarget, 340);

    window.addEventListener('resize', measureCurrentTarget);
    window.addEventListener('scroll', measureCurrentTarget, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measureCurrentTarget);
      window.removeEventListener('scroll', measureCurrentTarget, true);
    };
  }, [tourOpen, stepIndex, currentStep, resolveVisibleTarget, measureCurrentTarget, location.pathname]);

  const handleNext = useCallback(() => {
    if (isLast) {
      closeTour(true);
    } else {
      setStepIndex((prev) => Math.min(prev + 1, TOUR_STEPS.length - 1));
    }
  }, [isLast, closeTour]);

  const handleBack = useCallback(() => {
    setStepIndex((prev) => Math.max(prev - 1, 0));
  }, []);

  const handleSkip = useCallback(() => {
    closeTour(true);
  }, [closeTour]);

  // Keyboard navigation while tour is open
  useEffect(() => {
    if (!tourOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourOpen, handleNext, handleBack, handleSkip]);

  if (!tourOpen) return null;

  const isMobile = viewport.width < 640;
  const padding = 8;
  const popoverWidth = isMobile ? Math.min(viewport.width - 24, 360) : 376;
  const estimatedPopoverHeight = 268;
  const margin = 12;

  const spotlight = targetRect
    ? {
        top: clamp(targetRect.top - padding, margin / 2, viewport.height - 20),
        left: clamp(targetRect.left - padding, margin / 2, viewport.width - 20),
        width: Math.min(targetRect.width + padding * 2, viewport.width - margin),
        height: Math.min(targetRect.height + padding * 2, viewport.height - margin),
      }
    : null;

  // Compute safe popover coordinates clamped inside viewport
  let popoverTop = clamp((viewport.height - estimatedPopoverHeight) / 2, margin, viewport.height - estimatedPopoverHeight - margin);
  let popoverLeft = clamp((viewport.width - popoverWidth) / 2, margin, viewport.width - popoverWidth - margin);

  if (spotlight) {
    if (isMobile) {
      const spaceBelow = viewport.height - (spotlight.top + spotlight.height + 12);
      const spaceAbove = spotlight.top - 12;
      if (spaceBelow >= estimatedPopoverHeight) {
        popoverTop = spotlight.top + spotlight.height + 12;
      } else if (spaceAbove >= estimatedPopoverHeight) {
        popoverTop = spotlight.top - estimatedPopoverHeight - 12;
      } else {
        popoverTop = viewport.height - estimatedPopoverHeight - margin;
      }
      popoverLeft = clamp((viewport.width - popoverWidth) / 2, margin, viewport.width - popoverWidth - margin);
    } else {
      const spaceBelow = viewport.height - (spotlight.top + spotlight.height + 14);
      const spaceAbove = spotlight.top - 14;
      const spaceRight = viewport.width - (spotlight.left + spotlight.width + 16);
      const spaceLeft = spotlight.left - 16;

      if (spaceBelow >= estimatedPopoverHeight) {
        popoverTop = spotlight.top + spotlight.height + 14;
        popoverLeft = clamp(spotlight.left, margin, viewport.width - popoverWidth - margin);
      } else if (spaceAbove >= estimatedPopoverHeight) {
        popoverTop = spotlight.top - estimatedPopoverHeight - 14;
        popoverLeft = clamp(spotlight.left, margin, viewport.width - popoverWidth - margin);
      } else if (spaceRight >= popoverWidth) {
        popoverLeft = spotlight.left + spotlight.width + 16;
        popoverTop = clamp(spotlight.top, margin, viewport.height - estimatedPopoverHeight - margin);
      } else if (spaceLeft >= popoverWidth) {
        popoverLeft = spotlight.left - popoverWidth - 16;
        popoverTop = clamp(spotlight.top, margin, viewport.height - estimatedPopoverHeight - margin);
      } else {
        popoverTop = clamp(viewport.height - estimatedPopoverHeight - 24, margin, viewport.height - estimatedPopoverHeight - margin);
        popoverLeft = clamp((viewport.width - popoverWidth) / 2, margin, viewport.width - popoverWidth - margin);
      }
    }
  }

  popoverTop = clamp(popoverTop, margin, Math.max(margin, viewport.height - estimatedPopoverHeight - margin));
  popoverLeft = clamp(popoverLeft, margin, Math.max(margin, viewport.width - popoverWidth - margin));

  const StepIcon = currentStep.icon;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[80]"
        role="dialog"
        aria-modal="true"
        aria-label={`Product tour step ${stepIndex + 1} of ${TOUR_STEPS.length}: ${currentStep.title}`}
      >
        {/* Backdrop click closes/skips only on explicit backdrop or keep modal focused */}
        {!spotlight && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
          />
        )}

        {/* Spotlight cutout using huge box-shadow so target remains razor sharp */}
        {spotlight && (
          <motion.div
            initial={false}
            animate={{
              top: spotlight.top,
              left: spotlight.left,
              width: spotlight.width,
              height: spotlight.height,
            }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="pointer-events-none fixed rounded-xl ring-2 ring-white/80 dark:ring-zinc-100"
            style={{
              boxShadow: '0 0 0 9999px rgba(4, 4, 8, 0.72)',
            }}
          />
        )}

        {/* Click blocker layer outside spotlight & popover */}
        <div
          className="fixed inset-0"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              // Keep focus inside tour instead of accidental dismissal
            }
          }}
        />

        {/* Tour Popover Card */}
        <motion.div
          key={currentStep.id}
          initial={{ opacity: 0, scale: 0.96, y: 6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 6 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          style={{
            top: popoverTop,
            left: popoverLeft,
            width: popoverWidth,
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-strong)',
          }}
          className="fixed z-[85] rounded-2xl border p-5 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
                <StepIcon className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="font-mono text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Step {stepIndex + 1} / {TOUR_STEPS.length}
                  </span>
                  {authMode === 'guest' && stepIndex === TOUR_STEPS.length - 1 && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-500">
                      Guest Mode
                    </span>
                  )}
                </div>
                <h3
                  className="text-sm font-semibold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {currentStep.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSkip}
              className="rounded-lg p-1.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Skip tour"
              title="Skip tour (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p
            className="mt-3 text-[13px] leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {currentStep.description}
          </p>

          <p
            className="mt-2.5 flex items-center gap-1.5 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>{currentStep.hint}</span>
          </p>

          {/* Progress dots */}
          <div className="mt-4 flex items-center gap-1.5">
            {TOUR_STEPS.map((step, idx) => (
              <button
                key={step.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Go to step ${idx + 1}: ${step.title}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-5 bg-zinc-900 dark:bg-zinc-100'
                    : idx < stepIndex
                      ? 'w-2 bg-emerald-500/70'
                      : 'w-1.5 bg-zinc-300 dark:bg-zinc-700'
                }`}
              />
            ))}
          </div>

          {/* Actions */}
          <div
            className="mt-4 flex items-center justify-between border-t pt-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={handleSkip}
              className="text-xs font-medium transition-colors hover:underline"
              style={{ color: 'var(--text-muted)' }}
            >
              Skip Tour
            </button>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {isLast ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Finish
                  </>
                ) : (
                  <>
                    Next
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
