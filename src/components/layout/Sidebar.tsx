import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  ChevronDown,
  Clock,
  FolderOpen,
  Heart,
  History,
  Home,
  ListVideo,
  Play,
  PlaySquare,
  Plus,
  Radio,
  Settings,
  ShieldCheck,
  Tv,
  X,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { useMonitor } from '../../context/MonitorContext';
import {
  loadSidebarSectionPrefs,
  saveSidebarSectionPrefs,
  type SidebarSectionPrefs,
} from '../../services/indexedDbService';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { getCategoryIcon } from '../../utils/icons';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenAddCategory: () => void;
}

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof Home;
  end?: boolean;
}

export function Sidebar({ mobileOpen, onCloseMobile, onOpenAddCategory }: SidebarProps) {
  const { data, sortedCategories, getCategoryCounts } = useLearning();
  const { isAllowed, showMonitorNav } = useMonitor();
  const { t, tf } = useLanguage();
  const collapsed = data.settings.sidebarCollapsed;

  const workspaceNav: NavItem[] = [
    { to: '/', label: t.nav.home, shortLabel: t.nav.home, icon: Home, end: true },
    { to: '/channels', label: t.nav.myChannels, shortLabel: 'Channels', icon: Tv },
    { to: '/playlists', label: t.nav.myPlaylists, shortLabel: 'Playlists', icon: ListVideo },
    { to: '/videos', label: t.nav.savedVideos, shortLabel: 'Videos', icon: PlaySquare },
  ];

  const libraryNav: NavItem[] = [
    { to: '/dashboard', label: t.nav.studyDashboard, shortLabel: 'Dashboard', icon: BarChart3 },
    ...(showMonitorNav
      ? [
          {
            to: '/monitor',
            label: isAllowed ? t.nav.studyMonitor : t.nav.sharedProfiles,
            shortLabel: isAllowed ? 'Monitor' : 'Shared',
            icon: ShieldCheck,
          },
        ]
      : []),
    { to: '/watch-later', label: t.nav.watchLater, shortLabel: 'Later', icon: Clock },
    { to: '/recent', label: t.nav.recentlyWatched, shortLabel: 'Recent', icon: History },
    { to: '/favorites', label: t.nav.favorites, shortLabel: 'Favorites', icon: Heart },
    { to: '/categories', label: t.nav.allCategories, shortLabel: 'Subjects', icon: FolderOpen },
  ];
  const location = useLocation();
  const [showAllChannels, setShowAllChannels] = useState(false);
  const [sectionPrefs, setSectionPrefs] = useState<SidebarSectionPrefs>(() =>
    loadSidebarSectionPrefs()
  );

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

  const toggleSection = (key: keyof SidebarSectionPrefs) => {
    setSectionPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveSidebarSectionPrefs(next);
      return next;
    });
  };

  const renderNavSection = (
    title: string,
    items: NavItem[],
    isCollapsed: boolean,
    isMobile: boolean
  ) => (
    <div className="space-y-1">
      {!isCollapsed && (
        <p
          className="px-3 pb-1 text-[10px] font-semibold tracking-wider uppercase"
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
                `relative flex items-center rounded-xl transition-colors ${
                  isCollapsed
                    ? 'flex-col justify-center gap-1 px-1 py-2.5'
                    : 'gap-3 px-3 py-2 text-sm font-medium'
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
                    <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-rose-500" />
                  )}
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-rose-500' : 'opacity-85'
                    }`}
                  />
                  {isCollapsed ? (
                    <span className="max-w-[62px] truncate text-center text-[10px] font-medium leading-tight">
                      {item.shortLabel}
                    </span>
                  ) : (
                    <span className="truncate">{item.label}</span>
                  )}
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
    const channelsExpanded = !sectionPrefs.channelsCollapsed;
    const categoriesExpanded = !sectionPrefs.categoriesCollapsed;

    return (
      <div className="flex h-full flex-col">
        {/* Mobile Drawer Header only (desktop logo & hamburger live anchored in top Header) */}
        {isMobile && (
          <div
            className="flex h-16 shrink-0 items-center justify-between px-4"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <NavLink
              to="/"
              onClick={onCloseMobile}
              className="flex items-center gap-2.5 overflow-hidden"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              </div>
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-semibold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t.common.appName}
                </p>
                <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t.common.tagline}
                </p>
              </div>
            </NavLink>

            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="rounded-full p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Scrollable YouTube-Familiar Left Navigation Rail */}
        <div
          className={`flex-1 overflow-y-auto space-y-3 ${
            isCollapsed ? 'px-1.5 py-2.5' : 'px-2.5 py-3'
          }`}
        >
          <nav
            data-tour={!isMobile ? 'sidebar-nav' : undefined}
            className="space-y-3"
            aria-label="Main navigation"
          >
            {renderNavSection(t.nav.workspace, workspaceNav, isCollapsed, isMobile)}

            <div className="pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              {renderNavSection(t.nav.library, libraryNav, isCollapsed, isMobile)}
            </div>
          </nav>

          {/* YouTube Subscriptions-Style Collapsible Saved Channels (expanded view) */}
          {!isCollapsed && data.channels.length > 0 && (
            <div
              className="pt-2.5"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div className="mb-1 flex items-center justify-between px-2">
                <button
                  type="button"
                  onClick={() => toggleSection('channelsCollapsed')}
                  aria-expanded={channelsExpanded}
                  className="flex flex-1 items-center gap-1.5 rounded-lg px-1 py-1 text-left transition-colors hover:bg-zinc-900/4 dark:hover:bg-white/5 cursor-pointer"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                      channelsExpanded ? 'rotate-0' : '-rotate-90'
                    }`}
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <span
                    className="text-[11px] font-semibold tracking-wider uppercase"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {t.nav.myChannels}
                  </span>
                </button>
                <NavLink
                  to="/channels"
                  onClick={isMobile ? onCloseMobile : undefined}
                  className="rounded-md px-1.5 py-0.5 text-[11px] font-medium hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  All ({data.channels.length})
                </NavLink>
              </div>

              <AnimatePresence initial={false}>
                {channelsExpanded && (
                  <motion.div
                    key="sidebar-channels-list"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-0.5 pt-0.5">
                      {(showAllChannels ? data.channels : data.channels.slice(0, 6)).map((ch) => {
                        const isActive = location.pathname === `/channel/${ch.id}`;
                        return (
                          <NavLink
                            key={ch.id}
                            to={`/channel/${ch.id}`}
                            onClick={isMobile ? onCloseMobile : undefined}
                            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors ${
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
                            <span className="truncate">{ch.name}</span>
                          </NavLink>
                        );
                      })}

                      {data.channels.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAllChannels((prev) => !prev)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-zinc-900/4 dark:hover:bg-white/5 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {showAllChannels
                            ? t.nav.showFewer
                            : tf(t.nav.showMoreCount, { count: data.channels.length - 6 })}
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Collapsible My Learning Categories (expanded view) */}
          {!isCollapsed && (
            <div
              className="pt-2.5"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div className="mb-1 flex items-center justify-between px-2">
                <button
                  type="button"
                  onClick={() => toggleSection('categoriesCollapsed')}
                  aria-expanded={categoriesExpanded}
                  className="flex flex-1 min-w-0 items-center gap-1.5 rounded-lg px-1 py-1 text-left transition-colors hover:bg-zinc-900/4 dark:hover:bg-white/5 cursor-pointer"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                      categoriesExpanded ? 'rotate-0' : '-rotate-90'
                    }`}
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <span
                    className="truncate text-[10px] font-semibold tracking-wider uppercase"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {t.nav.myLearningCategories}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAddCategory();
                  }}
                  title="New category"
                  aria-label="New category"
                  className="rounded-md p-1 transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <AnimatePresence initial={false}>
                {categoriesExpanded && (
                  <motion.div
                    key="sidebar-categories-list"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-0.5 pt-0.5">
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
                            className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors ${
                              isActive
                                ? 'bg-zinc-900/8 font-medium text-zinc-950 dark:bg-white/10 dark:text-zinc-50'
                                : 'hover:bg-zinc-900/4 dark:hover:bg-white/5'
                            }`}
                            style={isActive ? undefined : { color: 'var(--text-secondary)' }}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <Icon className={`h-3.5 w-3.5 shrink-0 ${accent.pillText}`} />
                              <span className="truncate">{category.name}</span>
                            </span>
                            <span
                              className="font-mono-stats shrink-0 rounded-md px-1.5 py-0.5 text-[11px]"
                              style={{
                                backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
                                color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                              }}
                            >
                              {counts.total}
                            </span>
                          </NavLink>
                        );
                      })}

                      {sortedCategories.length === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isMobile) onCloseMobile();
                            onOpenAddCategory();
                          }}
                          className="mx-1 mt-1 flex w-[calc(100%-8px)] items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-left text-[13px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                          style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                          <span className="truncate">{t.nav.createFirstSubjectShort}</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Settings shortcut inside rail */}
          <div className="pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <NavLink
              to="/settings"
              data-tour={!isMobile ? 'sidebar-settings' : undefined}
              onClick={isMobile ? onCloseMobile : undefined}
              title={isCollapsed ? 'Settings' : undefined}
              className={({ isActive }) =>
                `relative flex items-center rounded-xl transition-colors ${
                  isCollapsed
                    ? 'flex-col justify-center gap-1 px-1 py-2.5'
                    : 'gap-3 px-3 py-2 text-sm font-medium'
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
                    <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-rose-500" />
                  )}
                  <Settings
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-rose-500' : 'opacity-85'
                    }`}
                  />
                  {isCollapsed ? (
                    <span className="max-w-[62px] truncate text-center text-[10px] font-medium leading-tight">
                      {t.nav.settings}
                    </span>
                  ) : (
                    <span>{t.nav.settings}</span>
                  )}
                </>
              )}
            </NavLink>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden shrink-0 transition-[width] duration-200 ease-out lg:block ${
          collapsed ? 'w-[72px]' : 'w-[240px]'
        }`}
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderRight: '1px solid var(--border-subtle)',
        }}
      >
        <div className="sticky top-16 h-[calc(100vh-4rem)]">{renderSidebarContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 h-full w-[272px] max-w-[85vw] shadow-2xl"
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
