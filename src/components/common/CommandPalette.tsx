import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Clock,
  Compass,
  FolderOpen,
  Heart,
  History,
  Keyboard,
  LayoutDashboard,
  ListPlus,
  ListVideo,
  Moon,
  PlaySquare,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Tv,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLearning, useSyncStatus } from '../../context/LearningContext';
import { useMonitor } from '../../context/MonitorContext';

interface CommandPaletteProps {
  onOpenAddPlaylist: () => void;
  onOpenAddVideo: () => void;
}

interface PaletteItem {
  id: string;
  group: 'Actions' | 'Navigation' | 'Categories' | 'Channels' | 'Playlists' | 'Videos';
  title: string;
  subtitle?: string;
  icon: typeof Search;
  onSelect: () => void;
}

export function CommandPalette({ onOpenAddPlaylist, onOpenAddVideo }: CommandPaletteProps) {
  const { authMode } = useAuth();
  const { isAllowed, showMonitorNav } = useMonitor();
  const {
    data,
    sortedCategories,
    commandPaletteOpen,
    setCommandPaletteOpen,
    setShortcutsOpen,
    openTour,
    updateSettings,
  } = useLearning();
  const { syncNow } = useSyncStatus();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const isDark =
    data.settings.theme === 'dark' ||
    (data.settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [commandPaletteOpen]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      setCommandPaletteOpen(false);
      fn();
    };

    const items: PaletteItem[] = [
      {
        id: 'act-add-playlist',
        group: 'Actions',
        title: 'Add YouTube Playlist',
        subtitle: 'Save & sync a new course playlist',
        icon: ListPlus,
        onSelect: closeAnd(onOpenAddPlaylist),
      },
      {
        id: 'act-add-video',
        group: 'Actions',
        title: 'Add YouTube Video',
        subtitle: 'Save an individual lecture or video',
        icon: Plus,
        onSelect: closeAnd(onOpenAddVideo),
      },
      {
        id: 'act-toggle-theme',
        group: 'Actions',
        title: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        subtitle: 'Obsidian Dark / Alabaster Light',
        icon: isDark ? Sun : Moon,
        onSelect: closeAnd(() => updateSettings({ theme: isDark ? 'light' : 'dark' })),
      },
      {
        id: 'act-replay-tour',
        group: 'Actions',
        title: 'Replay Interactive App Tour',
        subtitle: 'Step-by-step workspace walkthrough',
        icon: Compass,
        onSelect: closeAnd(() => {
          navigate('/');
          window.setTimeout(openTour, 120);
        }),
      },
      {
        id: 'act-shortcuts',
        group: 'Actions',
        title: 'Keyboard Shortcuts',
        subtitle: 'View quick navigation hotkeys (?)',
        icon: Keyboard,
        onSelect: closeAnd(() => setShortcutsOpen(true)),
      },
    ];

    if (authMode === 'authenticated') {
      items.push({
        id: 'act-sync',
        group: 'Actions',
        title: 'Sync Workspace to Google Drive Now',
        subtitle: 'Save immediately to appDataFolder',
        icon: RefreshCw,
        onSelect: closeAnd(() => void syncNow()),
      });
    }

    const navRoutes: { path: string; title: string; icon: typeof LayoutDashboard }[] = [
      { path: '/', title: 'Home', icon: LayoutDashboard },
      { path: '/dashboard', title: 'Study Dashboard', icon: BarChart3 },
      ...(showMonitorNav
        ? [
            {
              path: '/monitor',
              title: isAllowed ? 'Study Monitor & Profile' : 'Shared Study Profiles',
              icon: ShieldCheck,
            },
          ]
        : []),
      { path: '/search', title: 'Search YouTube & Library', icon: Search },
      { path: '/categories', title: 'All Learning Categories', icon: FolderOpen },
      { path: '/playlists', title: 'My Playlists', icon: ListVideo },
      { path: '/videos', title: 'Saved Videos', icon: PlaySquare },
      { path: '/channels', title: 'My Channels', icon: Tv },
      { path: '/watch-later', title: 'Watch Later', icon: Clock },
      { path: '/recent', title: 'Recently Watched', icon: History },
      { path: '/favorites', title: 'Favorites', icon: Heart },
      { path: '/settings', title: 'Settings & BYOK Guide', icon: Settings },
    ];

    for (const r of navRoutes) {
      items.push({
        id: `nav-${r.path}`,
        group: 'Navigation',
        title: r.title,
        subtitle: r.path,
        icon: r.icon,
        onSelect: closeAnd(() => navigate(r.path)),
      });
    }

    for (const cat of sortedCategories) {
      items.push({
        id: `cat-${cat.id}`,
        group: 'Categories',
        title: cat.name,
        subtitle: 'Open category',
        icon: FolderOpen,
        onSelect: closeAnd(() => navigate(`/category/${cat.id}`)),
      });
    }

    for (const ch of data.channels.slice(0, 20)) {
      items.push({
        id: `ch-${ch.id}`,
        group: 'Channels',
        title: ch.name,
        subtitle: ch.handle || 'Open channel in-app',
        icon: Tv,
        onSelect: closeAnd(() => navigate(`/channel/${ch.id}`)),
      });
    }

    for (const pl of data.playlists.slice(0, 20)) {
      items.push({
        id: `pl-${pl.id}`,
        group: 'Playlists',
        title: pl.title,
        subtitle: pl.channelTitle || 'Playlist',
        icon: ListVideo,
        onSelect: closeAnd(() => navigate(`/watch/playlist/${pl.id}`)),
      });
    }

    for (const vid of data.videos.slice(0, 25)) {
      items.push({
        id: `vid-${vid.id}`,
        group: 'Videos',
        title: vid.title,
        subtitle: vid.channelTitle || 'Saved Video',
        icon: Radio,
        onSelect: closeAnd(() => navigate(`/watch/video/${vid.id}`)),
      });
    }

    return items;
  }, [
    authMode,
    isAllowed,
    showMonitorNav,
    data.channels,
    data.playlists,
    data.videos,
    isDark,
    navigate,
    onOpenAddPlaylist,
    onOpenAddVideo,
    openTour,
    setCommandPaletteOpen,
    setShortcutsOpen,
    sortedCategories,
    syncNow,
    updateSettings,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          (item.subtitle ?? '').toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 18);
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCommandPaletteOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [commandPaletteOpen, filtered, selectedIndex, setCommandPaletteOpen]);

  return (
    <AnimatePresence>
      {commandPaletteOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommandPaletteOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.16 }}
            className="surface-card w-full max-w-xl overflow-hidden rounded-2xl shadow-2xl"
          >
            <div
              className="flex items-center gap-2.5 px-4 py-3 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                ref={inputRef}
                name="commandPaletteQuery"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a command, category, playlist, or video..."
                className="w-full bg-transparent text-sm focus:outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              <kbd
                className="font-mono-stats shrink-0 rounded border px-1.5 py-0.5 text-[10px]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                ESC
              </kbd>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
              {filtered.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No matching commands or saved items for &ldquo;{query.trim()}&rdquo;.
                  </p>
                  {query.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const q = query.trim();
                        setCommandPaletteOpen(false);
                        navigate(`/search?q=${encodeURIComponent(q)}&mode=youtube`);
                      }}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Search YouTube for &ldquo;{query.trim()}&rdquo;
                    </button>
                  )}
                </div>
              ) : (
                filtered.map((item, index) => {
                  const Icon = item.icon;
                  const active = index === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(index)}
                      onClick={item.onSelect}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-zinc-900/8 dark:bg-white/10'
                          : 'hover:bg-zinc-900/4 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-rose-500' : ''
                          }`}
                          style={active ? undefined : { color: 'var(--text-muted)' }}
                        />
                        <span className="min-w-0">
                          <span
                            className="block truncate text-xs font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {item.title}
                          </span>
                          {item.subtitle && (
                            <span
                              className="block truncate text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {item.subtitle}
                            </span>
                          )}
                        </span>
                      </span>
                      <span
                        className="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {item.group}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div
              className="flex items-center justify-between px-4 py-2 text-[11px] border-t"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-muted)',
              }}
            >
              <span>↑↓ Navigate • ↵ Select</span>
              <span className="font-mono-stats">⌘K / Ctrl+K</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
