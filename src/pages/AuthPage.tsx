import { motion } from 'framer-motion';
import {
  AlertCircle,
  Cloud,
  Compass,
  Loader2,
  Lock,
  LogIn,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayerByLayerShowcase } from '../components/auth/LayerByLayerShowcase';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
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

  const [pulseLoginCard, setPulseLoginCard] = useState(false);
  const loginPanelRef = useRef<HTMLElement>(null);
  const primarySignInBtnRef = useRef<HTMLButtonElement>(null);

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

  const handleHeaderSignInAction = () => {
    loginPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setPulseLoginCard(true);
    window.setTimeout(() => {
      primarySignInBtnRef.current?.focus();
    }, 220);
    window.setTimeout(() => {
      setPulseLoginCard(false);
    }, 1200);
  };

  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        backgroundImage: isDark
          ? 'radial-gradient(ellipse 60% 42% at 15% 0%, rgba(244, 63, 94, 0.11), transparent 62%), radial-gradient(ellipse 52% 40% at 88% 12%, rgba(139, 92, 246, 0.08), transparent 60%)'
          : 'radial-gradient(ellipse 60% 42% at 15% 0%, rgba(225, 29, 72, 0.06), transparent 62%), radial-gradient(ellipse 52% 40% at 88% 12%, rgba(99, 102, 241, 0.05), transparent 60%)',
      }}
    >
      {/* Static Zero-CPU Architectural Dot-Grid Texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage: isDark
            ? 'radial-gradient(rgba(255, 255, 255, 0.08) 1px, transparent 1px)'
            : 'radial-gradient(rgba(15, 23, 42, 0.08) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage: 'linear-gradient(180deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 75%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(180deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 75%, transparent 100%)',
        }}
      />

      {/* Full-Width Sticky Top Navbar */}
      <header
        className="sticky top-0 z-30 w-full backdrop-blur-xs"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 94%, transparent)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-8 lg:px-14 xl:px-16">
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
            <button
              type="button"
              onClick={handleHeaderSignInAction}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5 text-rose-500" />
              <span>{t.auth.navSignIn}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Full-Width Responsive Showcase + Vertically-Centered Sticky Login */}
      <main className="relative z-10 mx-auto w-full max-w-[1600px] flex-1 px-4 sm:px-8 lg:px-14 xl:px-16 py-8 sm:py-10 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 xl:gap-16 items-start">
          {/* Top-Left Hero Story */}
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24 }}
            className="lg:col-span-7 lg:col-start-1 lg:row-start-1 space-y-5"
          >
            <div
              className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs sm:text-[13px] font-medium"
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
              className="text-3xl sm:text-5xl xl:text-[3.4rem] font-bold tracking-tight leading-[1.08]"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.auth.heroHeadline}
            </h1>

            <p
              className="text-base sm:text-[17px] leading-relaxed max-w-2xl"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t.auth.heroMotive}
            </p>

            <div
              className="inline-flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm sm:text-[15px] leading-relaxed max-w-2xl"
              style={{
                borderColor: 'rgba(16, 185, 129, 0.28)',
                backgroundColor: 'rgba(16, 185, 129, 0.06)',
                color: 'var(--text-secondary)',
              }}
            >
              <Sparkles className="h-4.5 w-4.5 shrink-0 mt-0.5 text-emerald-500" />
              <span>{t.auth.freePromise}</span>
            </div>
          </motion.section>

          {/* Right Column: Vertically Centered Sticky Login Card */}
          <aside
            ref={loginPanelRef}
            data-testid="auth-login-panel"
            className="lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-16 lg:min-h-[calc(100vh-4rem)] lg:flex lg:flex-col lg:items-center lg:justify-center py-2 lg:py-6"
          >
            <div className="w-full max-w-[460px] flex flex-col items-center">
              {/* Flagship Login Card */}
              <motion.div
                data-testid="auth-login-card"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24 }}
                className={`surface-card w-full rounded-3xl p-6 sm:p-8 shadow-xl space-y-5 transition-shadow duration-300 ${
                  pulseLoginCard ? 'ring-2 ring-rose-500/80 shadow-[0_0_24px_rgba(244,63,94,0.2)]' : ''
                }`}
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  backgroundImage: isDark
                    ? 'radial-gradient(circle at 90% 8%, rgba(244, 63, 94, 0.10), transparent 52%)'
                    : 'radial-gradient(circle at 90% 8%, rgba(225, 29, 72, 0.05), transparent 52%)',
                }}
              >
                  <div className="space-y-1.5">
                    <h2
                      className="text-xl sm:text-2xl font-bold tracking-tight"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t.auth.loginCardTitle}
                    </h2>
                    <p
                      className="text-[15px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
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
                          className="flex items-center gap-2 rounded-2xl border p-1.5"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            borderColor: 'var(--border-strong)',
                          }}
                        >
                          <button
                            ref={primarySignInBtnRef}
                            type="button"
                            disabled={isAuthenticating}
                            onClick={() => void signInWithHint(lastAccount.email)}
                            className="btn-primary flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl px-4 py-3 text-left cursor-pointer disabled:opacity-60"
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
                            className="shrink-0 rounded-xl p-2.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 hover:text-rose-500 cursor-pointer disabled:opacity-50"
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
                        ref={primarySignInBtnRef}
                        type="button"
                        onClick={() => void signInWithAccountPicker()}
                        disabled={isAuthenticating}
                        className="btn-primary flex w-full items-center justify-center gap-2.5 rounded-xl px-5 py-3.5 text-[15px] font-semibold shadow-sm cursor-pointer disabled:opacity-60"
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
                        className="btn-secondary inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium cursor-pointer disabled:opacity-60"
                      >
                        <Compass className="h-4 w-4" />
                        {t.auth.continueAsGuest}
                      </button>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {t.auth.guestNote}
                      </p>
                    </div>
                  </div>

                  {/* Compact Privacy & Sync Guarantees */}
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
            </div>
          </aside>

          {/* Left Progressive Layer-by-Layer Learning Story */}
          <div className="lg:col-span-7 lg:col-start-1 lg:row-start-2">
            <LayerByLayerShowcase />
          </div>
        </div>
      </main>

      {/* Common Full-Width Bottom Footer (Strictly outside split columns at the very bottom) */}
      <footer
        data-testid="auth-footer"
        className="relative z-10 w-full border-t"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-canvas)',
        }}
      >
        <div
          className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 sm:px-8 lg:px-14 xl:px-16 py-6 text-xs sm:text-sm"
          style={{ color: 'var(--text-muted)' }}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-rose-600/90 text-white">
              <Play className="h-2.5 w-2.5 fill-current ml-0.5" />
            </div>
            <span>{t.auth.footerNote}</span>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <Link to="/privacy" className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
              {t.auth.privacyPolicy}
            </Link>
            <Link to="/terms" className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
              {t.auth.terms}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
