import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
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
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { useAuth } from '../../context/AuthContext';

interface TourStepConfig {
  id: string;
  selector: string;
  fallbackSelector?: string;
  title: string;
  description: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}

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
  const { t, tf } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const tourSteps: TourStepConfig[] = [
    {
      id: 'welcome',
      selector: '[data-tour="welcome"]',
      title: t.tour.steps.welcome.title,
      description: t.tour.steps.welcome.description,
      hint: t.tour.steps.welcome.hint,
      icon: Sparkles,
    },
    {
      id: 'search',
      selector: '[data-tour="header-search"]',
      fallbackSelector: '[data-tour="mobile-search-trigger"]',
      title: t.tour.steps.search.title,
      description: t.tour.steps.search.description,
      hint: t.tour.steps.search.hint,
      icon: Search,
    },
    {
      id: 'add-actions',
      selector: '[data-tour="add-actions"]',
      title: t.tour.steps.addActions.title,
      description: t.tour.steps.addActions.description,
      hint: t.tour.steps.addActions.hint,
      icon: Plus,
    },
    {
      id: 'categories',
      selector: '[data-tour="categories"]',
      title: t.tour.steps.categories.title,
      description: t.tour.steps.categories.description,
      hint: t.tour.steps.categories.hint,
      icon: FolderKanban,
    },
    {
      id: 'sidebar-nav',
      selector: '[data-tour="sidebar-nav"]',
      fallbackSelector: '[data-tour="mobile-menu-trigger"]',
      title: t.tour.steps.sidebarNav.title,
      description: t.tour.steps.sidebarNav.description,
      hint: t.tour.steps.sidebarNav.hint,
      icon: PanelLeft,
    },
    {
      id: 'streaks-analytics',
      selector: '[data-tour="study-dashboard-link"]',
      fallbackSelector: '[data-tour="account-menu-trigger"]',
      title: t.tour.steps.streaksAnalytics.title,
      description: t.tour.steps.streaksAnalytics.description,
      hint: t.tour.steps.streaksAnalytics.hint,
      icon: Flame,
    },
    {
      id: 'sync-status',
      selector: '[data-tour="sync-status-pill"]',
      fallbackSelector: '[data-tour="account-menu-trigger"]',
      title:
        authMode === 'guest'
          ? t.tour.steps.syncStatusGuest.title
          : t.tour.steps.syncStatusAuth.title,
      description:
        authMode === 'guest'
          ? t.tour.steps.syncStatusGuest.description
          : t.tour.steps.syncStatusAuth.description,
      hint:
        authMode === 'guest'
          ? t.tour.steps.syncStatusGuest.hint
          : t.tour.steps.syncStatusAuth.hint,
      icon: authMode === 'guest' ? Compass : Cloud,
    },
    {
      id: 'settings',
      selector: '[data-tour="sidebar-settings"]',
      fallbackSelector: '[data-tour="account-menu-trigger"]',
      title: t.tour.steps.settings.title,
      description: t.tour.steps.settings.description,
      hint: t.tour.steps.settings.hint,
      icon: Settings2,
    },
  ];

  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const [measuredHeight, setMeasuredHeight] = useState(320);
  const popoverRef = useRef<HTMLDivElement>(null);

  const currentStep = tourSteps[stepIndex] ?? tourSteps[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === tourSteps.length - 1;

  // Reset step index and return to dashboard when tour opens
  useEffect(() => {
    if (!tourOpen) return;
    setStepIndex(0);
    if (location.pathname !== '/') {
      navigate('/');
    }
  }, [tourOpen, location.pathname, navigate]);

  const resolveVisibleTarget = useCallback((step: TourStepConfig): HTMLElement | null => {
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

    if (popoverRef.current) {
      const h = popoverRef.current.offsetHeight;
      if (h > 100) setMeasuredHeight(h);
    }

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
      setStepIndex((prev) => Math.min(prev + 1, tourSteps.length - 1));
    }
  }, [isLast, closeTour, tourSteps.length]);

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
  const popoverWidth = isMobile ? Math.min(viewport.width - 24, 390) : 420;
  const estimatedPopoverHeight = Math.max(300, measuredHeight);
  const margin = 12;

  const spotlight = targetRect
    ? {
        top: clamp(targetRect.top - padding, 0, Math.max(0, viewport.height - 20)),
        left: clamp(targetRect.left - padding, 0, Math.max(0, viewport.width - 20)),
        width: Math.min(targetRect.width + padding * 2, viewport.width),
        height: Math.min(targetRect.height + padding * 2, viewport.height),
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
        aria-label={`Product tour step ${stepIndex + 1} of ${tourSteps.length}: ${currentStep.title}`}
      >
        {/* Strong Backdrop Blur Scrim around the cutout while keeping spotlight target 100% sharp */}
        {!spotlight ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/78 backdrop-blur-md"
          />
        ) : (
          <>
            {/* Top blurred scrim */}
            <div
              className="fixed left-0 right-0 top-0 bg-black/78 backdrop-blur-md transition-all duration-200"
              style={{ height: Math.max(0, spotlight.top) }}
            />
            {/* Bottom blurred scrim */}
            <div
              className="fixed left-0 right-0 bottom-0 bg-black/78 backdrop-blur-md transition-all duration-200"
              style={{ top: Math.max(0, spotlight.top + spotlight.height) }}
            />
            {/* Left blurred scrim */}
            <div
              className="fixed left-0 bg-black/78 backdrop-blur-md transition-all duration-200"
              style={{
                top: Math.max(0, spotlight.top),
                height: Math.max(0, spotlight.height),
                width: Math.max(0, spotlight.left),
              }}
            />
            {/* Right blurred scrim */}
            <div
              className="fixed right-0 bg-black/78 backdrop-blur-md transition-all duration-200"
              style={{
                top: Math.max(0, spotlight.top),
                height: Math.max(0, spotlight.height),
                left: Math.max(0, spotlight.left + spotlight.width),
              }}
            />

            {/* Razor-sharp elevated focus ring around the active element */}
            <motion.div
              initial={false}
              animate={{
                top: spotlight.top,
                left: spotlight.left,
                width: spotlight.width,
                height: spotlight.height,
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="pointer-events-none fixed z-[82] rounded-xl ring-2 ring-white/95 shadow-[0_0_0_4px_rgba(244,63,94,0.38),0_0_28px_rgba(244,63,94,0.3)]"
            />
          </>
        )}

        {/* Tour Popover Card */}
        <motion.div
          ref={popoverRef}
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
          className="fixed z-[85] rounded-2xl border p-5 sm:p-6 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
                <StepIcon className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="font-mono text-xs font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tf(t.tour.stepOf, { current: stepIndex + 1, total: tourSteps.length })}
                  </span>
                  {authMode === 'guest' && currentStep.id === 'sync-status' && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-500">
                      {t.header.guestExplorer}
                    </span>
                  )}
                </div>
                <h3
                  className="text-lg font-bold tracking-tight leading-snug"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {currentStep.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSkip}
              className="rounded-lg p-1.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label={t.tour.skipTour}
              title={`${t.tour.skipTour} (Esc)`}
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          <p
            className="mt-3.5 text-[15px] sm:text-base leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {currentStep.description}
          </p>

          <p
            className="mt-3 flex items-center gap-1.5 text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            <Compass className="h-4 w-4 shrink-0 text-rose-500" />
            <span>{currentStep.hint}</span>
          </p>

          {/* Progress dots */}
          <div className="mt-4 flex items-center gap-1.5">
            {tourSteps.map((step, idx) => (
              <button
                key={step.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Go to step ${idx + 1}: ${step.title}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === stepIndex
                    ? 'w-6 bg-zinc-900 dark:bg-zinc-100'
                    : idx < stepIndex
                      ? 'w-2.5 bg-emerald-500/75'
                      : 'w-2 bg-zinc-300 dark:bg-zinc-700'
                }`}
              />
            ))}
          </div>

          {/* Actions */}
          <div
            className="mt-4 flex items-center justify-between border-t pt-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={handleSkip}
              className="text-sm font-medium transition-colors hover:underline cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              {t.tour.skipTour}
            </button>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t.tour.back}
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
              >
                {isLast ? (
                  <>
                    <Check className="h-4 w-4" />
                    {t.tour.finish}
                  </>
                ) : (
                  <>
                    {t.tour.next}
                    <ArrowRight className="h-4 w-4" />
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
