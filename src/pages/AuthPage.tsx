import { motion } from 'framer-motion';
import {
  AlertCircle,
  Cloud,
  Compass,
  Loader2,
  Lock,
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
      className="flex min-h-screen flex-col justify-between px-4 py-6 sm:px-8"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white shadow-xs">
            <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            My Learning Hub
          </span>
        </div>

        <div className="flex items-center gap-2">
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
      </header>

      {/* Main Centered Auth Card */}
      <main className="mx-auto my-10 w-full max-w-xl">
        <TiltSurface maxTilt={2} sheenOpacity={0.05} className="rounded-2xl">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="surface-card rounded-2xl p-7 sm:p-10 shadow-2xl space-y-7"
        >
          <div className="space-y-3 text-center">
            <div
              className="mx-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              {t.auth.badge}
            </div>

            <h1
              className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {t.auth.title}
            </h1>

            <p className="text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t.auth.subtitle}
            </p>
          </div>

          {/* 3 Compact Highlight Badges */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {highlights.map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                {label}
              </span>
            ))}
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

          {/* Actions */}
          <div className="space-y-3 pt-1">
            {lastAccount ? (
              <>
                {/* Returning User One-Click Quick Login Card */}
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
                  className="btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-medium cursor-pointer disabled:opacity-60"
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

            <div className="text-center space-y-1.5 pt-1">
              <button
                type="button"
                onClick={enterGuestMode}
                disabled={isAuthenticating}
                className="btn-secondary inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                <Compass className="h-4 w-4" />
                {t.auth.continueAsGuest}
              </button>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {t.auth.guestNote}
              </p>
            </div>
          </div>
        </motion.div>
        </TiltSurface>
      </main>

      {/* Public Legal Footer */}
      <footer
        className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 pt-4 text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>{t.auth.footerNote}</span>
        <div className="flex items-center gap-4">
          <Link to="/privacy" className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
            {t.auth.privacyPolicy}
          </Link>
          <Link to="/terms" className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
            {t.auth.terms}
          </Link>
        </div>
      </footer>
    </div>
  );
}
