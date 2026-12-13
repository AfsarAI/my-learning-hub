import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Cloud,
  Compass,
  Database,
  Download,
  Eye,
  EyeOff,
  Globe,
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
import { LanguageSwitcher } from '../components/common/LanguageSwitcher';
import { SyncStatusPill } from '../components/common/SyncStatusPill';
import { YouTubeApiGuide } from '../components/settings/YouTubeApiGuide';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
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

type SettingsTabId = 'general' | 'youtube-api' | 'sync' | 'data' | 'danger';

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
  studyReminderEnabled: boolean;
  studyReminderTime: string;
}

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
    studyReminderEnabled: settings.studyReminder?.enabled ?? false,
    studyReminderTime: settings.studyReminder?.time ?? '20:00',
  };
}

function parseTabId(raw: string | null): SettingsTabId {
  if (raw === 'youtube-api' || raw === 'youtube') return 'youtube-api';
  if (raw === 'sync' || raw === 'data' || raw === 'danger') {
    return raw;
  }
  return 'general';
}

type BrowserNotifPermission = NotificationPermission | 'unsupported';

function getBrowserNotifPermission(): BrowserNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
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
  const { t, tf } = useLanguage();
  const { syncStatus, lastSyncedAt, hasPendingChanges, syncNow } = useSyncStatus();

  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTabId(searchParams.get('tab'));

  const themeOptions: { value: ThemeMode; label: string; desc: string; icon: typeof Moon }[] = [
    { value: 'dark', label: t.settings.themeDark, desc: t.settings.themeDarkDesc, icon: Moon },
    { value: 'light', label: t.settings.themeLight, desc: t.settings.themeLightDesc, icon: Sun },
    { value: 'system', label: t.settings.themeSystem, desc: t.settings.themeSystemDesc, icon: Monitor },
  ];

  const settingsTabs: { id: SettingsTabId; label: string; icon: typeof SlidersHorizontal }[] = [
    { id: 'general', label: t.settings.tabs.general, icon: SlidersHorizontal },
    { id: 'youtube-api', label: t.settings.tabs.youtube, icon: KeyRound },
    { id: 'sync', label: t.settings.tabs.sync, icon: Cloud },
    { id: 'data', label: t.settings.tabs.data, icon: Database },
    { id: 'danger', label: t.settings.tabs.danger, icon: ShieldOff },
  ];

  const fileInputRef = useRef<HTMLInputElement>(null);
  const youtubeSectionRef = useRef<HTMLDivElement>(null);

  const savedDraft = useMemo(() => buildDraftFromSettings(data.settings), [data.settings]);
  const prevSavedDraftRef = useRef<SettingsDraft>(savedDraft);
  const [draft, setDraft] = useState<SettingsDraft>(() => savedDraft);
  const [showApiKey, setShowApiKey] = useState(false);

  const hasPersonalKey = Boolean(data.settings.youtubeApiKey.trim());
  const prevHasPersonalKeyRef = useRef(hasPersonalKey);
  const [guideOpen, setGuideOpen] = useState(() => !data.settings.youtubeApiKey.trim());

  const [notifPermission, setNotifPermission] = useState<BrowserNotifPermission>(() =>
    getBrowserNotifPermission()
  );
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
    if (draft.studyReminderEnabled !== savedDraft.studyReminderEnabled) count += 1;
    if (draft.studyReminderTime !== savedDraft.studyReminderTime) count += 1;
    return count;
  }, [draft, savedDraft]);

  const isDirty = changedFieldsCount > 0;

  // Merge upstream settings changes into unmodified draft fields
  useEffect(() => {
    const prevSaved = prevSavedDraftRef.current;
    prevSavedDraftRef.current = savedDraft;
    setDraft((curr) => ({
      displayName: curr.displayName === prevSaved.displayName ? savedDraft.displayName : curr.displayName,
      theme: curr.theme === prevSaved.theme ? savedDraft.theme : curr.theme,
      defaultLandingPage:
        curr.defaultLandingPage === prevSaved.defaultLandingPage
          ? savedDraft.defaultLandingPage
          : curr.defaultLandingPage,
      sidebarCollapsed:
        curr.sidebarCollapsed === prevSaved.sidebarCollapsed
          ? savedDraft.sidebarCollapsed
          : curr.sidebarCollapsed,
      showRelatedFromCategory:
        curr.showRelatedFromCategory === prevSaved.showRelatedFromCategory
          ? savedDraft.showRelatedFromCategory
          : curr.showRelatedFromCategory,
      autoplay: curr.autoplay === prevSaved.autoplay ? savedDraft.autoplay : curr.autoplay,
      ambientMode:
        curr.ambientMode === prevSaved.ambientMode ? savedDraft.ambientMode : curr.ambientMode,
      youtubeApiKey:
        curr.youtubeApiKey === prevSaved.youtubeApiKey ? savedDraft.youtubeApiKey : curr.youtubeApiKey,
      syncApiKeyToDrive:
        curr.syncApiKeyToDrive === prevSaved.syncApiKeyToDrive
          ? savedDraft.syncApiKeyToDrive
          : curr.syncApiKeyToDrive,
      syncMode: curr.syncMode === prevSaved.syncMode ? savedDraft.syncMode : curr.syncMode,
      syncIntervalMinutes:
        curr.syncIntervalMinutes === prevSaved.syncIntervalMinutes
          ? savedDraft.syncIntervalMinutes
          : curr.syncIntervalMinutes,
      studyReminderEnabled:
        curr.studyReminderEnabled === prevSaved.studyReminderEnabled
          ? savedDraft.studyReminderEnabled
          : curr.studyReminderEnabled,
      studyReminderTime:
        curr.studyReminderTime === prevSaved.studyReminderTime
          ? savedDraft.studyReminderTime
          : curr.studyReminderTime,
    }));
  }, [savedDraft]);

  // Keep 4-step guide open by default when no personal key is saved, collapsible once saved
  useEffect(() => {
    if (prevHasPersonalKeyRef.current !== hasPersonalKey) {
      prevHasPersonalKeyRef.current = hasPersonalKey;
      setGuideOpen(!hasPersonalKey);
    }
  }, [hasPersonalKey]);

  // Smoothly scroll to YouTube API section when deep-linked (?tab=youtube-api)
  useEffect(() => {
    if (activeTab !== 'youtube-api') return;
    const timer = window.setTimeout(() => {
      youtubeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [activeTab]);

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
      studyReminder: {
        enabled: draft.studyReminderEnabled,
        time: draft.studyReminderTime,
      },
    });

    toast.success(
      authMode === 'authenticated'
        ? t.settings.savedToastDrive
        : t.settings.savedToast
    );
    setStatusMessage({
      type: 'success',
      text: t.settings.savedToast,
    });
  };

  const handleToggleStudyReminder = async (enabled: boolean) => {
    patchDraft('studyReminderEnabled', enabled);
    if (!enabled) return;

    const perm = getBrowserNotifPermission();
    setNotifPermission(perm);
    if (perm === 'unsupported') {
      toast.info('This browser does not support desktop notifications.');
      return;
    }
    if (perm === 'default') {
      try {
        const result = await Notification.requestPermission();
        setNotifPermission(result);
        if (result === 'granted') {
          toast.success('Study reminder notifications allowed!');
        } else if (result === 'denied') {
          toast.info('Notifications were blocked. You can allow them anytime in browser site settings.');
        }
      } catch {
        // Ignore permission request errors
      }
    } else if (perm === 'denied') {
      toast.info('Browser notifications are blocked in your browser site settings.');
    }
  };

  const handleSendTestNotification = async () => {
    let perm = getBrowserNotifPermission();
    setNotifPermission(perm);
    if (perm === 'unsupported') {
      toast.error('Notifications are not supported in this browser.');
      return;
    }
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
        setNotifPermission(perm);
      } catch {
        // Ignore
      }
    }
    if (perm !== 'granted') {
      toast.error('Please allow browser notifications to test alerts.');
      return;
    }
    try {
      new Notification(t.common.appName, {
        body: "Don't break your study streak! Complete at least 1 lesson today.",
        icon: '/favicon.svg',
      });
      toast.success('Test study reminder sent!');
    } catch {
      toast.error('Could not open browser notification.');
    }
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
      toast.error('Enter your personal API key above before testing.');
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
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {t.settings.pageTitle}
          </h1>
          <p className="mt-1.5 text-[15px] sm:text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {t.settings.pageSubtitle}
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
        className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none lg:hidden"
        role="tablist"
      >
        {settingsTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                active
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'btn-secondary'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.id === 'youtube-api' && (
                <span
                  className={`h-2 w-2 rounded-full ${
                    resolvedApi.mode === 'personal'
                      ? 'bg-emerald-500'
                      : resolvedApi.mode === 'shared'
                        ? 'bg-amber-400'
                        : 'bg-amber-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Two-Column SaaS Settings Workspace */}
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        {/* Left Sticky Desktop Sub-Navigation Rail */}
        <aside className="hidden lg:block lg:sticky lg:top-24 lg:self-start">
          <nav aria-label="Settings sections" className="space-y-1" role="tablist">
            {settingsTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(tab.id)}
                  className={`relative flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium transition-colors cursor-pointer ${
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
                        active ? 'text-rose-500' : 'opacity-75'
                      }`}
                    />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {tab.id === 'youtube-api' && (
                    <span
                      className={`relative z-10 h-2 w-2 shrink-0 rounded-full ${
                        resolvedApi.mode === 'personal'
                          ? 'bg-emerald-500'
                          : 'bg-amber-500'
                      }`}
                      title={
                        resolvedApi.mode === 'personal'
                          ? 'Personal YouTube API key active'
                          : 'Add personal YouTube API key for unlimited searches'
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
                {/* Language Switcher */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-start gap-2.5">
                    <Globe className="h-5 w-5 text-rose-500 mt-0.5 shrink-0" />
                    <div>
                      <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {t.settings.languageTitle}
                      </h2>
                      <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {t.settings.languageDesc}
                      </p>
                    </div>
                  </div>

                  <LanguageSwitcher variant="cards" />
                </section>

                {/* Profile Greeting */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div>
                    <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {t.settings.profileTitle}
                    </h2>
                    <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {t.settings.profileDesc}
                    </p>
                  </div>

                  <div className="max-w-md space-y-1.5">
                    <label
                      htmlFor="display-name-input"
                      className="block text-[15px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t.settings.displayNameLabel}
                    </label>
                    <input
                      id="display-name-input"
                      name="displayName"
                      type="text"
                      value={draft.displayName}
                      onChange={(e) => patchDraft('displayName', e.target.value)}
                      placeholder={authMode === 'guest' ? 'Guest' : user?.given_name || 'Your first name'}
                      className="input-field w-full rounded-xl px-3.5 py-2.5 text-[15px]"
                    />
                    <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                      {t.settings.displayNameHint}
                    </p>
                  </div>
                </section>

                {/* Theme Selection */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div>
                    <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {t.settings.appearanceTitle}
                    </h2>
                    <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {t.settings.appearanceDesc}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {themeOptions.map(({ value, label, desc, icon: Icon }) => {
                      const active = draft.theme === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => patchDraft('theme', value)}
                          aria-pressed={active}
                          className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all cursor-pointer ${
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
                            <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {label}
                            </p>
                            <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                              {desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Study Reminders Foundation */}
                <section
                  data-testid="study-reminders-card"
                  className="surface-card rounded-2xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <BellRing className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
                      <div>
                        <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {t.settings.remindersTitle}
                        </h2>
                        <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {t.settings.remindersDesc}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                        notifPermission === 'granted'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                          : notifPermission === 'denied'
                            ? 'border-rose-500/30 bg-rose-500/10 text-rose-500'
                            : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                      }`}
                    >
                      <Bell className="h-3.5 w-3.5" />
                      {notifPermission === 'granted'
                        ? t.settings.remindersPermGranted
                        : notifPermission === 'denied'
                          ? t.settings.remindersPermDenied
                          : notifPermission === 'unsupported'
                            ? t.settings.remindersPermUnsupported
                            : t.settings.remindersPermDefault}
                    </span>
                  </div>

                  <div className="space-y-4 pt-1">
                    <label
                      className="flex items-start gap-3 text-[15px] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.studyReminderEnabled}
                        onChange={(e) => void handleToggleStudyReminder(e.target.checked)}
                        className="mt-1 h-4 w-4 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-semibold block" style={{ color: 'var(--text-primary)' }}>
                          {t.settings.remindersToggleLabel}
                        </span>
                        <span className="block text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {t.settings.remindersToggleHint}
                        </span>
                      </span>
                    </label>

                    <div className="flex flex-wrap items-end gap-4">
                      <div>
                        <label
                          htmlFor="study-reminder-time"
                          className="mb-1.5 block text-[15px] font-medium"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {t.settings.remindersTimeLabel}
                        </label>
                        <input
                          id="study-reminder-time"
                          type="time"
                          value={draft.studyReminderTime}
                          onChange={(e) => patchDraft('studyReminderTime', e.target.value)}
                          className="input-field rounded-xl px-3.5 py-2 text-[15px] font-mono-stats"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleSendTestNotification()}
                        className="btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
                      >
                        <Bell className="h-4 w-4 text-amber-500" />
                        {t.settings.remindersTestBtn}
                      </button>
                    </div>

                    <p
                      className="rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {t.settings.remindersNote}
                    </p>
                  </div>
                </section>

                {/* Navigation & Player Preferences */}
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
                  <div>
                    <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {t.settings.workspaceTitle}
                    </h2>
                    <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {t.settings.workspaceDesc}
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="default-landing-select"
                        className="mb-1.5 block text-[15px] font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t.settings.defaultLandingLabel}
                      </label>
                      <select
                        id="default-landing-select"
                        value={draft.defaultLandingPage}
                        onChange={(e) => patchDraft('defaultLandingPage', e.target.value)}
                        className="input-field w-full rounded-xl px-3.5 py-2.5 text-[15px]"
                      >
                        <option value="/">{t.nav.home}</option>
                        <option value="/dashboard">{t.nav.studyDashboard}</option>
                        <option value="/categories">{t.nav.allCategories}</option>
                        <option value="/playlists">{t.nav.myPlaylists}</option>
                        <option value="/videos">{t.nav.savedVideos}</option>
                        <option value="/watch-later">{t.nav.watchLater}</option>
                        <option value="/favorites">{t.nav.favorites}</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-4 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                    <label
                      className="flex items-start gap-3 text-[15px] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.sidebarCollapsed}
                        onChange={(e) => patchDraft('sidebarCollapsed', e.target.checked)}
                        className="mt-1 h-4 w-4 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-semibold block" style={{ color: 'var(--text-primary)' }}>
                          {t.settings.collapseSidebarLabel}
                        </span>
                        <span className="block text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {t.settings.collapseSidebarHint}
                        </span>
                      </span>
                    </label>

                    <label
                      className="flex items-start gap-3 text-[15px] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.showRelatedFromCategory}
                        onChange={(e) => patchDraft('showRelatedFromCategory', e.target.checked)}
                        className="mt-1 h-4 w-4 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-semibold block" style={{ color: 'var(--text-primary)' }}>
                          {t.settings.showRelatedLabel}
                        </span>
                        <span className="block text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {t.settings.showRelatedHint}
                        </span>
                      </span>
                    </label>

                    <label
                      className="flex items-start gap-3 text-[15px] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.autoplay}
                        onChange={(e) => patchDraft('autoplay', e.target.checked)}
                        className="mt-1 h-4 w-4 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-semibold block" style={{ color: 'var(--text-primary)' }}>
                          {t.settings.autoplayLabel}
                        </span>
                        <span className="block text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {t.settings.autoplayHint}
                        </span>
                      </span>
                    </label>

                    <label
                      className="flex items-start gap-3 text-[15px] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <input
                        type="checkbox"
                        checked={draft.ambientMode}
                        onChange={(e) => patchDraft('ambientMode', e.target.checked)}
                        className="mt-1 h-4 w-4 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                      />
                      <span>
                        <span className="font-semibold block" style={{ color: 'var(--text-primary)' }}>
                          {t.settings.ambientLabel}
                        </span>
                        <span className="block text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {t.settings.ambientHint}
                        </span>
                      </span>
                    </label>
                  </div>
                </section>
              </motion.div>
            )}

            {activeTab === 'youtube-api' && (
              <motion.div
                ref={youtubeSectionRef}
                key="tab-youtube-api"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="space-y-6 scroll-mt-24"
              >
                <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5">
                      <KeyRound className="h-5 w-5 text-rose-500" />
                      <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {t.settings.ytTitle}
                      </h2>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                        resolvedApi.mode === 'personal'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          resolvedApi.mode === 'personal' ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      {resolvedApi.mode === 'personal'
                        ? t.settings.ytBadgePersonal
                        : resolvedApi.mode === 'shared'
                          ? t.settings.ytBadgeShared
                          : t.settings.ytBadgeNone}
                    </span>
                  </div>

                  <p className="text-[15px] sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {t.settings.ytIntro}
                  </p>

                  {/* Always-open (when no personal key) 4-Step Guide + Visual Walkthroughs + Video Card */}
                  <YouTubeApiGuide
                    guideOpen={guideOpen}
                    onToggleGuide={() => setGuideOpen((prev) => !prev)}
                  />

                  {/* Key Input + Instant Test API Key */}
                  <div className="space-y-3 pt-2">
                    <label
                      htmlFor="youtube-byok-key"
                      className="block text-[15px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {t.settings.ytKeyInputLabel}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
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
                          placeholder={t.settings.ytKeyInputPlaceholder}
                          className="input-field w-full rounded-xl pl-4 pr-11 py-3 text-[15px] font-mono-stats"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey((prev) => !prev)}
                          aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {showApiKey ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={testingKey}
                        onClick={() => void handleTestApiKey()}
                        className="btn-secondary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {testingKey && <Loader2 className="h-4 w-4 animate-spin" />}
                        {testingKey ? t.settings.ytTestingBtn : t.settings.ytTestBtn}
                      </button>
                    </div>

                    {keyTestResult && (
                      <div
                        className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[15px] ${
                          keyTestResult.ok
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                            : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
                        }`}
                      >
                        {keyTestResult.ok ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                        )}
                        <span>{keyTestResult.message}</span>
                      </div>
                    )}

                    {authMode === 'authenticated' && (
                      <label
                        className="flex items-start gap-3 text-[15px] cursor-pointer pt-3 border-t"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                      >
                        <input
                          type="checkbox"
                          checked={draft.syncApiKeyToDrive}
                          onChange={(e) => patchDraft('syncApiKeyToDrive', e.target.checked)}
                          className="mt-1 h-4 w-4 rounded border-zinc-500 text-rose-600 focus:ring-rose-500"
                        />
                        <span>
                          <span className="font-semibold block" style={{ color: 'var(--text-primary)' }}>
                            {t.settings.ytSyncDriveLabel}
                          </span>
                          <span className="block text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {t.settings.ytSyncDriveHint}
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
                        <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {authMode === 'guest' ? 'Guest Explore Session' : user?.name || firstName}
                        </h2>
                        <p className="text-[15px]" style={{ color: 'var(--text-muted)' }}>
                          {authMode === 'guest'
                            ? 'Temporary browser session — sign in with Google to keep everything saved.'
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
                      <Cloud className="h-5 w-5 text-emerald-500" />
                      <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Google Drive Sync &amp; Local Cache
                      </h2>
                    </div>
                    <SyncStatusPill />
                  </div>

                  <p className="text-[15px] sm:text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {authMode === 'authenticated'
                      ? 'Your courses and notes stay saved in your browser for offline use and sync automatically to your private Google Drive folder.'
                      : 'In Guest Mode, your items stay only in this browser tab. Sign in with Google to save permanently across devices.'}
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
                  <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                    App Tour &amp; Shortcuts
                  </h2>
                  <p className="text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Watch the step-by-step tour again or check keyboard shortcuts.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={openTour}
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
                    >
                      <Compass className="h-4 w-4" />
                      {t.header.replayTour}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShortcutsOpen(true)}
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
                    >
                      <Keyboard className="h-4 w-4" />
                      {t.header.shortcuts}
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
                      <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                        JSON Backup &amp; Workspace Summary
                      </h2>
                      <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        Current workspace size: <span className="font-mono-stats">{workspaceKb} KB</span>. Download a backup file or restore from one anytime.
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
                    <AlertTriangle className="h-5 w-5 text-rose-500" />
                    <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Danger Zone
                    </h2>
                  </div>

                  <div
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border p-4"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div>
                      <p className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Clear All Workspace Data
                      </p>
                      <p className="mt-0.5 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        Removes all saved playlists, videos, channels, notes, and subjects from this workspace. Download a JSON backup first if needed.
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
                        <p className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                          Revoke Google Drive Access
                        </p>
                        <p className="mt-0.5 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          Normal <strong>Sign Out</strong> keeps your Drive link safe for quick sign-in later. Only revoke if you want Google to disconnect My Learning Hub completely.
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
                      <Info className="h-4.5 w-4.5" style={{ color: 'var(--text-muted)' }} />
                      <h2 className="text-lg sm:text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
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

                  <p className="text-[15px] sm:text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    My Learning Hub runs 100% in your browser with zero tracking or external servers. Your study library stays safe in your browser and your own private Google Drive.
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
              <div className="flex items-center gap-2.5 text-sm">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500 animate-pulse" />
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {tf(t.settings.unsavedCount, { count: changedFieldsCount })}
                </span>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleDiscardChanges}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t.common.discard}
                </button>
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {t.common.saveChanges}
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
            text: 'All workspace data has been cleared.',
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
