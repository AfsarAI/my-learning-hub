import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Keyboard,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { SyncStatusPill } from '../components/common/SyncStatusPill';
import { useAuth } from '../context/AuthContext';
import { useLearning, useSyncStatus } from '../context/LearningContext';
import { testYouTubeApiKey } from '../services/youtubeApiService';
import type {
  LearningHubData,
  Settings,
  SyncIntervalMinutes,
  SyncMode,
  ThemeMode,
} from '../types';
import { exportDataAsJson, parseImportFile } from '../utils/exportImport';
import { formatRelativeTime } from '../utils/format';

type SettingsTabId = 'general' | 'youtube' | 'sync' | 'data' | 'danger';

interface SettingsDraft {
  displayName: string;
  theme: ThemeMode;
  defaultLandingPage: string;
  sidebarCollapsed: boolean;
  showRelatedFromCategory: boolean;
  autoplay: boolean;
  ambientMode: boolean;
  youtubeApiKey: string;
  syncApiKeyToDrive: boolean;
  syncMode: SyncMode;
  syncIntervalMinutes: SyncIntervalMinutes;
}

const THEME_OPTIONS: { value: ThemeMode; label: string; desc: string; icon: typeof Moon }[] = [
  { value: 'dark', label: 'Dark', desc: 'Calm obsidian canvas', icon: Moon },
  { value: 'light', label: 'Light', desc: 'Crisp alabaster paper', icon: Sun },
  { value: 'system', label: 'System', desc: 'Match OS setting', icon: Monitor },
];

const SETTINGS_TABS: { id: SettingsTabId; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: 'general', label: 'General & Appearance', icon: SlidersHorizontal },
  { id: 'youtube', label: 'YouTube API (BYOK)', icon: KeyRound },
  { id: 'sync', label: 'Cloud Sync & Account', icon: Cloud },
  { id: 'data', label: 'Data & Backup', icon: Database },
  { id: 'danger', label: 'Danger Zone & About', icon: ShieldOff },
];

function buildDraftFromSettings(settings: Settings): SettingsDraft {
  return {
    displayName: settings.displayName ?? '',
    theme: settings.theme,
    defaultLandingPage: settings.defaultLandingPage || '/',
    sidebarCollapsed: settings.sidebarCollapsed,
    showRelatedFromCategory: settings.playerPreferences.showRelatedFromCategory,
    autoplay: settings.playerPreferences.autoplay,
    ambientMode: settings.playerPreferences.ambientMode ?? true,
    youtubeApiKey: settings.youtubeApiKey ?? '',
    syncApiKeyToDrive: settings.syncApiKeyToDrive,
    syncMode: settings.syncMode,
    syncIntervalMinutes: settings.syncIntervalMinutes,
  };
}

function parseTabId(raw: string | null): SettingsTabId {
  if (raw === 'youtube' || raw === 'sync' || raw === 'data' || raw === 'danger') {
    return raw;
  }
  return 'general';
}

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

  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTabId(searchParams.get('tab'));

  const fileInputRef = useRef<HTMLInputElement>(null);

  const savedDraft = useMemo(() => buildDraftFromSettings(data.settings), [data.settings]);
  const [draft, setDraft] = useState<SettingsDraft>(() => savedDraft);
  const [showApiKey, setShowApiKey] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [pendingImport, setPendingImport] = useState<LearningHubData | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);

  const changedFieldsCount = useMemo(() => {
    let count = 0;
    if (draft.displayName.trim() !== savedDraft.displayName.trim()) count += 1;
    if (draft.theme !== savedDraft.theme) count += 1;
    if (draft.defaultLandingPage !== savedDraft.defaultLandingPage) count += 1;
    if (draft.sidebarCollapsed !== savedDraft.sidebarCollapsed) count += 1;
    if (draft.showRelatedFromCategory !== savedDraft.showRelatedFromCategory) count += 1;
    if (draft.autoplay !== savedDraft.autoplay) count += 1;
    if (draft.ambientMode !== savedDraft.ambientMode) count += 1;
    if (draft.youtubeApiKey.trim() !== savedDraft.youtubeApiKey.trim()) count += 1;
    if (draft.syncApiKeyToDrive !== savedDraft.syncApiKeyToDrive) count += 1;
    if (draft.syncMode !== savedDraft.syncMode) count += 1;
    if (draft.syncIntervalMinutes !== savedDraft.syncIntervalMinutes) count += 1;
    return count;
  }, [draft, savedDraft]);

  const isDirty = changedFieldsCount > 0;

  // Keep local draft synchronized if settings change upstream when clean
  useEffect(() => {
    setDraft(savedDraft);
  }, [savedDraft]);

  const setTab = (tab: SettingsTabId) => {
    setSearchParams(tab === 'general' ? {} : { tab }, { replace: true });
  };

  const patchDraft = <K extends keyof SettingsDraft>(key: K, value: SettingsDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleDiscardChanges = () => {
    setDraft(savedDraft);
    setKeyTestResult(null);
    toast.info('Unsaved changes discarded');
  };

  const handleSaveChanges = () => {
    const trimmedName = draft.displayName.trim();
    const trimmedKey = draft.youtubeApiKey.trim();

    updateSettings({
      displayName: trimmedName || undefined,
      theme: draft.theme,
      defaultLandingPage: draft.defaultLandingPage,
      sidebarCollapsed: draft.sidebarCollapsed,
      playerPreferences: {
        showRelatedFromCategory: draft.showRelatedFromCategory,
        autoplay: draft.autoplay,
        ambientMode: draft.ambientMode,
      },
      youtubeApiKey: trimmedKey,
      syncApiKeyToDrive: draft.syncApiKeyToDrive,
      syncMode: draft.syncMode,
      syncIntervalMinutes: draft.syncIntervalMinutes,
    });

    toast.success(
      authMode === 'authenticated'
        ? 'Settings saved & queued for Google Drive sync'
        : 'Settings saved cleanly'
    );
    setStatusMessage({
      type: 'success',
      text: 'All settings changes have been saved.',
    });
  };

  const workspaceBytes = new Blob([JSON.stringify(data)]).size;
  const workspaceKb = (workspaceBytes / 1024).toFixed(1);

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

  const handleTestApiKey = async () => {
    const candidate = draft.youtubeApiKey.trim() || resolvedApi.apiKey;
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
    <div className="mx-auto max-w-5xl space-y-6 pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Settings
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Configure appearance, BYOK YouTube Data API v3, Google Drive sync, and portable backups.
          </p>
        </div>

        <SyncStatusPill />
      </div>

      {statusMessage && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            statusMessage.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
          }`}
        >
          <span className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile / Tablet Pill Sub-Navigation */}
      <nav
        aria-label="Settings sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:hidden"
        role="tablist"
      >
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'btn-secondary'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.id === 'youtube' && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    resolvedApi.source === 'none' ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Two-Column SaaS Settings Workspace */}
      <div className="grid gap-8 lg:grid-cols-[224px_1fr]">
        {/* Left Sticky Desktop Sub-Navigation Rail */}
        <aside className="hidden lg:block lg:sticky lg:top-24 lg:self-start">
          <nav aria-label="Settings sections" className="space-y-1" role="tablist">
            {SETTINGS_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(tab.id)}
                  className={`relative flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'text-zinc-950 dark:text-zinc-50 font-semibold'
                      : 'hover:bg-black/4 dark:hover:bg-white/5'
                  }`}
                  style={active ? undefined : { color: 'var(--text-secondary)' }}
                >
                  {active && (
                    <motion.span
                      layoutId="settings-desktop-tab-bg"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active
                          ? tab.id === 'danger'
                            ? 'text-rose-500'
                            : 'text-rose-500'
                          : 'opacity-75'
                      }`}
                    />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {tab.id === 'youtube' && (
                    <span
                      className={`relative z-10 h-2 w-2 shrink-0 rounded-full ${
                        resolvedApi.source === 'none' ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      title={
                        resolvedApi.source === 'none'
                          ? 'YouTube API key not configured'
                          : 'YouTube API key active'
                      }
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Content Canvas */}
        <div className="min-w-0">
          <AnimatePresence mode="wait">
            {activeTab === 'general' && (
              <motion.div
                key="tab-general"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="space-y-6"
              >
                {/* Profile Greeting */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Profile &amp; Greeting
                    </h2>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Customize the name shown in your Home greeting and dashboard header.
                    </p>
                  </div>

                  <div className="max-w-md space-y-1.5">
                    <label
                      htmlFor="display-name-input"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Dashboard Display Name
                    </label>
                    <input
                      id="display-name-input"
                      name="displayName"
                      type="text"
                      value={draft.displayName}
                      onChange={(e) => patchDraft('displayName', e.target.value)}
                      placeholder={authMode === 'guest' ? 'Guest' : user?.given_name || 'Your first name'}
                      className="input-field w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Leave blank to fall back cleanly to your Google first name.
                    </p>
                  </div>
                </section>

                {/* Theme Selection */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Appearance
                    </h2>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Choose how My Learning Hub looks across desktop and mobile.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {THEME_OPTIONS.map(({ value, label, desc, icon: Icon }) => {
                      const active = draft.theme === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => patchDraft('theme', value)}
                          aria-pressed={active}
                          className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-rose-500/60 bg-rose-500/8 shadow-xs'
                              : 'hover:bg-black/3 dark:hover:bg-white/4'
                          }`}
                          style={active ? undefined : { borderColor: 'var(--border-subtle)' }}
                        >
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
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
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {label}
                            </p>
                            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Navigation & Player Preferences */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Workspace &amp; Player
                    </h2>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Control your default landing view, sidebar state, and embedded player comfort.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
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
                        value={draft.defaultLandingPage}
                        onChange={(e) => patchDraft('defaultLandingPage', e.target.value)}
                        className="input-field w-full rounded-xl px-3.5 py-2.5 text-sm"
                      >
                        <option value="/">Home (Distraction-Free Feed)</option>
                        <option value="/dashboard">Study Dashboard (Analytics &amp; Streaks)</option>
                        <option value="/categories">All Categories</option>
                        <option value="/playlists">My Playlists</option>
                        <option value="/videos">Saved Videos</option>
                        <option value="/watch-later">Watch Later</option>
                        <option value="/favorites">Favorites</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                    <label
                      className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.sidebarCollapsed}
                        onChange={(e) => patchDraft('sidebarCollapsed', e.target.checked)}
                        className="mt-0.5 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          Collapse desktop sidebar by default
                        </span>
                        <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Starts in the compact YouTube mini-rail (72px) view.
                        </span>
                      </span>
                    </label>

                    <label
                      className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.showRelatedFromCategory}
                        onChange={(e) => patchDraft('showRelatedFromCategory', e.target.checked)}
                        className="mt-0.5 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          Show saved items from same category next to player
                        </span>
                        <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Only shows courses and videos you saved in that category.
                        </span>
                      </span>
                    </label>

                    <label
                      className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.autoplay}
                        onChange={(e) => patchDraft('autoplay', e.target.checked)}
                        className="mt-0.5 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          Autoplay embedded videos on open
                        </span>
                        <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Off by default for calm, intentional study sessions.
                        </span>
                      </span>
                    </label>

                    <label
                      className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.ambientMode}
                        onChange={(e) => patchDraft('ambientMode', e.target.checked)}
                        className="mt-0.5 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          Cinema Ambient Mode glow behind video player
                        </span>
                        <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Soft blurred color bleed behind active lessons in Player view.
                        </span>
                      </span>
                    </label>
                  </div>
                </section>
              </motion.div>
            )}

            {activeTab === 'youtube' && (
              <motion.div
                key="tab-youtube"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="space-y-6"
              >
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <KeyRound className="h-4.5 w-4.5 text-rose-500" />
                      <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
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

                  <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    External YouTube search and standard embedded playback work with <strong>0 API quota</strong>. Adding your own free Google Cloud YouTube Data API v3 key unlocks full in-app search, channel explorer feeds, and batch metadata sync—keeping this platform 100% free with Google&apos;s <strong>10,000 free daily quota units</strong>.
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
                          under Website Restrictions—then paste your key below and click Save Changes.
                        </li>
                      </ol>
                    )}
                  </div>

                  {/* Key Input + Instant Test API Key */}
                  <div className="space-y-3">
                    <label
                      htmlFor="youtube-byok-key"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Personal YouTube Data API v3 Key
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <input
                          id="youtube-byok-key"
                          name="youtubeApiKey"
                          type={showApiKey ? 'text' : 'password'}
                          autoComplete="off"
                          value={draft.youtubeApiKey}
                          onChange={(e) => {
                            patchDraft('youtubeApiKey', e.target.value);
                            if (keyTestResult) setKeyTestResult(null);
                          }}
                          placeholder="AIza... (paste your personal YouTube Data API v3 key)"
                          className="input-field w-full rounded-xl pl-3.5 pr-10 py-2.5 text-sm font-mono-stats"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey((prev) => !prev)}
                          aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={testingKey}
                        onClick={() => void handleTestApiKey()}
                        className="btn-secondary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {testingKey && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Test API Key
                      </button>
                    </div>

                    {keyTestResult && (
                      <div
                        className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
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
                      <label
                        className="flex items-start gap-2.5 text-xs cursor-pointer pt-2 border-t"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                      >
                        <input
                          type="checkbox"
                          checked={draft.syncApiKeyToDrive}
                          onChange={(e) => patchDraft('syncApiKeyToDrive', e.target.checked)}
                          className="mt-0.5 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                        />
                        <span>
                          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                            Sync my YouTube API key privately inside my Google Drive{' '}
                            <code className="font-mono-stats">appDataFolder</code>
                          </span>
                          <span className="block text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            Stored strictly inside your own private Drive appDataFolder so you don&apos;t need to re-enter it on other devices. Never shared with anyone.
                          </span>
                        </span>
                      </label>
                    )}
                  </div>
                </section>
              </motion.div>
            )}

            {activeTab === 'sync' && (
              <motion.div
                key="tab-sync"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="space-y-6"
              >
                {/* Google / Guest Account Card */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      {user?.picture ? (
                        <img
                          src={user.picture}
                          alt={firstName}
                          className="h-12 w-12 rounded-full object-cover border"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        />
                      ) : (
                        <div
                          className="flex h-12 w-12 items-center justify-center rounded-full border"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <User className="h-5 w-5" />
                        </div>
                      )}
                      <div>
                        <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {authMode === 'guest' ? 'Guest Explore Session' : user?.name || firstName}
                        </h2>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {authMode === 'guest'
                            ? 'Temporary browser session — sign in with Google to persist & sync permanently.'
                            : user?.email || 'Signed in with Google'}
                        </p>
                      </div>
                    </div>

                    {authMode === 'guest' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isAuthenticating}
                          onClick={() => void signInWithGoogle()}
                          className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          Sign in with Google
                        </button>
                        <button
                          type="button"
                          onClick={exitGuestMode}
                          className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium hover:text-rose-500 cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Exit Guest Mode
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={signOut}
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium hover:text-rose-500 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    )}
                  </div>
                </section>

                {/* Google Drive Sync Controls */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cloud className="h-4.5 w-4.5 text-emerald-500" />
                      <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Google Drive Sync &amp; Local Cache
                      </h2>
                    </div>
                    <SyncStatusPill />
                  </div>

                  <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {authMode === 'authenticated'
                      ? 'Your workspace is mirrored locally in per-user IndexedDB for instant offline access and synced automatically to your private Google Drive appDataFolder (my-learning-hub-workspace.json).'
                      : 'In Guest Mode, changes stay temporarily in sessionStorage for this browser tab. Sign in with Google to unlock permanent IndexedDB + private Google Drive sync across devices.'}
                  </p>

                  {authMode === 'authenticated' && (
                    <div className="space-y-4 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div className="space-y-2.5">
                        <span className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                          Cloud Sync Mode
                        </span>
                        <div className="grid gap-2.5 sm:grid-cols-3">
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
                            const active = draft.syncMode === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => patchDraft('syncMode', opt.value)}
                                className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                                  active
                                    ? 'border-zinc-900 bg-zinc-900/5 dark:border-zinc-100 dark:bg-white/8'
                                    : 'hover:bg-black/3 dark:hover:bg-white/4'
                                }`}
                                style={active ? undefined : { borderColor: 'var(--border-subtle)' }}
                              >
                                <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                                  {opt.title}
                                </p>
                                <p className="mt-1 text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                                  {opt.desc}
                                </p>
                              </button>
                            );
                          })}
                        </div>

                        {draft.syncMode === 'interval' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              Check interval:
                            </span>
                            {([1, 5, 15] as SyncIntervalMinutes[]).map((mins) => {
                              const active = draft.syncIntervalMinutes === mins;
                              return (
                                <button
                                  key={mins}
                                  type="button"
                                  onClick={() => patchDraft('syncIntervalMinutes', mins)}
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

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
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
                              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700 cursor-pointer disabled:opacity-60"
                            >
                              <RefreshCw className={`h-3.5 w-3.5 ${isAuthenticating ? 'animate-spin' : ''}`} />
                              Grant Drive Permission
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={syncStatus === 'syncing' || isAuthenticating}
                            onClick={() => void syncNow()}
                            className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                            Sync Now
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Helpful Onboarding & Shortcuts */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-3">
                  <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Onboarding &amp; Productivity
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Revisit the interactive walkthrough or check global keyboard shortcuts.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={openTour}
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      Replay App Tour
                    </button>
                    <button
                      type="button"
                      onClick={() => setShortcutsOpen(true)}
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
                    >
                      <Keyboard className="h-3.5 w-3.5" />
                      Keyboard Shortcuts
                    </button>
                  </div>
                </section>
              </motion.div>
            )}

            {activeTab === 'data' && (
              <motion.div
                key="tab-data"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="space-y-6"
              >
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                        JSON Backup &amp; Workspace Summary
                      </h2>
                      <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
                        Current workspace size: <span className="font-mono-stats">{workspaceKb} KB</span>. Export a portable JSON snapshot or restore from an existing backup.
                      </p>
                    </div>
                    <span
                      className="font-mono-stats shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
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
                        className="rounded-xl border py-3 px-2"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        <div className="font-mono-stats text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                          {stat.value}
                        </div>
                        <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {stat.label}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleExport}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      Export Data (JSON)
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
                    >
                      <Upload className="h-4 w-4" />
                      Import Backup (JSON)
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </div>
                </section>
              </motion.div>
            )}

            {activeTab === 'danger' && (
              <motion.div
                key="tab-danger"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="space-y-6"
              >
                {/* Danger Zone: Clear Local Data & Revoke Drive Access */}
                <section className="surface-card rounded-2xl border-rose-500/25 p-5 sm:p-6 space-y-5">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4.5 w-4.5 text-rose-500" />
                    <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Danger Zone
                    </h2>
                  </div>

                  <div
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border p-4"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div>
                      <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Clear All Workspace Data
                      </p>
                      <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                        Removes saved playlists, videos, channels, notes, and custom categories from this workspace. Export JSON first if needed.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmClearOpen(true)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/8 px-4 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear All Data
                    </button>
                  </div>

                  {authMode === 'authenticated' && (
                    <div
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border p-4"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <div>
                        <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                          Revoke Google Drive Access
                        </p>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                          Normal <strong>Sign Out</strong> keeps your Drive permission intact for fast future logins. Only revoke if you want Google to remove My Learning Hub&apos;s Drive access completely.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isAuthenticating}
                        onClick={() => setConfirmRevokeOpen(true)}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/8 px-4 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/15 cursor-pointer disabled:opacity-60"
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                        Revoke Google Drive Access
                      </button>
                    </div>
                  )}
                </section>

                {/* About & Privacy */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Info className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                        About &amp; Privacy
                      </h2>
                    </div>
                    <span
                      className="font-mono-stats rounded-md border px-2 py-0.5 text-[11px]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      v1.0 • schema v{data.schemaVersion}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    My Learning Hub is a 100% client-side, distraction-free YouTube study workspace with zero developer database or server tracking. Your data lives inside your browser IndexedDB and your private Google Drive <code className="font-mono-stats">appDataFolder</code>.
                  </p>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs sm:text-sm">
                    <Link
                      to="/privacy"
                      className="inline-flex items-center gap-1.5 font-medium hover:underline"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                      Privacy Policy
                    </Link>
                    <Link
                      to="/terms"
                      className="font-medium hover:underline"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Terms of Service
                    </Link>
                  </div>
                </section>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Sticky Bottom Save Changes Bar */}
      <AnimatePresence>
        {isDirty && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-2xl"
          >
            <div
              className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-md"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
              }}
              role="region"
              aria-label="Unsaved settings changes"
            >
              <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500 animate-pulse" />
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  You have unsaved changes ({changedFieldsCount})
                </span>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleDiscardChanges}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Changes
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirm Import */}
      <ConfirmDialog
        isOpen={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        onConfirm={() => {
          if (pendingImport) {
            importAllData(pendingImport);
            setDraft(buildDraftFromSettings(pendingImport.settings));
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
