import { MotionConfig } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { LearningProvider, useLearning } from './context/LearningContext';
import { MonitorProvider } from './context/MonitorContext';

const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const MainLayout = lazy(() =>
  import('./components/layout/MainLayout').then((m) => ({ default: m.MainLayout }))
);
const Dashboard = lazy(() =>
  import('./pages/Dashboard').then((m) => ({ default: m.Dashboard }))
);

const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage }))
);
const CategoryPage = lazy(() =>
  import('./pages/CategoryPage').then((m) => ({ default: m.CategoryPage }))
);
const ChannelPage = lazy(() =>
  import('./pages/ChannelPage').then((m) => ({ default: m.ChannelPage }))
);
const ChannelsPage = lazy(() =>
  import('./pages/ChannelsPage').then((m) => ({ default: m.ChannelsPage }))
);
const FavoritesPage = lazy(() =>
  import('./pages/FavoritesPage').then((m) => ({ default: m.FavoritesPage }))
);
const PlayerPage = lazy(() =>
  import('./pages/PlayerPage').then((m) => ({ default: m.PlayerPage }))
);
const PlaylistsPage = lazy(() =>
  import('./pages/PlaylistsPage').then((m) => ({ default: m.PlaylistsPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const RecentPage = lazy(() =>
  import('./pages/RecentPage').then((m) => ({ default: m.RecentPage }))
);
const SavedVideosPage = lazy(() =>
  import('./pages/SavedVideosPage').then((m) => ({ default: m.SavedVideosPage }))
);
const SearchPage = lazy(() =>
  import('./pages/SearchPage').then((m) => ({ default: m.SearchPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const UserDashboardPage = lazy(() =>
  import('./pages/UserDashboardPage').then((m) => ({ default: m.UserDashboardPage }))
);
const WatchLaterPage = lazy(() =>
  import('./pages/WatchLaterPage').then((m) => ({ default: m.WatchLaterPage }))
);
const MonitorHubPage = lazy(() =>
  import('./pages/MonitorHubPage').then((m) => ({ default: m.MonitorHubPage }))
);
const PublicMonitorProfilePage = lazy(() =>
  import('./pages/PublicMonitorProfilePage').then((m) => ({ default: m.PublicMonitorProfilePage }))
);

function RouteLoadingFallback() {
  return (
    <div
      className="flex min-h-[40vh] w-full items-center justify-center py-12"
      style={{ color: 'var(--text-muted)' }}
    >
      <Loader2 className="h-5 w-5 animate-spin text-rose-500" />
    </div>
  );
}

function ProtectedWorkspace() {
  const { authMode } = useAuth();

  if (authMode === 'unauthenticated') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AuthPage />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <MainLayout>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/dashboard" element={<UserDashboardPage />} />
            <Route path="/my-dashboard" element={<Navigate to="/dashboard" replace />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/category/:id" element={<CategoryPage />} />
            <Route path="/playlists" element={<PlaylistsPage />} />
            <Route path="/videos" element={<SavedVideosPage />} />
            <Route path="/channels" element={<ChannelsPage />} />
            <Route path="/channel/external/:channelId" element={<ChannelPage />} />
            <Route path="/channel/:id" element={<ChannelPage />} />
            <Route path="/watch-later" element={<WatchLaterPage />} />
            <Route path="/recent" element={<RecentPage />} />
            <Route path="/favorites" element={<FavoritesPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/watch/:type/:id" element={<PlayerPage />} />
            <Route path="/monitor" element={<MonitorHubPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </MainLayout>
    </Suspense>
  );
}

function AppRoutes() {
  const { data } = useLearning();
  const resolvedTheme =
    data.settings.theme === 'system'
      ? typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : data.settings.theme;

  return (
    <>
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/u/:handle" element={<PublicMonitorProfilePage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="*" element={<ProtectedWorkspace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster
        position="bottom-right"
        theme={resolvedTheme}
        toastOptions={{
          style: {
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          },
        }}
      />
    </>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <MonitorProvider>
          <LearningProvider>
            <LanguageProvider>
              <AppRoutes />
            </LanguageProvider>
          </LearningProvider>
        </MonitorProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
