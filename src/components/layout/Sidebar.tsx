import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Clock,
  FolderOpen,
  Heart,
  History,
  Home,
  ListVideo,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  PlaySquare,
  Plus,
  Radio,
  Search,
  Settings,
  Tv,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLearning, useSyncStatus } from '../../context/LearningContext';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { getCategoryIcon } from '../../utils/icons';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenAddCategory: () => void;
}

const WORKSPACE_NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/channels', label: 'My Channels', icon: Tv },
  { to: '/playlists', label: 'My Playlists', icon: ListVideo },
  { to: '/videos', label: 'Saved Videos', icon: PlaySquare },
  { to: '/search', label: 'Search YouTube', icon: Search },
];

const LIBRARY_NAV = [
  { to: '/my-dashboard', label: 'My Study Dashboard', icon: BarChart3 },
  { to: '/watch-later', label: 'Watch Later', icon: Clock },
  { to: '/recent', label: 'Recently Watched', icon: History },
  { to: '/favorites', label: 'Favorites', icon: Heart },
  { to: '/categories', label: 'All Categories', icon: FolderOpen },
];

export function Sidebar({ mobileOpen, onCloseMobile, onOpenAddCategory }: SidebarProps) {
  const { authMode, user, isAuthenticating, signInWithGoogle, exitGuestMode, signOut } = useAuth();
  const { data, firstName, sortedCategories, getCategoryCounts, updateSettings } = useLearning();
  const { syncStatus } = useSyncStatus();
  const collapsed = data.settings.sidebarCollapsed;
  const location = useLocation();
  const [showAllChannels, setShowAllChannels] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [mobileOpen, onCloseMobile]);

  const toggleCollapsed = () => {
    updateSettings({ sidebarCollapsed: !collapsed });
  };

  const renderNavSection = (
    title: string,
    items: { to: string; label: string; icon: typeof Home; end?: boolean }[],
    isCollapsed: boolean,
    isMobile: boolean
  ) => (
    <div className="space-y-1">
      {!isCollapsed && (
        <p
          className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider uppercase"
          style={{ color: 'var(--text-muted)' }}
        >
          {title}
        </p>
      )}
      <div className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={isMobile ? onCloseMobile : undefined}
              title={isCollapsed ? item.label : undefined}
              className={({ isActive }) =>
                `relative flex items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isCollapsed ? 'justify-center' : 'gap-3'
                } ${
                  isActive
                    ? 'bg-zinc-900/8 text-zinc-950 dark:bg-white/10 dark:text-zinc-50'
                    : 'hover:bg-zinc-900/4 dark:hover:bg-white/5'
                }`
              }
              style={({ isActive }) => (isActive ? undefined : { color: 'var(--text-secondary)' })}
            >
              {({ isActive }) => (
                <>
                  {isActive && !isCollapsed && (
                    <span className="absolute left-0 top-2.5 bottom-2.5 w-0.5 rounded-r bg-rose-500" />
                  )}
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-rose-500' : 'opacity-80'
                    }`}
                  />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </div>
  );

  const renderSidebarContent = (isMobile: boolean) => {
    const isCollapsed = isMobile ? false : collapsed;

    return (
      <div className="flex h-full flex-col">
        {/* Brand */}
        <div
          className={`flex h-16 shrink-0 items-center ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <NavLink
            to="/"
            onClick={isMobile ? onCloseMobile : undefined}
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white shadow-xs">
              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-semibold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  My Learning Hub
                </p>
                <p className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Distraction-free YouTube
                </p>
              </div>
            )}
          </NavLink>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Scrollable YouTube-Familiar Left Navigation Rail */}
        <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-3">
          {isCollapsed && !isMobile && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="rounded-lg p-2 transition-colors hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          <nav
            data-tour={!isMobile ? 'sidebar-nav' : undefined}
            className="space-y-3"
            aria-label="Main navigation"
          >
            {renderNavSection('Workspace', WORKSPACE_NAV, isCollapsed, isMobile)}

            <div className="pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              {renderNavSection('Library', LIBRARY_NAV, isCollapsed, isMobile)}
            </div>
          </nav>

          {/* YouTube Subscriptions-Style Saved Channels */}
          {data.channels.length > 0 && (
            <div
              className="pt-2.5"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              {!isCollapsed && (
                <div className="mb-1.5 flex items-center justify-between px-3">
                  <span
                    className="text-[11px] font-semibold tracking-wider uppercase"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    My Channels
                  </span>
                  <NavLink
                    to="/channels"
                    onClick={isMobile ? onCloseMobile : undefined}
                    className="text-[11px] font-medium hover:underline"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    All ({data.channels.length})
                  </NavLink>
                </div>
              )}

              <div className="space-y-0.5">
                {(showAllChannels ? data.channels : data.channels.slice(0, 6)).map((ch) => {
                  const isActive = location.pathname === `/channel/${ch.id}`;
                  return (
                    <NavLink
                      key={ch.id}
                      to={`/channel/${ch.id}`}
                      onClick={isMobile ? onCloseMobile : undefined}
                      title={isCollapsed ? ch.name : undefined}
                      className={`flex items-center rounded-xl px-3 py-2 text-sm transition-colors ${
                        isCollapsed ? 'justify-center' : 'gap-2.5'
                      } ${
                        isActive
                          ? 'bg-zinc-900/8 font-medium text-zinc-950 dark:bg-white/10 dark:text-zinc-50'
                          : 'hover:bg-zinc-900/4 dark:hover:bg-white/5'
                      }`}
                      style={isActive ? undefined : { color: 'var(--text-secondary)' }}
                    >
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        {ch.avatarUrl ? (
                          <img
                            src={ch.avatarUrl}
                            alt={ch.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Radio className="h-3 w-3 text-rose-500" />
                        )}
                      </span>
                      {!isCollapsed && <span className="truncate">{ch.name}</span>}
                    </NavLink>
                  );
                })}

                {!isCollapsed && data.channels.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllChannels((prev) => !prev)}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-zinc-900/4 dark:hover:bg-white/5 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showAllChannels
                      ? 'Show fewer channels'
                      : `Show ${data.channels.length - 6} more`}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* My Learning Categories */}
          <div
            className="pt-2.5"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            {!isCollapsed && (
              <div className="mb-1.5 flex items-center justify-between px-2.5">
                <span
                  className="text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--text-muted)' }}
                >
                  My Learning Categories
                </span>
                <button
                  type="button"
                  onClick={onOpenAddCategory}
                  title="New category"
                  aria-label="New category"
                  className="rounded-md p-1 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="space-y-0.5">
              {sortedCategories.map((category, idx) => {
                const Icon = getCategoryIcon(category.icon);
                const accent = getCategoryAccent(category.accent, category.id, idx);
                const counts = getCategoryCounts(category.id);
                const isActive = location.pathname === `/category/${category.id}`;
                return (
                  <NavLink
                    key={category.id}
                    to={`/category/${category.id}`}
                    onClick={isMobile ? onCloseMobile : undefined}
                    title={isCollapsed ? `${category.name} (${counts.total})` : undefined}
                    className={`flex items-center rounded-xl px-3 py-2 text-sm transition-colors ${
                      isCollapsed ? 'justify-center' : 'justify-between gap-2'
                    } ${
                      isActive
                        ? 'bg-zinc-900/8 font-medium text-zinc-950 dark:bg-white/10 dark:text-zinc-50'
                        : 'hover:bg-zinc-900/4 dark:hover:bg-white/5'
                    }`}
                    style={isActive ? undefined : { color: 'var(--text-secondary)' }}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className={`h-3.5 w-3.5 shrink-0 ${accent.pillText}`} />
                      {!isCollapsed && <span className="truncate">{category.name}</span>}
                    </span>
                    {!isCollapsed && (
                      <span
                        className="font-mono-stats shrink-0 rounded-md px-1.5 py-0.5 text-[11px]"
                        style={{
                          backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
                          color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                      >
                        {counts.total}
                      </span>
                    )}
                  </NavLink>
                );
              })}

              {sortedCategories.length === 0 && !isCollapsed && (
                <p className="px-2.5 py-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  No categories yet.
                </p>
              )}
            </div>
          </div>

          {/* Settings shortcut inside rail */}
          <div className="pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <NavLink
              to="/settings"
              onClick={isMobile ? onCloseMobile : undefined}
              title={isCollapsed ? 'Settings' : undefined}
              className={({ isActive }) =>
                `flex items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isCollapsed ? 'justify-center' : 'gap-3'
                } ${
                  isActive
                    ? 'bg-zinc-900/8 text-zinc-950 dark:bg-white/10 dark:text-zinc-50'
                    : 'hover:bg-zinc-900/4 dark:hover:bg-white/5'
                }`
              }
              style={({ isActive }) => (isActive ? undefined : { color: 'var(--text-secondary)' })}
            >
              {({ isActive }) => (
                <>
                  <Settings className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-rose-500' : 'opacity-80'}`} />
                  {!isCollapsed && <span>Settings</span>}
                </>
              )}
            </NavLink>
          </div>
        </div>

        {/* User Profile / Session Footer */}
        <div
          className="shrink-0 p-2.5"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          {isCollapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt={firstName}
                  className="h-7 w-7 rounded-full object-cover border"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
              ) : (
                <div
                  className="flex h-7 w-7 items-center justify-center rounded-full border"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  <User className="h-3.5 w-3.5" />
                </div>
              )}

              {authMode === 'guest' ? (
                <>
                  <button
                    type="button"
                    disabled={isAuthenticating}
                    onClick={() => void signInWithGoogle()}
                    title="Sign in with Google"
                    aria-label="Sign in with Google"
                    className="rounded-lg p-1.5 text-amber-500 transition-colors hover:bg-amber-500/15 cursor-pointer disabled:opacity-60"
                  >
                    <LogIn className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={exitGuestMode}
                    title="Exit Guest Mode"
                    aria-label="Exit Guest Mode"
                    className="rounded-lg p-1.5 transition-colors hover:bg-rose-500/12 hover:text-rose-500 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={signOut}
                  title="Sign Out"
                  aria-label="Sign out"
                  className="rounded-lg p-1.5 transition-colors hover:bg-rose-500/12 hover:text-rose-500 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <div
              className="rounded-xl border p-2.5"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-2.5">
                {user?.picture ? (
                  <img
                    src={user.picture}
                    alt={firstName}
                    className="h-8 w-8 shrink-0 rounded-full object-cover border"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                ) : (
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <User className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {authMode === 'guest' ? 'Guest Explorer' : firstName}
                  </p>
                  <p className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {authMode === 'guest'
                      ? 'Temporary session • Unsaved'
                      : user?.email ||
                        (syncStatus === 'synced' ? 'Synced to Google Drive' : 'Google Account')}
                  </p>
                </div>
              </div>

              {authMode === 'guest' ? (
                <div className="mt-2.5 flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={isAuthenticating}
                    onClick={() => {
                      if (isMobile) onCloseMobile();
                      void signInWithGoogle();
                    }}
                    className="btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in with Google
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isMobile) onCloseMobile();
                      exitGuestMode();
                    }}
                    className="btn-secondary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium hover:text-rose-500 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Exit Guest Mode
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (isMobile) onCloseMobile();
                    signOut();
                  }}
                  className="btn-secondary mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium hover:text-rose-500 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden shrink-0 transition-[width] duration-200 ease-out lg:block ${
          collapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderRight: '1px solid var(--border-subtle)',
        }}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 h-full w-[280px] max-w-[85vw] shadow-2xl"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderRight: '1px solid var(--border-subtle)',
            }}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
