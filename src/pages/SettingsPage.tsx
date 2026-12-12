import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Download,
  ExternalLink,
  Info,
  KeyRound,
  Keyboard,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { SyncStatusPill } from '../components/common/SyncStatusPill';
import { useAuth } from '../context/AuthContext';
import { useLearning, useSyncStatus } from '../context/LearningContext';
import { testYouTubeApiKey } from '../services/youtubeApiService';
import type {
  LearningHubData,
  SyncIntervalMinutes,
  SyncMode,
  ThemeMode,
} from '../types';
import { exportDataAsJson, parseImportFile } from '../utils/exportImport';
import { formatRelativeTime } from '../utils/format';

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Moon }[] = [
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
];

export function SettingsPage() {
  const {
    authMode,
    user,
    isAuthenticating,
    needsConsentRetry,
    signInWithGoogle,
    retrySignInWithConsent,
    revokeDriveAccess,
    exitGuestMode,
    signOut,
  } = useAuth();
  const {
    data,
    firstName,
    resolvedApi,
    openTour,
    setShortcutsOpen,
    updateSettings,
    importAllData,
    resetAllData,
  } = useLearning();
  const { syncStatus, lastSyncedAt, hasPendingChanges, syncNow } = useSyncStatus();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [displayNameDraft, setDisplayNameDraft] = useState(data.settings.displayName ?? '');
  const [apiKeyDraft, setApiKeyDraft] = useState(data.settings.youtubeApiKey);
  const [guideOpen, setGuideOpen] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [pendingImport, setPendingImport] = useState<LearningHubData | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);

  useEffect(() => {
    setDisplayNameDraft(data.settings.displayName ?? '');
    setApiKeyDraft(data.settings.youtubeApiKey);
  }, [data.settings.displayName, data.settings.youtubeApiKey]);

  const workspaceBytes = new Blob([JSON.stringify(data)]).size;
  const workspaceKb = (workspaceBytes / 1024).toFixed(1);

  const handleSaveProfileName = () => {
    const trimmed = displayNameDraft.trim();
    updateSettings({ displayName: trimmed || undefined });
    toast.success(trimmed ? `Greeting updated to "${trimmed}"` : 'Greeting reset to account default');
  };

  const handleExport = () => {
    exportDataAsJson(data);
    toast.success('Backup exported as JSON');
    setStatusMessage({ type: 'success', text: 'Backup exported as JSON file.' });
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const result = await parseImportFile(file);
    if (!result.valid || !result.data) {
      toast.error(result.error ?? 'Invalid backup JSON file');
      setStatusMessage({
        type: 'error',
        text: result.error ?? 'Could not import backup file.',
      });
      return;
    }

    setPendingImport(result.data);
  };

  const handleSaveApiKey = () => {
    const trimmed = apiKeyDraft.trim();
    setKeyTestResult(null);
    updateSettings({ youtubeApiKey: trimmed });
    if (trimmed) {
      toast.success(
        authMode === 'authenticated' && data.settings.syncApiKeyToDrive
          ? 'API key saved & queued for private Drive sync'
          : 'YouTube Data API v3 key saved locally'
      );
      setStatusMessage({
        type: 'success',
        text: 'YouTube Data API v3 key saved.',
      });
    } else {
      toast.info('Local API key cleared');
      setStatusMessage({
        type: 'success',
        text: 'Personal YouTube Data API v3 key cleared.',
      });
    }
  };

  const handleTestApiKey = async () => {
    const candidate = apiKeyDraft.trim() || resolvedApi.apiKey;
    if (!candidate) {
      toast.error('Enter an API key above before testing.');
      return;
    }
    setTestingKey(true);
    setKeyTestResult(null);
    try {
      const result = await testYouTubeApiKey(candidate);
      setKeyTestResult(result);
      if (result.ok) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } finally {
      setTestingKey(false);
    }
  };

  return (
    <div className="space-y-6 pb-10 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Settings
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
          Manage your profile, Google Drive cloud sync, BYOK YouTube API setup, and backups.
        </p>
      </div>

      {statusMessage && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            statusMessage.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Account & Profile */}
      <section className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {user?.picture ? (
              <img
                src={user.picture}
                alt={firstName}
                className="h-10 w-10 rounded-full object-cover border"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            ) : (
              <div
                className="flex h-10 w-10 items-center justify-center rounded-full border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-muted)',
                }}
              >
                <User className="h-4 w-4" />
              </div>
            )}
            <div>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {authMode === 'guest' ? 'Guest Explore Session' : user?.name || firstName}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {authMode === 'guest'
                  ? 'Sign in with Google to persist & sync your workspace permanently.'
                  : user?.email}
              </p>
            </div>
          </div>

          {authMode === 'guest' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isAuthenticating}
                onClick={() => void signInWithGoogle()}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in with Google
              </button>
              <button
                type="button"
                onClick={exitGuestMode}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium hover:text-rose-500 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Exit Guest Mode
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={signOut}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium hover:text-rose-500 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          )}
        </div>

        <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <label
            htmlFor="display-name-input"
            className="mb-1.5 block text-xs font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            Dashboard Display Name (Greeting)
          </label>
          <div className="flex flex-col sm:flex-row gap-2 max-w-md">
            <input
              id="display-name-input"
              name="displayName"
              type="text"
              value={displayNameDraft}
              onChange={(e) => setDisplayNameDraft(e.target.value)}
              placeholder={authMode === 'guest' ? 'Guest' : user?.given_name || 'Your first name'}
              className="input-field flex-1 rounded-lg px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={handleSaveProfileName}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Save Name
            </button>
          </div>
        </div>
      </section>

      {/* Google Drive Cloud Sync */}
      <section className="surface-card rounded-xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Google Drive Sync &amp; Local Cache
            </h2>
          </div>
          <SyncStatusPill />
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {authMode === 'authenticated'
            ? 'Your workspace is mirrored locally in per-user IndexedDB for instant offline access and synced automatically to your private Google Drive appDataFolder (my-learning-hub-workspace.json).'
            : 'In Guest Mode, changes stay temporarily in sessionStorage for this browser tab. Sign in with Google to unlock permanent IndexedDB + private Google Drive sync across devices.'}
        </p>

        {authMode === 'authenticated' && (
          <div className="space-y-4 pt-1">
            {/* Cloud Sync Mode Selector */}
            <div className="space-y-2 border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Cloud Sync Mode
              </span>
              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    {
                      value: 'auto',
                      title: 'Auto-sync on changes',
                      desc: 'Recommended • Silent background push after edits',
                    },
                    {
                      value: 'manual',
                      title: 'Manual sync only',
                      desc: 'Syncs on login & when clicking Sync Now',
                    },
                    {
                      value: 'interval',
                      title: 'Periodic background check',
                      desc: 'Quietly checks for pending changes on a schedule',
                    },
                  ] as { value: SyncMode; title: string; desc: string }[]
                ).map((opt) => {
                  const active = data.settings.syncMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateSettings({ syncMode: opt.value })}
                      className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-zinc-900 bg-zinc-900/5 dark:border-zinc-100 dark:bg-white/8'
                          : 'hover:bg-black/3 dark:hover:bg-white/4'
                      }`}
                      style={active ? undefined : { borderColor: 'var(--border-subtle)' }}
                    >
                      <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {opt.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {data.settings.syncMode === 'interval' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Check interval:
                  </span>
                  {([1, 5, 15] as SyncIntervalMinutes[]).map((mins) => {
                    const active = data.settings.syncIntervalMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => updateSettings({ syncIntervalMinutes: mins })}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                            : 'btn-secondary'
                        }`}
                      >
                        Every {mins} min
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {hasPendingChanges && data.settings.syncMode !== 'auto'
                  ? 'Local edits queued — click Sync Now when ready'
                  : lastSyncedAt
                    ? `Last synced ${formatRelativeTime(lastSyncedAt)}`
                    : 'Awaiting first cloud sync'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {needsConsentRetry && (
                  <button
                    type="button"
                    disabled={isAuthenticating}
                    onClick={() => void retrySignInWithConsent()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isAuthenticating ? 'animate-spin' : ''}`} />
                    Grant Drive Permission
                  </button>
                )}
                <button
                  type="button"
                  disabled={syncStatus === 'syncing' || isAuthenticating}
                  onClick={() => void syncNow()}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Appearance */}
      <section className="surface-card rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          Appearance &amp; Preferences
        </h2>

        <div className="space-y-2">
          <span className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Theme
          </span>
          <div className="grid grid-cols-3 gap-2.5 max-w-sm">
            {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
              const active = data.settings.theme === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => updateSettings({ theme: value })}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                      : 'btn-secondary'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 pt-2">
          <div>
            <label
              htmlFor="default-landing-select"
              className="mb-1.5 block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Default Landing Page
            </label>
            <select
              id="default-landing-select"
              value={data.settings.defaultLandingPage}
              onChange={(e) => updateSettings({ defaultLandingPage: e.target.value })}
              className="input-field w-full rounded-lg px-3 py-2 text-sm"
            >
              <option value="/">Dashboard</option>
              <option value="/categories">All Categories</option>
              <option value="/playlists">My Playlists</option>
              <option value="/videos">Saved Videos</option>
              <option value="/watch-later">Watch Later</option>
              <option value="/favorites">Favorites</option>
            </select>
          </div>

          <div className="flex flex-col justify-end gap-2.5 pb-1">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={data.settings.sidebarCollapsed}
                onChange={(e) => updateSettings({ sidebarCollapsed: e.target.checked })}
                className="rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
              />
              Collapse sidebar by default
            </label>

            <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={data.settings.playerPreferences.showRelatedFromCategory}
                onChange={(e) =>
                  updateSettings({
                    playerPreferences: {
                      ...data.settings.playerPreferences,
                      showRelatedFromCategory: e.target.checked,
                    },
                  })
                }
                className="rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
              />
              Show saved items from same category next to player
            </label>

            <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={data.settings.playerPreferences.autoplay}
                onChange={(e) =>
                  updateSettings({
                    playerPreferences: {
                      ...data.settings.playerPreferences,
                      autoplay: e.target.checked,
                    },
                  })
                }
                className="rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
              />
              Autoplay embedded videos on open (off by default)
            </label>

            <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={data.settings.playerPreferences.ambientMode ?? true}
                onChange={(e) =>
                  updateSettings({
                    playerPreferences: {
                      ...data.settings.playerPreferences,
                      ambientMode: e.target.checked,
                    },
                  })
                }
                className="rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
              />
              Cinema Ambient Mode glow behind video player
            </label>
          </div>
        </div>
      </section>

      {/* YouTube Data API v3 (BYOK) */}
      <section className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              YouTube Data API v3 (Bring Your Own Key)
            </h2>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              resolvedApi.source === 'none'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                resolvedApi.source === 'none' ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            {resolvedApi.source === 'settings'
              ? 'Active (Personal BYOK)'
              : resolvedApi.source === 'env'
                ? 'Active (.env fallback)'
                : 'Not configured'}
          </span>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          External YouTube search and standard embedded playback work with <strong>0 API quota</strong>. Adding your own free Google Cloud YouTube Data API v3 key unlocks in-app search and full playlist video sync—keeping this platform 100% free while giving your account its own <strong>10,000 free daily quota units</strong> from Google.
        </p>

        {/* Collapsible 4-Step Setup Guide */}
        <div
          className="rounded-xl border overflow-hidden"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <button
            type="button"
            onClick={() => setGuideOpen((prev) => !prev)}
            aria-expanded={guideOpen}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            <span>4-Step Interactive Setup Guide (Free Google Cloud Key)</span>
            {guideOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {guideOpen && (
            <ol
              className="space-y-2.5 border-t px-4 py-3.5 text-xs leading-relaxed"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              <li>
                <strong>Step 1:</strong> Open{' '}
                <a
                  href="https://console.cloud.google.com/projectcreate"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium underline hover:opacity-80"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Google Cloud Console
                  <ExternalLink className="h-3 w-3" />
                </a>{' '}
                and create a new project (e.g., <code className="font-mono-stats">My Learning Hub</code>).
              </li>
              <li>
                <strong>Step 2:</strong> Go to <strong>APIs &amp; Services → Library</strong>, search for{' '}
                <a
                  href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium underline hover:opacity-80"
                  style={{ color: 'var(--text-primary)' }}
                >
                  YouTube Data API v3
                  <ExternalLink className="h-3 w-3" />
                </a>
                , and click <strong>Enable</strong>.
              </li>
              <li>
                <strong>Step 3:</strong> Go to <strong>APIs &amp; Services → Credentials → Create Credentials → API Key</strong>.
              </li>
              <li>
                <strong>Step 4:</strong> Click <strong>Edit API key</strong>, restrict it to <strong>YouTube Data API v3</strong>, and optionally add{' '}
                <code className="font-mono-stats px-1 py-0.5 rounded bg-black/15 dark:bg-white/10">
                  https://my-learning-hub-steel.vercel.app/*
                </code>{' '}
                under Website Restrictions—then paste your key below.
              </li>
            </ol>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSaveApiKey();
          }}
          className="space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="youtube-byok-key" className="sr-only">
              YouTube Data API v3 Key
            </label>
            <input
              id="youtube-byok-key"
              name="youtubeApiKey"
              type="password"
              autoComplete="off"
              value={apiKeyDraft}
              onChange={(e) => {
                setApiKeyDraft(e.target.value);
                if (keyTestResult) setKeyTestResult(null);
              }}
              placeholder="AIza... (paste your personal YouTube Data API v3 key)"
              className="input-field flex-1 rounded-lg px-3 py-2 text-sm font-mono-stats"
            />
            <button
              type="button"
              disabled={testingKey}
              onClick={() => void handleTestApiKey()}
              className="btn-secondary inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              {testingKey && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Test API Key
            </button>
            <button
              type="submit"
              className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Save Key
            </button>
          </div>

          {keyTestResult && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                keyTestResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
              }`}
            >
              {keyTestResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{keyTestResult.message}</span>
            </div>
          )}

          {authMode === 'authenticated' && (
            <label className="flex items-start gap-2.5 text-xs cursor-pointer pt-1" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={data.settings.syncApiKeyToDrive}
                onChange={(e) => updateSettings({ syncApiKeyToDrive: e.target.checked })}
                className="mt-0.5 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
              />
              <span>
                Sync my YouTube API key privately inside my Google Drive <code className="font-mono-stats">appDataFolder</code>
                <span className="block text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Stored strictly inside your own private Drive appDataFolder so you don&apos;t need to re-enter it on other devices. Never shared with anyone.
                </span>
              </span>
            </label>
          )}
        </form>
      </section>

      {/* Data Backup & Storage */}
      <section className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              JSON Backup &amp; Workspace Stats
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              Current workspace size: <span className="font-mono-stats">{workspaceKb} KB</span>. Export a portable JSON snapshot anytime.
            </p>
          </div>
          <span
            className="font-mono-stats shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            schema v{data.schemaVersion}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          {[
            { label: 'Categories', value: data.categories.length },
            { label: 'Playlists', value: data.playlists.length },
            { label: 'Videos', value: data.videos.length },
            { label: 'Channels', value: data.channels.length },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border py-2.5 px-2"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="font-mono-stats text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                {stat.value}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExport}
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export Data (JSON)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Backup (JSON)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3.5 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer sm:ml-auto"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All Data
          </button>
        </div>
      </section>

      {/* Danger Zone: Google Account Permissions (Separate from normal Sign Out) */}
      {authMode === 'authenticated' && (
        <section className="surface-card rounded-xl border-rose-500/20 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldOff className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Google Account Permissions (Danger Zone)
            </h2>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Normal <strong>Sign Out</strong> preserves your Google Drive permission so signing back in skips extra consent prompts. Only click below if you want to revoke My Learning Hub&apos;s Drive permission on Google&apos;s servers and forget this account on this browser.
          </p>
          <div className="pt-1">
            <button
              type="button"
              disabled={isAuthenticating}
              onClick={() => setConfirmRevokeOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/8 px-3.5 py-2 text-xs font-semibold text-rose-500 transition-colors hover:bg-rose-500/15 cursor-pointer disabled:opacity-60"
            >
              <ShieldOff className="h-3.5 w-3.5" />
              Revoke Google Drive Access
            </button>
          </div>
        </section>
      )}

      {/* About & Legal Links */}
      <section className="surface-card rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            About &amp; Privacy
          </h2>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          My Learning Hub is a 100% client-side, distraction-free YouTube study workspace with zero developer database. Your data lives inside your browser IndexedDB and your private Google Drive <code className="font-mono-stats">appDataFolder</code>.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <button
            type="button"
            onClick={openTour}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5" />
            Replay App Tour
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Keyboard className="h-3.5 w-3.5" />
            Keyboard Shortcuts
          </button>
          <Link to="/privacy" className="inline-flex items-center gap-1 font-medium hover:underline sm:ml-auto" style={{ color: 'var(--text-primary)' }}>
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Privacy Policy
          </Link>
          <Link to="/terms" className="font-medium hover:underline" style={{ color: 'var(--text-secondary)' }}>
            Terms of Service
          </Link>
        </div>
      </section>

      {/* Confirm Import */}
      <ConfirmDialog
        isOpen={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        onConfirm={() => {
          if (pendingImport) {
            importAllData(pendingImport);
            setApiKeyDraft(pendingImport.settings.youtubeApiKey);
            toast.success('Backup restored successfully');
            setStatusMessage({
              type: 'success',
              text: `Imported ${pendingImport.categories.length} categories, ${pendingImport.playlists.length} playlists, ${pendingImport.videos.length} videos, and ${pendingImport.channels.length} channels.`,
            });
          }
        }}
        title="Replace Existing Data?"
        message={
          pendingImport
            ? `This backup contains ${pendingImport.categories.length} categories, ${pendingImport.playlists.length} playlists, ${pendingImport.videos.length} videos, and ${pendingImport.channels.length} channels. Importing will replace your current workspace data.`
            : ''
        }
        confirmLabel="Replace & Import"
        variant="primary"
      />

      {/* Confirm Clear All */}
      <ConfirmDialog
        isOpen={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          resetAllData();
          setApiKeyDraft('');
          setKeyTestResult(null);
          toast.success('Workspace reset to defaults');
          setStatusMessage({
            type: 'success',
            text: 'All workspace data has been cleared and reset to default categories.',
          });
        }}
        title="Clear All Workspace Data?"
        message="This will remove your saved playlists, videos, channels, and custom categories from this workspace (and sync the clean reset to Google Drive if signed in). Export a JSON backup first if needed."
        confirmLabel="Clear Everything"
      />

      {/* Confirm Revoke Google Drive Access */}
      <ConfirmDialog
        isOpen={confirmRevokeOpen}
        onClose={() => setConfirmRevokeOpen(false)}
        onConfirm={() => {
          void revokeDriveAccess();
        }}
        title="Revoke Google Drive Access?"
        message="This removes My Learning Hub's Google Drive permission from your Google Account and forgets your quick sign-in card on this browser. Next time you sign in, Google will show the permission consent screen again."
        confirmLabel="Revoke Access & Sign Out"
      />
    </div>
  );
}
