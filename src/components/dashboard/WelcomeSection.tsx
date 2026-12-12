import { BarChart3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLearning } from '../../context/LearningContext';
import { getTimeGreeting } from '../../utils/format';

export function WelcomeSection() {
  const { authMode } = useAuth();
  const { data, firstName, sortedCategories } = useLearning();
  const greeting = getTimeGreeting();

  const headline =
    authMode === 'guest' && firstName === 'Guest'
      ? `${greeting}, Guest`
      : `${greeting}, ${firstName}`;

  return (
    <section
      data-tour="welcome"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1
          className="text-xl sm:text-2xl font-bold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          {headline}
        </h1>
        <span className="text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
          {data.playlists.length} playlists • {data.videos.length} videos • {sortedCategories.length} categories
        </span>
      </div>

      <Link
        to="/my-dashboard"
        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs sm:text-[13px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <BarChart3 className="h-3.5 w-3.5 text-rose-500" />
        My Study Dashboard
      </Link>
    </section>
  );
}
