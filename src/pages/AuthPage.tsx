import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Compass,
  Flame,
  FolderKanban,
  Loader2,
  Lock,
  MonitorPlay,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher';
import { TiltSurface } from '../components/common/TiltSurface';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthPage() {
  const {
    lastAccount,
    isGoogleConfigured,
    isConfigLoading,
    isAuthenticating,
    authError,
    needsConsentRetry,
    signInWithHint,
    signInWithAccountPicker,
    retrySignInWithConsent,
    forgetLastAccount,
    enterGuestMode,
  } = useAuth();
  const { data, updateSettings } = useLearning();
  const { t } = useLanguage();

  const featureCards = [
    {
      icon: MonitorPlay,
      title: t.auth.feature1Title,
      desc: t.auth.feature1Desc,
      iconClass: 'text-rose-500 bg-rose-500/12 border-rose-500/25',
    },
    {
      icon: FolderKanban,
      title: t.auth.feature2Title,
      desc: t.auth.feature2Desc,
      iconClass: 'text-sky-500 bg-sky-500/12 border-sky-500/25',
    },
    {
      icon: Flame,
      title: t.auth.feature3Title,
      desc: t.auth.feature3Desc,
      iconClass: 'text-amber-500 bg-amber-500/12 border-amber-500/25',
    },
    {
      icon: Cloud,
      title: t.auth.feature4Title,
      desc: t.auth.feature4Desc,
      iconClass: 'text-emerald-500 bg-emerald-500/12 border-emerald-500/25',
    },
  ];

  const comparisonRows = [
    { yt: t.auth.compareRow1Yt, mlh: t.auth.compareRow1Mlh },
    { yt: t.auth.compareRow2Yt, mlh: t.auth.compareRow2Mlh },
    { yt: t.auth.compareRow3Yt, mlh: t.auth.compareRow3Mlh },
    { yt: t.auth.compareRow4Yt, mlh: t.auth.compareRow4Mlh },
  ];

  const howItWorksSteps = [
    { num: '1', label: t.auth.step1Title },
    { num: '2', label: t.auth.step2Title },
    { num: '3', label: t.auth.step3Title },
  ];

  const highlights = [
    { icon: Sparkles, label: t.auth.highlightZero },
    { icon: Cloud, label: t.auth.highlightSync },
    { icon: Lock, label: t.auth.highlightPrivate },
  ];

  const isDark =
    data.settings.theme === 'dark' ||
    (data.settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const displayFirstName = lastAccount?.givenName || lastAccount?.name || 'Back';

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        backgroundImage:
          'radial-gradient(ellipse 65% 42% at 15% 0%, rgba(244, 63, 94, 0.08), transparent 60%), radial-gradient(ellipse 55% 40% at 88% 8%, rgba(16, 185, 129, 0.06), transparent 58%)',
      }}
    >
      {/* Clean Sticky Top Header */}
      <header
        className="sticky top-0 z-30 w-full backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 88%, transparent)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
            </div>
            <div className="flex flex-col leading-tight min-w-0">
              <span
                className="truncate text-sm sm:text-[15px] font-semibold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.common.appName}
              </span>
              <span
                className="hidden sm:block truncate text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.common.tagline}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="pill" />
            <button
              type="button"
              onClick={() => updateSettings({ theme: isDark ? 'light' : 'dark' })}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="btn-secondary rounded-lg p-2 cursor-pointer"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Flagship Split-Screen Product Showcase + Sticky Sign-In Panel */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-9 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-start">
          {/* Left Hero Header (Appears first on mobile & top-left on desktop) */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="lg:col-span-7 lg:col-start-1 lg:row-start-1 space-y-3.5"
          >
            <div
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>{t.auth.badge}</span>
            </div>

            <h1
              className="text-2xl sm:text-3xl lg:text-[40px] font-bold tracking-tight leading-[1.15]"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.auth.heroHeadline}
            </h1>

            <p
              className="text-[15px] sm:text-base leading-relaxed max-w-2xl"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.auth.heroMotive}
            </p>
          </motion.section>

          {/* Right Column: ALWAYS STICKY Login Panel on desktop, directly below Hero on mobile */}
          <aside
            data-testid="auth-login-panel"
            className="lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-24 lg:self-start space-y-4"
          >
            <TiltSurface maxTilt={1.5} sheenOpacity={0.04} className="rounded-2xl">
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className="surface-card rounded-2xl p-6 sm:p-7 shadow-xl space-y-5"
                style={{
                  borderColor: 'var(--border-strong)',
                  background:
                    'radial-gradient(circle at 90% 10%, rgba(244, 63, 94, 0.08), transparent 48%), var(--bg-surface)',
                }}
              >
                <div className="space-y-1.5">
                  <h2
                    className="text-xl font-bold tracking-tight"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {t.auth.loginCardTitle}
                  </h2>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {t.auth.loginCardSub}
                  </p>
                </div>

                {/* Missing Client ID Developer Callout */}
                {!isConfigLoading && !isGoogleConfigured && (
                  <div
                    className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3.5 text-xs leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <p className="font-semibold text-amber-500">{t.auth.oauthMissingTitle}</p>
                    <p className="mt-1">
                      Set <code className="font-mono-stats px-1 py-0.5 rounded bg-black/15 dark:bg-white/10">GOOGLE_CLIENT_ID</code> in Vercel Environment Variables (or <code className="font-mono-stats">VITE_GOOGLE_CLIENT_ID</code> in <code className="font-mono-stats">.env.local</code> for local dev). You can still explore everything immediately in Guest Mode below.
                    </p>
                  </div>
                )}

                {/* Error & Granular Drive Scope Retry Banner */}
                {authError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-500 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                    {needsConsentRetry && (
                      <button
                        type="button"
                        disabled={isAuthenticating}
                        onClick={() => void retrySignInWithConsent()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isAuthenticating ? 'animate-spin' : ''}`} />
                        Grant Google Drive Permission &amp; Retry
                      </button>
                    )}
                  </div>
                )}

                {/* Primary Sign-In & Guest Actions */}
                <div className="space-y-3">
                  {lastAccount ? (
                    <>
                      <div
                        className="flex items-center gap-2 rounded-xl border p-1.5"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-strong)',
                        }}
                      >
                        <button
                          type="button"
                          disabled={isAuthenticating}
                          onClick={() => void signInWithHint(lastAccount.email)}
                          className="btn-primary flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-left cursor-pointer disabled:opacity-60"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            {lastAccount.picture ? (
                              <img
                                src={lastAccount.picture}
                                alt={displayFirstName}
                                className="h-8 w-8 shrink-0 rounded-full object-cover border border-white/20"
                              />
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-500/20">
                                <User className="h-4 w-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold leading-tight">
                                {isAuthenticating
                                  ? t.auth.connecting
                                  : `${t.auth.continueAs} ${displayFirstName}`}
                              </p>
                              <p className="truncate text-[11px] opacity-75">{lastAccount.email}</p>
                            </div>
                          </div>

                          {isAuthenticating ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                          ) : (
                            <GoogleLogo />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={forgetLastAccount}
                          disabled={isAuthenticating}
                          title="Forget this account"
                          aria-label={`Forget saved account ${lastAccount.email}`}
                          className="shrink-0 rounded-lg p-2.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 hover:text-rose-500 cursor-pointer disabled:opacity-50"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => void signInWithAccountPicker()}
                        disabled={isAuthenticating}
                        className="btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium cursor-pointer disabled:opacity-60"
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>{t.auth.useAnotherAccount}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void signInWithAccountPicker()}
                      disabled={isAuthenticating}
                      className="btn-primary flex w-full items-center justify-center gap-2.5 rounded-xl px-5 py-3 text-sm font-semibold shadow-sm cursor-pointer disabled:opacity-60"
                    >
                      {isAuthenticating ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <GoogleLogo />
                      )}
                      <span>{isAuthenticating ? t.auth.connecting : t.auth.continueWithGoogle}</span>
                    </button>
                  )}

                  <div className="space-y-1.5 pt-0.5 text-center">
                    <button
                      type="button"
                      onClick={enterGuestMode}
                      disabled={isAuthenticating}
                      className="btn-secondary inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium cursor-pointer disabled:opacity-60"
                    >
                      <Compass className="h-4 w-4" />
                      {t.auth.continueAsGuest}
                    </button>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {t.auth.guestNote}
                    </p>
                  </div>
                </div>

                {/* Compact Privacy & Sync Guarantees inside Card */}
                <div
                  className="flex flex-wrap gap-1.5 pt-4 border-t"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {highlights.map(({ icon: Icon, label }) => (
                    <span
                      key={label}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Icon className="h-3 w-3 shrink-0 text-rose-500" />
                      {label}
                    </span>
                  ))}
                </div>
              </motion.div>
            </TiltSurface>

            {/* Legal & Zero-Tracking Footer right under Sticky Card */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>{t.auth.footerNote}</span>
              <div className="flex items-center gap-3.5 shrink-0">
                <Link to="/privacy" className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
                  {t.auth.privacyPolicy}
                </Link>
                <Link to="/terms" className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
                  {t.auth.terms}
                </Link>
              </div>
            </div>
          </aside>

          {/* Left Product Showcase Sections (Features 2x2, YouTube vs Hub Comparison, 3 Steps) */}
          <motion.div
            data-testid="auth-showcase"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: 0.04 }}
            className="lg:col-span-7 lg:col-start-1 lg:row-start-2 space-y-6"
          >
            {/* Section 2: Compact 2x2 Feature Cards */}
            <section className="space-y-3">
              <h2
                className="text-sm font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.auth.featuresTitle}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {featureCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.title}
                      className="surface-card rounded-2xl p-4 sm:p-5 space-y-2.5"
                    >
                      <div
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${card.iconClass}`}
                      >
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <h3
                        className="text-[15px] font-semibold leading-snug"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {card.title}
                      </h3>
                      <p
                        className="text-sm leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {card.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Section 3: Normal YouTube vs My Learning Hub Comparison */}
            <section className="surface-card rounded-2xl overflow-hidden">
              <div
                className="px-4 sm:px-5 py-3.5 border-b"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                <h2
                  className="text-base font-semibold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t.auth.compareTitle}
                </h2>
              </div>

              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {/* Column Headers */}
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 text-xs font-semibold uppercase tracking-wider"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div
                    className="flex items-center gap-1.5 px-4 sm:px-5 py-2.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <XCircle className="h-3.5 w-3.5 text-rose-500/80 shrink-0" />
                    <span>{t.auth.compareYtHeader}</span>
                  </div>
                  <div
                    className="hidden sm:flex items-center gap-1.5 px-5 py-2.5 border-l text-emerald-500"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'rgba(16, 185, 129, 0.06)',
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.auth.compareMlhHeader}</span>
                  </div>
                </div>

                {comparisonRows.map((row) => (
                  <div
                    key={row.mlh}
                    className="grid grid-cols-1 sm:grid-cols-2 text-sm"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div
                      className="flex items-start gap-2 px-4 sm:px-5 py-3"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500/70" />
                      <div>
                        <span className="block sm:hidden text-[10px] font-semibold uppercase tracking-wider opacity-75">
                          {t.auth.compareYtHeader}
                        </span>
                        <span>{row.yt}</span>
                      </div>
                    </div>
                    <div
                      className="flex items-start gap-2 px-4 sm:px-5 py-3 sm:border-l font-medium"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'rgba(16, 185, 129, 0.05)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                      <div>
                        <span className="block sm:hidden text-[10px] font-semibold uppercase tracking-wider text-emerald-500">
                          {t.auth.compareMlhHeader}
                        </span>
                        <span>{row.mlh}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Section 4: Compact 3-Step Strip */}
            <section className="space-y-3">
              <h2
                className="text-sm font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.auth.stepsTitle}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {howItWorksSteps.map((step) => (
                  <div
                    key={step.num}
                    className="surface-card flex items-start gap-3 rounded-xl p-4"
                  >
                    <span className="font-mono-stats flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white">
                      {step.num}
                    </span>
                    <p
                      className="text-sm font-medium leading-snug"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {step.label}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
