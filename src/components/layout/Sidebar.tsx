import { NavLink, useLocation } from 'react-router-dom';
import {
  Clock,
  FolderOpen,
  Heart,
  History,
  LayoutDashboard,
  ListVideo,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  PlaySquare,
  Plus,
  Search,
  Settings,
  Tv,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLearning } from '../../context/LearningContext';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { getCategoryIcon } from '../../utils/icons';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenAddCategory: () => void;
}

const PRIMARY_NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/categories', label: 'All Categories', icon: FolderOpen },
  { to: '/playlists', label: 'My Playlists', icon: ListVideo },
  { to: '/videos', label: 'Saved Videos', icon: PlaySquare },
  { to: '/channels', label: 'My Channels', icon: Tv },
  { to: '/watch-later', label: 'Watch Later', icon: Clock },
  { to: '/recent', label: 'Recently Watched', icon: History },
  { to: '/favorites', label: 'Favorites', icon: Heart },
  { to: '/search', label: 'Search YouTube', icon: Search },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ mobileOpen, onCloseMobile, onOpenAddCategory }: SidebarProps) {
  const { authMode, user, signInWithGoogle, signOut } = useAuth();
  const { data, firstName, sortedCategories, getCategoryCounts, updateSettings } = useLearning();
  const collapsed = data.settings.sidebarCollapsed;
  const location = useLocation();

  const toggleCollapsed = () => {
    updateSettings({ sidebarCollapsed: !collapsed });
  };

  const renderSidebarContent = (isMobile: boolean) => {
    const isCollapsed = isMobile ? false : collapsed;

    return (
      <div className="flex h-full flex-col">
        {/* Brand */}
        <div
          className={`flex h-15 shrink-0 items-center ${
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
                <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Focused study workspace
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

        {/* Scrollable nav */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3">
          {isCollapsed && !isMobile && (
            <div className="mb-2 flex justify-center">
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

          <nav className="space-y-0.5" aria-label="Main navigation">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={isMobile ? onCloseMobile : undefined}
                  title={isCollapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                      isCollapsed ? 'justify-center' : 'gap-2.5'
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
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-rose-500' : 'opacity-80'
                        }`}
                      />
                      {!isCollapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Custom categories section */}
          <div
            className="mt-5 pt-4"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            {!isCollapsed && (
              <div className="mb-2 flex items-center justify-between px-2.5">
                <span
                  className="text-[11px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Categories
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
                    className={`flex items-center rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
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
        </div>

        {/* User Profile / Session Footer */}
        <div
          className="shrink-0 p-2.5"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          {isCollapsed ? (
            <div className="flex flex-col items-center gap-2">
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
              <button
                type="button"
                onClick={authMode === 'guest' ? () => void signInWithGoogle() : signOut}
                title={authMode === 'guest' ? 'Sign in with Google' : 'Sign out'}
                aria-label={authMode === 'guest' ? 'Sign in with Google' : 'Sign out'}
                className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {authMode === 'guest' ? <LogIn className="h-4 w-4" /> : <LogOut className="h-4 w-4" />}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
              <div className="flex min-w-0 items-center gap-2.5">
                {user?.picture ? (
                  <img
                    src={user.picture}
                    alt={firstName}
                    className="h-7 w-7 shrink-0 rounded-full object-cover border"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                ) : (
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <User className="h-3.5 w-3.5" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {authMode === 'guest' ? 'Guest Explorer' : firstName}
                  </p>
                  <p className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {authMode === 'guest' ? 'Temporary session' : user?.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (isMobile) onCloseMobile();
                  if (authMode === 'guest') {
                    void signInWithGoogle();
                  } else {
                    signOut();
                  }
                }}
                title={authMode === 'guest' ? 'Sign in with Google' : 'Sign out'}
                aria-label={authMode === 'guest' ? 'Sign in with Google' : 'Sign out'}
                className="shrink-0 rounded-md p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {authMode === 'guest' ? <LogIn className="h-3.5 w-3.5" /> : <LogOut className="h-3.5 w-3.5" />}
              </button>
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
          collapsed ? 'w-[68px]' : 'w-[256px]'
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
