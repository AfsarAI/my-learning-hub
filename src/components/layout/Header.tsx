import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Compass,
  Keyboard,
  ListVideo,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Tv,
  User,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLearning } from '../../context/LearningContext';
import { FocusTimerPill } from '../common/FocusTimerPill';
import { SyncStatusPill } from '../common/SyncStatusPill';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  onOpenAddPlaylist: () => void;
  onOpenAddVideo: () => void;
  onOpenAddChannel: () => void;
}

export function Header({
  onOpenMobileMenu,
  onOpenAddPlaylist,
  onOpenAddVideo,
  onOpenAddChannel,
}: HeaderProps) {
  const { authMode, user, isAuthenticating, signInWithGoogle, exitGuestMode, signOut } = useAuth();
  const {
    data,
    firstName,
    updateSettings,
    setCommandPaletteOpen,
    setShortcutsOpen,
    openTour,
  } = useLearning();
  const navigate = useNavigate();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [accountMenuOpen]);

  const isDark =
    data.settings.theme === 'dark' ||
    (data.settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    updateSettings({ theme: isDark ? 'light' : 'dark' });
  };

  return (
    <header
      className="sticky top-0 z-30 flex h-15 items-center justify-between gap-3 px-4 backdrop-blur-md sm:px-6 lg:px-8"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 82%, transparent)',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          data-tour="mobile-menu-trigger"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="btn-secondary rounded-lg p-2 lg:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>
        <span
          className="hidden min-[380px]:inline shrink-0 whitespace-nowrap text-xs sm:text-sm font-semibold tracking-tight lg:hidden"
          style={{ color: 'var(--text-primary)' }}
        >
          My Learning Hub
        </span>

        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="btn-secondary hidden sm:inline-flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
          title="Open Command Palette (Ctrl+K)"
        >
          <Search className="h-3.5 w-3.5 opacity-70" />
          <span style={{ color: 'var(--text-muted)' }}>Quick search...</span>
          <kbd
            className="font-mono-stats rounded border px-1.5 py-0.5 text-[10px]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            Ctrl K
          </kbd>
        </button>

        <div data-tour="sync-settings" className="hidden md:flex items-center">
          <SyncStatusPill />
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden md:block">
          <FocusTimerPill />
        </div>
        <button
          type="button"
          onClick={onOpenAddChannel}
          className="btn-secondary hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium xl:inline-flex cursor-pointer"
        >
          <Tv className="h-3.5 w-3.5" />
          Add Channel
        </button>
        <button
          type="button"
          onClick={onOpenAddVideo}
          className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Add </span>Video
        </button>
        <button
          type="button"
          onClick={onOpenAddPlaylist}
          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
        >
          <ListVideo className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Add </span>Playlist
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="btn-secondary rounded-lg p-2 cursor-pointer"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        {/* Account & Session Menu */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            data-tour="account-menu-trigger"
            onClick={() => setAccountMenuOpen((prev) => !prev)}
            aria-label="Account and session menu"
            aria-expanded={accountMenuOpen}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer"
          >
            {user?.picture ? (
              <img
                src={user.picture}
                alt={firstName}
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : (
              <User className="h-3.5 w-3.5 opacity-80" />
            )}
            <span className="hidden xl:inline max-w-[96px] truncate">
              {authMode === 'guest' ? 'Guest' : firstName}
            </span>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>

          {accountMenuOpen && (
            <div
              className="surface-card absolute right-0 mt-2 w-60 rounded-xl p-1.5 shadow-2xl z-50"
              role="menu"
            >
              <div
                className="border-b px-2.5 py-2"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {authMode === 'guest' ? 'Guest Explorer' : firstName}
                </p>
                <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {authMode === 'guest'
                    ? 'Temporary session — data not synced'
                    : user?.email || 'Signed in with Google'}
                </p>
              </div>

              <div className="py-1 space-y-0.5">
                {authMode === 'guest' && (
                  <>
                    <button
                      type="button"
                      disabled={isAuthenticating}
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void signInWithGoogle();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-amber-500 transition-colors hover:bg-amber-500/12 cursor-pointer disabled:opacity-60"
                      role="menuitem"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Sign in with Google
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        exitGuestMode();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-rose-500 transition-colors hover:bg-rose-500/10 cursor-pointer"
                      role="menuitem"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Exit Guest Mode
                    </button>
                    <div
                      className="my-1 border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    />
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    navigate('/settings');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  role="menuitem"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Settings
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    openTour();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  role="menuitem"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Replay App Tour
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  role="menuitem"
                >
                  <span className="flex items-center gap-2">
                    <Keyboard className="h-3.5 w-3.5" />
                    Keyboard Shortcuts
                  </span>
                  <kbd
                    className="font-mono-stats rounded border px-1 py-0.5 text-[10px]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    ?
                  </kbd>
                </button>

                {authMode === 'authenticated' && (
                  <>
                    <div
                      className="my-1 border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        signOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-rose-500 transition-colors hover:bg-rose-500/10 cursor-pointer"
                      role="menuitem"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
