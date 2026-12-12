import { useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, Compass, Loader2, LogIn, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLearning } from '../../context/LearningContext';
import { CategoryModal } from '../categories/CategoryModal';
import { ChannelModal } from '../channels/ChannelModal';
import { ConflictResolutionModal } from '../common/ConflictResolutionModal';
import { AddPlaylistModal } from '../playlists/AddPlaylistModal';
import { AddVideoModal } from '../videos/AddVideoModal';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const { authMode, isAuthenticating, signInWithGoogle } = useAuth();
  const { isHydrating, storageNotice, dismissNotice } = useLearning();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [addPlaylistOpen, setAddPlaylistOpen] = useState(false);
  const [addVideoOpen, setAddVideoOpen] = useState(false);
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Global Cmd/Ctrl + K shortcut to focus Search
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        const searchEl = document.getElementById('global-quick-search') as HTMLInputElement | null;
        if (searchEl) {
          searchEl.focus();
          searchEl.select();
          return;
        }
        if (location.pathname !== '/search') {
          navigate('/search');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [location.pathname, navigate]);

  return (
    <div className="flex min-h-screen w-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenAddCategory={() => setAddCategoryOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAddPlaylist={() => setAddPlaylistOpen(true)}
          onOpenAddVideo={() => setAddVideoOpen(true)}
          onOpenAddChannel={() => setAddChannelOpen(true)}
        />

        {/* Guest Mode Banner */}
        {authMode === 'guest' && (
          <div className="border-b border-amber-500/25 bg-amber-500/8 px-4 py-2 text-xs sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300">
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>Guest Mode</strong> — Your changes won&apos;t be saved permanently.
                </span>
              </div>
              <button
                type="button"
                disabled={isAuthenticating}
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-600 dark:text-amber-300 hover:bg-amber-500/30 transition-colors cursor-pointer disabled:opacity-60"
              >
                <LogIn className="h-3 w-3" />
                Sign in with Google to Save
              </button>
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

        {isHydrating ? (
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

      {/* Global quick-add & sync conflict modals */}
      <CategoryModal isOpen={addCategoryOpen} onClose={() => setAddCategoryOpen(false)} />
      <AddPlaylistModal isOpen={addPlaylistOpen} onClose={() => setAddPlaylistOpen(false)} />
      <AddVideoModal isOpen={addVideoOpen} onClose={() => setAddVideoOpen(false)} />
      <ChannelModal isOpen={addChannelOpen} onClose={() => setAddChannelOpen(false)} />
      <ConflictResolutionModal />
    </div>
  );
}
