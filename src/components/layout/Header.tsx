import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BarChart3,
  ChevronDown,
  Compass,
  Keyboard,
  ListVideo,
  LogIn,
  LogOut,
  Menu,
  Play,
  PlaySquare,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Tv,
  User,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { useMonitor } from '../../context/MonitorContext';
import { LanguageSwitcher } from '../common/LanguageSwitcher';
import { SyncStatusPill } from '../common/SyncStatusPill';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  onToggleSidebar?: () => void;
  sidebarCollapsed?: boolean;
  onOpenAddPlaylist: () => void;
  onOpenAddVideo: () => void;
  onOpenAddChannel: () => void;
}

export function Header({
  onOpenMobileMenu,
  onToggleSidebar,
  sidebarCollapsed = false,
  onOpenAddPlaylist,
  onOpenAddVideo,
  onOpenAddChannel,
}: HeaderProps) {
  const { authMode, user, isAuthenticating, signInWithGoogle, exitGuestMode, signOut } = useAuth();
  const { isAllowed, showMonitorNav } = useMonitor();
  const { t } = useLanguage();
  const {
    firstName,
    setCommandPaletteOpen,
    setShortcutsOpen,
    openTour,
  } = useLearning();
  const navigate = useNavigate();
  const location = useLocation();

  const [headerSearch, setHeaderSearch] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const addMenuRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (location.pathname === '/search') {
      const params = new URLSearchParams(location.search);
      setHeaderSearch(params.get('q') ?? '');
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!accountMenuOpen && !addMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (accountMenuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
      if (addMenuOpen && addMenuRef.current && !addMenuRef.current.contains(target)) {
        setAddMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
        setAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [accountMenuOpen, addMenuOpen]);

  const handleHeaderSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = headerSearch.trim();
    if (!q) {
      setCommandPaletteOpen(true);
      return;
    }
    setMobileSearchOpen(false);
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <header
      className="sticky top-0 z-40 w-full backdrop-blur-xs"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 94%, transparent)',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <div className="flex h-16 items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 lg:px-6">
        {/* Far Left (Anchored): Hamburger Toggle + Brand Logo */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            data-tour="mobile-menu-trigger"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="rounded-full p-2 transition-colors hover:bg-black/6 dark:hover:bg-white/10 lg:hidden cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Menu className="h-5 w-5" />
          </button>

          {onToggleSidebar && (
            <button
              type="button"
              data-tour="sidebar-toggle-trigger"
              onClick={onToggleSidebar}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!sidebarCollapsed}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex items-center justify-center rounded-full p-2 transition-colors hover:bg-black/6 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <Link
            to="/"
            className="flex items-center gap-2.5 shrink-0"
            aria-label="My Learning Hub Home"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
            </div>
            <div className="hidden min-[400px]:flex flex-col leading-tight">
              <span
                className="whitespace-nowrap text-sm sm:text-[15px] font-semibold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {t.common.appName}
              </span>
              <span
                className="hidden md:block whitespace-nowrap text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {t.common.tagline}
              </span>
            </div>
          </Link>
        </div>

      {/* Center: YouTube-Style Centered Search Bar */}
      <form
        onSubmit={handleHeaderSearchSubmit}
        data-tour="header-search"
        className="hidden sm:flex flex-1 max-w-2xl items-center mx-auto"
        role="search"
        aria-label="Search library or YouTube"
      >
        <div
          className="flex w-full items-center rounded-full border transition-all focus-within:border-[var(--border-strong)] focus-within:shadow-sm"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Search
            className="ml-4 h-4 w-4 shrink-0 opacity-65"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            ref={desktopSearchInputRef}
            id="header-search-input"
            name="headerSearch"
            aria-label={t.header.searchPlaceholder}
            type="text"
            value={headerSearch}
            onChange={(e) => setHeaderSearch(e.target.value)}
            placeholder={t.header.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm focus:outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          {headerSearch && (
            <button
              type="button"
              onClick={() => {
                setHeaderSearch('');
                desktopSearchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="mr-1 rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="Open Command Palette (Ctrl+K)"
            className="font-mono-stats hidden md:inline-flex items-center rounded-full border px-2 py-0.5 mr-1.5 text-[11px] hover:opacity-80 cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-muted)',
            }}
          >
            Ctrl K
          </button>
          <button
            type="submit"
            title="Search"
            aria-label="Submit search"
            className="flex h-9 w-12 items-center justify-center rounded-r-full border-l transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Search className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Right: Compact Action Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Mobile Quick Search Toggle */}
        <button
          type="button"
          data-tour="mobile-search-trigger"
          onClick={() => {
            setMobileSearchOpen((prev) => {
              const next = !prev;
              if (next) {
                window.setTimeout(() => mobileSearchInputRef.current?.focus(), 30);
              }
              return next;
            });
          }}
          aria-label="Search library or YouTube"
          aria-expanded={mobileSearchOpen}
          className="btn-secondary rounded-lg p-2 sm:hidden cursor-pointer"
        >
          <Search className="h-4 w-4" />
        </button>

        {/* Subtle Sync Status Pill */}
        <div className="hidden md:flex items-center">
          <SyncStatusPill />
        </div>

        {/* + Add Menu (Video / Playlist / Channel) */}
        <div ref={addMenuRef} data-tour="add-actions" className="relative">
          <button
            type="button"
            onClick={() => setAddMenuOpen((prev) => !prev)}
            aria-expanded={addMenuOpen}
            aria-haspopup="menu"
            className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.header.add}</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>

          <AnimatePresence>
            {addMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                role="menu"
                className="surface-card absolute right-0 mt-2 w-60 rounded-xl p-1.5 shadow-2xl z-50 space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenuOpen(false);
                    onOpenAddPlaylist();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <ListVideo className="h-4 w-4 text-rose-500 shrink-0" />
                  <div>
                    <p className="font-semibold">{t.header.addPlaylist}</p>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {t.header.addPlaylistDesc}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenuOpen(false);
                    onOpenAddVideo();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <PlaySquare className="h-4 w-4 text-emerald-500 shrink-0" />
                  <div>
                    <p className="font-semibold">{t.header.addVideo}</p>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {t.header.addVideoDesc}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenuOpen(false);
                    onOpenAddChannel();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Tv className="h-4 w-4 text-amber-500 shrink-0" />
                  <div>
                    <p className="font-semibold">{t.header.addChannel}</p>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {t.header.addChannelDesc}
                    </p>
                  </div>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Account & Session Menu */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            data-tour="account-menu-trigger"
            onClick={() => setAccountMenuOpen((prev) => !prev)}
            aria-label="Account and session menu"
            aria-expanded={accountMenuOpen}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-medium cursor-pointer"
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
            <span className="hidden xl:inline max-w-[90px] truncate">
              {authMode === 'guest' ? t.common.guest : firstName}
            </span>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>

          {accountMenuOpen && (
            <div
              className="surface-card absolute right-0 mt-2 w-68 rounded-xl p-1.5 shadow-2xl z-50"
              role="menu"
            >
              <div
                className="border-b px-2.5 py-2"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <p className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {authMode === 'guest' ? t.header.guestExplorer : firstName}
                </p>
                <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                  {authMode === 'guest'
                    ? t.header.guestSubtitle
                    : user?.email || t.header.signedInWithGoogle}
                </p>
              </div>

              <div className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                <LanguageSwitcher variant="dropdown" />
              </div>

              <div className="py-1 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    navigate('/dashboard');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                  role="menuitem"
                >
                  <BarChart3 className="h-4 w-4 text-rose-500" />
                  {t.nav.studyDashboard}
                </button>

                {showMonitorNav && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate('/monitor');
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                    style={{ color: 'var(--text-primary)' }}
                    role="menuitem"
                  >
                    <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    {isAllowed ? t.nav.studyMonitor : t.nav.sharedProfiles}
                  </button>
                )}

                <div
                  className="my-1 border-t"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />

                {authMode === 'guest' && (
                  <>
                    <button
                      type="button"
                      disabled={isAuthenticating}
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void signInWithGoogle();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm font-semibold text-amber-500 transition-colors hover:bg-amber-500/12 cursor-pointer disabled:opacity-60"
                      role="menuitem"
                    >
                      <LogIn className="h-4 w-4" />
                      {t.header.signInGoogle}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        exitGuestMode();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm font-medium text-rose-500 transition-colors hover:bg-rose-500/10 cursor-pointer"
                      role="menuitem"
                    >
                      <LogOut className="h-4 w-4" />
                      {t.header.exitGuest}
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
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  role="menuitem"
                >
                  <Settings className="h-4 w-4" />
                  {t.nav.settings}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    openTour();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  role="menuitem"
                >
                  <Compass className="h-4 w-4" />
                  {t.header.replayTour}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  role="menuitem"
                >
                  <span className="flex items-center gap-2">
                    <Keyboard className="h-4 w-4" />
                    {t.header.shortcuts}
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
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm font-medium text-rose-500 transition-colors hover:bg-rose-500/10 cursor-pointer"
                      role="menuitem"
                    >
                      <LogOut className="h-4 w-4" />
                      {t.header.signOut}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Expandable Mobile Search Row (<640px) */}
      {mobileSearchOpen && (
        <form
          onSubmit={handleHeaderSearchSubmit}
          className="flex items-center gap-2 border-t px-3.5 py-2.5 sm:hidden"
          style={{ borderColor: 'var(--border-subtle)' }}
          role="search"
          aria-label="Mobile search"
        >
          <div
            className="flex flex-1 items-center rounded-full border px-3 py-1.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="mr-2 h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              ref={mobileSearchInputRef}
              type="text"
              value={headerSearch}
              onChange={(e) => setHeaderSearch(e.target.value)}
              placeholder={t.header.searchPlaceholder}
              className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <button
            type="submit"
            className="btn-primary shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            {t.common.search}
          </button>
        </form>
      )}
    </header>
  );
}
