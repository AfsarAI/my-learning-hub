import { BarChart3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { StudyBotMascot } from '../common/StudyBotMascot';

export function WelcomeSection() {
  const { authMode } = useAuth();
  const { data, firstName, sortedCategories } = useLearning();
  const { t, tf } = useLanguage();

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? t.greetings.morning : hour < 17 ? t.greetings.afternoon : t.greetings.evening;

  const displayTarget =
    authMode === 'guest' && firstName === 'Guest' ? t.common.guest : firstName;
  const headline = `${greeting}, ${displayTarget}`;

  return (
    <section
      data-tour="welcome"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div title={t.home.mascotWaveTitle} className="shrink-0">
          <StudyBotMascot
            mood="waving"
            size="sm"
            label={t.home.mascotWaveTitle}
          />
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          <h1
            className="text-xl sm:text-2xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {headline}
          </h1>
          <span className="text-sm sm:text-[15px]" style={{ color: 'var(--text-muted)' }}>
            {tf(t.home.playlistsCount, { count: data.playlists.length })} •{' '}
            {tf(t.home.videosCount, { count: data.videos.length })} •{' '}
            {tf(t.home.subjectsCount, { count: sortedCategories.length })}
          </span>
        </div>
      </div>

      <Link
        to="/dashboard"
        data-tour="study-dashboard-link"
        className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <BarChart3 className="h-3.5 w-3.5 text-rose-500" />
        {t.nav.studyDashboard}
      </Link>
    </section>
  );
}
