import { Clock, ExternalLink, History, PlaySquare, Radio, Search } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

const QUICK_LINKS = [
  {
    label: 'YouTube Subscriptions',
    href: 'https://www.youtube.com/feed/subscriptions',
    icon: Radio,
  },
  {
    label: 'YouTube Watch Later',
    href: 'https://www.youtube.com/playlist?list=WL',
    icon: Clock,
  },
  {
    label: 'YouTube History',
    href: 'https://www.youtube.com/feed/history',
    icon: History,
  },
  {
    label: 'YouTube Search',
    href: 'https://www.youtube.com/results?search_query=',
    icon: Search,
  },
  {
    label: 'YouTube Studio',
    href: 'https://studio.youtube.com',
    icon: PlaySquare,
  },
];

export function QuickAccess() {
  const { t } = useLanguage();
  return (
    <section className="space-y-3.5">
      <h2 className="text-base sm:text-lg font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
        {t.home.quickAccess}
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {QUICK_LINKS.map(({ label, href, icon: Icon }) => (
          <a
            key={label}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="surface-card-hover flex items-center justify-between gap-2 rounded-xl px-3.5 py-3 text-xs sm:text-sm font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <span className="truncate">{label}</span>
            </span>
            <ExternalLink className="h-3 w-3 shrink-0 opacity-50" />
          </a>
        ))}
      </div>
    </section>
  );
}
