import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  Compass,
  Loader2,
  LogIn,
  LogOut,
  Play,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning, useSyncStatus } from '../../context/LearningContext';
import { useMonitor } from '../../context/MonitorContext';
import { CategoryModal } from '../categories/CategoryModal';
import { ChannelModal } from '../channels/ChannelModal';
import { CommandPalette } from '../common/CommandPalette';
import { ConflictResolutionModal } from '../common/ConflictResolutionModal';
import { ShortcutsModal } from '../common/ShortcutsModal';
import { StudyReminderScheduler } from '../common/StudyReminderScheduler';
import { MonitorAutoBackfill } from '../monitor/MonitorAutoBackfill';
import { AppTour } from '../onboarding/AppTour';
import { AddPlaylistModal } from '../playlists/AddPlaylistModal';
import { AddVideoModal } from '../videos/AddVideoModal';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const {
    authMode,
    isAuthenticating,
    isSessionInitializing,
    signInWithGoogle,
    exitGuestMode,
  } = useAuth();
  const {
    hasCachedEligibility,
    isMonitorCheckPending,
  } = useMonitor();
  const {
    data,
    updateSettings,
    storageNotice,
    dismissNotice,
    tourOpen,
    commandPaletteOpen,
    setCommandPaletteOpen,
    shortcutsOpen,
    setShortcutsOpen,
  } = useLearning();
  const { t } = useLanguage();
  const {
    isInitialBootLoading,
    hasHydratedOnce,
  } = useSyncStatus();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [addPlaylistOpen, setAddPlaylistOpen] = useState(false);
  const [addVideoOpen, setAddVideoOpen] = useState(false);
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [bootGateTimedOut, setBootGateTimedOut] = useState(false);

  // Brief safety ceiling (3.5s) so slow/offline networks or Brave Shields never hang boot
  const needsPreUiBootGate =
    authMode === 'authenticated' &&
    !bootGateTimedOut &&
    (isSessionInitializing ||
      (!hasHydratedOnce && isInitialBootLoading) ||
      (!hasCachedEligibility && isMonitorCheckPending));

  useEffect(() => {
    if (authMode !== 'authenticated') {
      setBootGateTimedOut(false);
      return;
    }
    if (!needsPreUiBootGate) return;
    const timer = window.setTimeout(() => {
      setBootGateTimedOut(true);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [authMode, needsPreUiBootGate]);

  // Global Cmd/Ctrl + K Command Palette & '?' Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setCommandPaletteOpen(!commandPaletteOpen);
        return;
      }

      if (
        event.key === '?' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !tourOpen
      ) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        setShortcutsOpen(!shortcutsOpen);
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [commandPaletteOpen, setCommandPaletteOpen, shortcutsOpen, setShortcutsOpen, tourOpen]);

  // Unified Pre-UI Workspace Bootstrap Gate (runs ONLY on fresh sign-in / uncached boot!)
  if (needsPreUiBootGate) {
    return (
      <div
        className="flex min-h-screen w-full flex-col items-center justify-center gap-4 px-6 text-center"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-sm">
          <Play className="h-5 w-5 fill-current ml-0.5" />
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {t.common.appName}
          </p>
          <p className="inline-flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-500" />
            Preparing your study desk...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex min-h-screen w-full flex-col overflow-x-clip"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Full-Width Anchored Top Navbar (Hamburger + Logo fixed on far left) */}
      <Header
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onToggleSidebar={() => updateSettings({ sidebarCollapsed: !data.settings.sidebarCollapsed })}
        sidebarCollapsed={data.settings.sidebarCollapsed}
        onOpenAddPlaylist={() => setAddPlaylistOpen(true)}
        onOpenAddVideo={() => setAddVideoOpen(true)}
        onOpenAddChannel={() => setAddChannelOpen(true)}
      />

      {/* Shell Body: Sidebar Rail + Main Content Workspace */}
      <div className="flex min-h-0 flex-1">
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onOpenAddCategory={() => setAddCategoryOpen(true)}
        />

        <div className="flex min-w-0 flex-1 flex-col">

        {/* Guest Mode Banner */}
        {authMode === 'guest' && (
          <div className="border-b border-amber-500/25 bg-amber-500/8 px-4 py-2 text-xs sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300">
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {t.header.guestBannerText}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isAuthenticating}
                  onClick={() => void signInWithGoogle()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-600 dark:text-amber-300 hover:bg-amber-500/30 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="h-3 w-3" />
                  {t.header.signInToSave}
                </button>
                <button
                  type="button"
                  onClick={exitGuestMode}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-200 hover:bg-amber-500/15 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                  {t.header.exitGuestShort}
                </button>
              </div>
            </div>
          </div>
        )}

        {storageNotice && (
          <div className="mx-4 mt-4 flex items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-600 dark:text-amber-300 sm:mx-6 lg:mx-8">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{storageNotice}</span>
            </div>
            <button
              type="button"
              onClick={dismissNotice}
              aria-label="Dismiss notice"
              className="rounded-md p-0.5 hover:bg-amber-500/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {authMode === 'authenticated' && !hasHydratedOnce && isInitialBootLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-20 text-xs" style={{ color: 'var(--text-muted)' }}>
            <Loader2 className="h-5 w-5 animate-spin text-rose-500" />
            <span>Syncing your workspace from Google Drive...</span>
          </div>
        ) : (
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </main>
        )}
        </div>
      </div>

      {/* Global quick-add, command palette, shortcuts, tour & conflict modals */}
      <CategoryModal isOpen={addCategoryOpen} onClose={() => setAddCategoryOpen(false)} />
      <AddPlaylistModal isOpen={addPlaylistOpen} onClose={() => setAddPlaylistOpen(false)} />
      <AddVideoModal isOpen={addVideoOpen} onClose={() => setAddVideoOpen(false)} />
      <ChannelModal isOpen={addChannelOpen} onClose={() => setAddChannelOpen(false)} />
      <CommandPalette
        onOpenAddPlaylist={() => setAddPlaylistOpen(true)}
        onOpenAddVideo={() => setAddVideoOpen(true)}
      />
      <ShortcutsModal />
      <AppTour />
      <ConflictResolutionModal />
      <StudyReminderScheduler />
      <MonitorAutoBackfill />
    </div>
  );
}
