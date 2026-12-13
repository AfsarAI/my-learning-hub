import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { MainLayout } from './components/layout/MainLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { LearningProvider, useLearning } from './context/LearningContext';
import { AuthPage } from './pages/AuthPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { CategoryPage } from './pages/CategoryPage';
import { ChannelPage } from './pages/ChannelPage';
import { ChannelsPage } from './pages/ChannelsPage';
import { Dashboard } from './pages/Dashboard';
import { FavoritesPage } from './pages/FavoritesPage';
import { PlayerPage } from './pages/PlayerPage';
import { PlaylistsPage } from './pages/PlaylistsPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { RecentPage } from './pages/RecentPage';
import { SavedVideosPage } from './pages/SavedVideosPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { TermsPage } from './pages/TermsPage';
import { UserDashboardPage } from './pages/UserDashboardPage';
import { WatchLaterPage } from './pages/WatchLaterPage';

function ProtectedWorkspace() {
  const { authMode } = useAuth();

  if (authMode === 'unauthenticated') {
    return <AuthPage />;
  }

  return (
    <MainLayout>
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
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </MainLayout>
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
        <Routes>
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="*" element={<ProtectedWorkspace />} />
        </Routes>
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
        <LearningProvider>
          <LanguageProvider>
            <AppRoutes />
          </LanguageProvider>
        </LearningProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
