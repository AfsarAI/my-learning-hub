import { ListVideo, Menu, Moon, Plus, Search, Sun, Tv } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLearning } from '../../context/LearningContext';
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
  const { user } = useAuth();
  const { data, firstName, updateSettings } = useLearning();
  const navigate = useNavigate();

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
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="btn-secondary rounded-lg p-2 lg:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>
        <span
          className="truncate text-sm font-semibold tracking-tight lg:hidden"
          style={{ color: 'var(--text-primary)' }}
        >
          My Learning Hub
        </span>

        {/* Spotlight trigger pill */}
        <button
          type="button"
          onClick={() => navigate('/search')}
          className="btn-secondary hidden sm:inline-flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
          title="Search library or YouTube (Ctrl+K)"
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

        <SyncStatusPill />
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenAddChannel}
          className="btn-secondary hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium sm:inline-flex cursor-pointer"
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
        {user?.picture && (
          <button
            type="button"
            onClick={() => navigate('/settings')}
            title={`${firstName} (${user.email})`}
            aria-label="Open account settings"
            className="hidden md:block rounded-full cursor-pointer"
          >
            <img
              src={user.picture}
              alt={firstName}
              className="h-7 w-7 rounded-full object-cover border"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          </button>
        )}
      </div>
    </header>
  );
}
