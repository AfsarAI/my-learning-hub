import { Calendar, ListVideo, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLearning } from '../../context/LearningContext';
import { formatHeaderDate, getTimeGreeting } from '../../utils/format';

interface WelcomeSectionProps {
  onOpenAddPlaylist: () => void;
  onOpenAddVideo: () => void;
}

export function WelcomeSection({ onOpenAddPlaylist, onOpenAddVideo }: WelcomeSectionProps) {
  const { authMode } = useAuth();
  const { firstName } = useLearning();
  const greeting = getTimeGreeting();
  const dateLabel = formatHeaderDate();

  const headline =
    authMode === 'guest' && firstName === 'Guest'
      ? 'Welcome, Guest!'
      : `Welcome back, ${firstName}!`;

  return (
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div data-tour="welcome">
        <div
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium mb-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <Calendar className="h-3 w-3" />
          <span>{dateLabel}</span>
          <span className="opacity-40">•</span>
          <span>{greeting}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {headline}
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Your learning space. Your goals. Zero distractions.
        </p>
      </div>

      <div data-tour="add-actions" className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenAddVideo}
          className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Video
        </button>
        <button
          type="button"
          onClick={onOpenAddPlaylist}
          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
        >
          <ListVideo className="h-3.5 w-3.5" />
          Add Playlist
        </button>
      </div>
    </section>
  );
}
