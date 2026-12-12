import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  KeyRound,
  Monitor,
  Moon,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useLearning } from '../context/LearningContext';
import { getStorageUsageBytes } from '../services/storageService';
import type { LearningHubData, ThemeMode } from '../types';
import { exportDataAsJson, parseImportFile } from '../utils/exportImport';

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Moon }[] = [
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
];

export function SettingsPage() {
  const { data, resolvedApi, updateSettings, importAllData, resetAllData } = useLearning();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [apiKeyDraft, setApiKeyDraft] = useState(data.settings.youtubeApiKey);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingImport, setPendingImport] = useState<LearningHubData | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const storageKb = (getStorageUsageBytes() / 1024).toFixed(1);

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
    updateSettings({ youtubeApiKey: trimmed });
    if (trimmed) {
      toast.success('YouTube Data API v3 key saved');
      setStatusMessage({
        type: 'success',
        text: 'YouTube Data API v3 key saved locally in this browser.',
      });
    } else {
      toast.info('Local API key cleared');
      setStatusMessage({
        type: 'success',
        text: 'Local YouTube Data API v3 key cleared.',
      });
    }
  };

  return (
    <div className="space-y-6 pb-10 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Settings
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
          Customize appearance, manage LocalStorage backups, and configure YouTube Data API v3.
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

      {/* Appearance */}
      <section className="surface-card rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          Appearance & Preferences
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
            <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Default Landing Page
            </label>
            <select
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
          </div>
        </div>
      </section>

      {/* YouTube Data API v3 */}
      <section className="surface-card rounded-xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              YouTube Data API v3 Configuration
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
              ? 'Active (LocalStorage)'
              : resolvedApi.source === 'env'
                ? 'Active (.env VITE_YOUTUBE_API_KEY)'
                : 'Not configured'}
          </span>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Enables full playlist video queues, video durations, and in-app YouTube search. Checks LocalStorage first, falling back to <code className="font-mono-stats px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">VITE_YOUTUBE_API_KEY</code>. Because this is a frontend-only app, keys are visible in the browser — always restrict keys via <strong>HTTP referrers</strong> in Google Cloud Console.
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            placeholder="AIza... (overrides VITE_YOUTUBE_API_KEY if set)"
            className="input-field flex-1 rounded-lg px-3 py-2 text-sm font-mono-stats"
          />
          <button
            type="button"
            onClick={handleSaveApiKey}
            className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Save API Key
          </button>
        </div>
      </section>

      {/* Data Backup & Storage */}
      <section className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Data Backup & LocalStorage
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              All data lives strictly inside your browser (<span className="font-mono-stats">{storageKb} KB</span> used). Export regularly to back up or migrate between devices.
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

      {/* About */}
      <section className="surface-card rounded-xl p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            About My Learning Hub
          </h2>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          My Learning Hub is a personal, distraction-free YouTube study workspace built with React, TypeScript, Vite, and Tailwind CSS. No backend, no database, no algorithmic feed — only the playlists, videos, and channels you explicitly curate.
        </p>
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
            ? `This backup contains ${pendingImport.categories.length} categories, ${pendingImport.playlists.length} playlists, ${pendingImport.videos.length} videos, and ${pendingImport.channels.length} channels. Importing will replace your current dashboard data.`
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
          toast.success('Workspace reset to defaults');
          setStatusMessage({
            type: 'success',
            text: 'All application data has been cleared and reset to default categories.',
          });
        }}
        title="Clear All Application Data?"
        message="This will permanently delete all your saved playlists, videos, channels, custom categories, and settings from this browser. Export a backup first if you want to keep your data."
        confirmLabel="Clear Everything"
      />
    </div>
  );
}
