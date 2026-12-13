import { motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  KeyRound,
  MousePointerClick,
  Play,
  PlayCircle,
  Search,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  YOUTUBE_SETUP_VIDEO_FALLBACK_URL,
  YOUTUBE_SETUP_VIDEO_URL,
} from '../../config/youtubeGuideConfig';
import { useLanguage } from '../../context/LanguageContext';
import { extractVideoId } from '../../utils/youtubeUrlParser';

// Detect real GIF/image assets under /public/guides/ at build/dev time with zero 404 console noise
const GUIDE_ASSET_MODULES = import.meta.glob('/public/guides/step-*.{gif,png,webp,jpg,jpeg}');

function getBundledGuideImageUrl(stepNumber: 1 | 2 | 3 | 4): string | null {
  const prefix = `/public/guides/step-${stepNumber}.`;
  for (const path of Object.keys(GUIDE_ASSET_MODULES)) {
    if (path.startsWith(prefix)) {
      return path.replace(/^\/public/, '');
    }
  }
  return null;
}

function StepMiniWalkthrough({ step }: { step: 1 | 2 | 3 | 4 }) {
  if (step === 1) {
    return (
      <div
        className="relative overflow-hidden rounded-xl border p-3.5 select-none"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Mock Google Cloud Bar */}
        <div className="flex items-center justify-between border-b pb-2 mb-3 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
            Google Cloud Console
          </div>
          <span className="rounded px-1.5 py-0.5 text-[10px] bg-blue-500/12 text-blue-500 font-medium">
            New Project
          </span>
        </div>

        <div className="space-y-2.5">
          <div
            className="rounded-lg border px-3 py-2 text-xs font-medium flex items-center justify-between"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
          >
            <span>My Study Hub</span>
            <motion.span
              animate={{ opacity: [1, 0, 1] }}
              transition={{ duration: 0.9, repeat: Infinity }}
              className="inline-block h-3.5 w-0.5 bg-blue-500"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Free • No card needed
            </span>
            <motion.div
              animate={{ scale: [1, 0.94, 1.03, 1] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              className="relative inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm"
            >
              <span>Create</span>
              <motion.span
                animate={{ scale: [1, 1.45, 1], opacity: [0.85, 0, 0.85] }}
                transition={{ duration: 2.2, repeat: Infinity }}
                className="absolute -inset-1 rounded-lg border-2 border-blue-400 pointer-events-none"
              />
              <MousePointerClick className="h-3.5 w-3.5" />
            </motion.div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 2) {
    return (
      <div
        className="relative overflow-hidden rounded-xl border p-3.5 select-none"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 mb-3 text-xs"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-secondary)' }}
        >
          <Search className="h-3.5 w-3.5 text-blue-500" />
          <span>YouTube Data API v3</span>
        </div>

        <div
          className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-rose-600 text-white">
              <Play className="h-3.5 w-3.5 fill-current" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                YouTube Data API v3
              </p>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                10,000 free units/day
              </p>
            </div>
          </div>

          <motion.div
            animate={{ scale: [1, 0.94, 1.04, 1] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className="relative inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <span>Enable</span>
            <MousePointerClick className="h-3 w-3" />
          </motion.div>
        </div>
      </div>
    );
  }

  if (step === 3) {
    return (
      <div
        className="relative overflow-hidden rounded-xl border p-3.5 select-none space-y-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            APIs &amp; Services → Credentials
          </span>
          <motion.span
            animate={{ scale: [1, 0.95, 1.03, 1] }}
            transition={{ duration: 2.4, repeat: Infinity }}
            className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            + Create Credentials
          </motion.span>
        </div>

        <div
          className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <span className="font-mono-stats truncate text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
            AIzaSyB7x9K...m2Qp
          </span>
          <motion.span
            animate={{ backgroundColor: ['rgba(16,185,129,0.14)', 'rgba(16,185,129,0.28)', 'rgba(16,185,129,0.14)'] }}
            transition={{ duration: 2, repeat: Infinity }}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-emerald-500"
          >
            <Copy className="h-3 w-3" />
            Copy
          </motion.span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative overflow-hidden rounded-xl border p-3.5 select-none space-y-2.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex items-center gap-2">
        <div
          className="flex-1 rounded-lg border px-2.5 py-1.5 font-mono-stats text-xs truncate"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
        >
          AIzaSyB7x9K...m2Qp
        </div>
        <motion.div
          animate={{ scale: [1, 0.95, 1.03, 1] }}
          transition={{ duration: 2.2, repeat: Infinity }}
          className="shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
        >
          Test Key
        </motion.div>
      </div>

      <motion.div
        animate={{ opacity: [0.75, 1, 0.75] }}
        transition={{ duration: 2, repeat: Infinity }}
        className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-500 font-medium"
      >
        <span className="inline-flex items-center gap-1.5">
          <Check className="h-3.5 w-3.5" />
          Key Valid — Unlimited Ready!
        </span>
        <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
          Save Changes
        </span>
      </motion.div>
    </div>
  );
}

function StepVisualPanel({ step, caption }: { step: 1 | 2 | 3 | 4; caption: string }) {
  const [imgError, setImgError] = useState(false);
  const bundledUrl = getBundledGuideImageUrl(step);

  return (
    <div className="mt-3 space-y-1.5">
      {bundledUrl && !imgError ? (
        <img
          src={bundledUrl}
          alt={caption}
          onError={() => setImgError(true)}
          className="w-full max-h-48 rounded-xl border object-cover"
          style={{ borderColor: 'var(--border-subtle)' }}
        />
      ) : (
        <StepMiniWalkthrough step={step} />
      )}
      <p className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
        <Sparkles className="h-3 w-3 shrink-0 text-amber-500" />
        <span>{caption}</span>
      </p>
    </div>
  );
}

interface YouTubeApiGuideProps {
  guideOpen: boolean;
  onToggleGuide: () => void;
}

export function YouTubeApiGuide({ guideOpen, onToggleGuide }: YouTubeApiGuideProps) {
  const { t } = useLanguage();

  const configuredVideoUrl = YOUTUBE_SETUP_VIDEO_URL.trim();
  const configuredVideoId = configuredVideoUrl ? extractVideoId(configuredVideoUrl) : null;

  const steps = [
    {
      num: 1 as const,
      title: t.settings.ytSteps.step1Title,
      desc: t.settings.ytSteps.step1Desc,
      href: 'https://console.cloud.google.com/projectcreate',
      btnLabel: t.settings.ytSteps.step1Btn,
      caption: t.settings.ytSteps.step1VisualCaption,
    },
    {
      num: 2 as const,
      title: t.settings.ytSteps.step2Title,
      desc: t.settings.ytSteps.step2Desc,
      href: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
      btnLabel: t.settings.ytSteps.step2Btn,
      caption: t.settings.ytSteps.step2VisualCaption,
    },
    {
      num: 3 as const,
      title: t.settings.ytSteps.step3Title,
      desc: t.settings.ytSteps.step3Desc,
      href: 'https://console.cloud.google.com/apis/credentials',
      btnLabel: t.settings.ytSteps.step3Btn,
      caption: t.settings.ytSteps.step3VisualCaption,
    },
    {
      num: 4 as const,
      title: t.settings.ytSteps.step4Title,
      desc: t.settings.ytSteps.step4Desc,
      href: null,
      btnLabel: null,
      caption: t.settings.ytSteps.step4VisualCaption,
    },
  ];

  return (
    <div className="space-y-4">
      {/* 2-Minute Video Tutorial Card */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border p-4 sm:p-5"
        style={{
          borderColor: 'var(--border-strong)',
          background:
            'radial-gradient(circle at 95% 20%, rgba(244, 63, 94, 0.12), transparent 55%), var(--bg-canvas)',
        }}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-600/15 text-rose-500 border border-rose-500/25">
            <PlayCircle className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              {t.settings.ytGuideVideoTitle}
            </h3>
            <p className="mt-0.5 text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t.settings.ytGuideVideoSubtitle}
            </p>
          </div>
        </div>

        {configuredVideoId ? (
          <Link
            to={`/watch/external-video/${configuredVideoId}`}
            state={{ title: '2-Minute YouTube API Key Setup Guide' }}
            className="btn-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
          >
            <Play className="h-4 w-4 fill-current" />
            {t.settings.ytGuideVideoBtn}
          </Link>
        ) : (
          <a
            href={configuredVideoUrl || YOUTUBE_SETUP_VIDEO_FALLBACK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
          >
            <Play className="h-4 w-4 fill-current" />
            {t.settings.ytGuideVideoBtn}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {/* 4-Step Setup Guide (Open by default when no personal key is set) */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <button
          type="button"
          onClick={onToggleGuide}
          aria-expanded={guideOpen}
          className="flex w-full items-center justify-between gap-3 px-4 sm:px-5 py-4 text-left text-base font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          style={{ color: 'var(--text-primary)' }}
        >
          <span className="flex items-center gap-2.5">
            <KeyRound className="h-4.5 w-4.5 text-rose-500 shrink-0" />
            <span>{t.settings.ytGuideToggleTitle}</span>
          </span>
          {guideOpen ? (
            <ChevronUp className="h-5 w-5 shrink-0" />
          ) : (
            <ChevronDown className="h-5 w-5 shrink-0" />
          )}
        </button>

        {guideOpen && (
          <div
            className="grid gap-4 border-t p-4 sm:p-5 md:grid-cols-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {steps.map((step) => (
              <div
                key={step.num}
                className="flex flex-col justify-between rounded-xl border p-4 space-y-3"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white">
                      {step.num}
                    </span>
                    <h4
                      className="text-base font-semibold leading-snug"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {step.title}
                    </h4>
                  </div>

                  <p
                    className="text-[15px] leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {step.desc}
                  </p>
                </div>

                <div>
                  <StepVisualPanel step={step.num} caption={step.caption} />

                  {step.href && step.btnLabel && (
                    <a
                      href={step.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold"
                    >
                      <span>{step.btnLabel}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
