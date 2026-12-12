import { ArrowLeft, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';

export function TermsPage() {
  return (
    <div className="min-h-screen px-4 py-10 sm:px-8" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Learning Hub
        </Link>

        <article className="surface-card rounded-2xl p-6 sm:p-9 space-y-6">
          <div className="flex items-center gap-2.5">
            <FileText className="h-5 w-5 text-rose-500" />
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Terms of Service
            </h1>
          </div>

          <p className="text-xs font-mono-stats" style={{ color: 'var(--text-muted)' }}>
            Last updated: December 12, 2026
          </p>

          <div className="space-y-5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                1. Personal Learning Workspace
              </h2>
              <p>
                My Learning Hub is a free, open, client-side educational workspace designed to help you organize and watch YouTube playlists, videos, and channels without algorithmic distractions.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                2. No Affiliation with YouTube or Google
              </h2>
              <p>
                My Learning Hub is an independent application and is not affiliated with, endorsed by, or sponsored by YouTube or Google LLC. Embedded video playback and API interactions follow official YouTube embed guidelines and the Google API Services User Data Policy.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                3. Bring Your Own Key (BYOK) &amp; Quotas
              </h2>
              <p>
                Optional in-app search and automatic playlist synchronization use your own YouTube Data API v3 key (BYOK). You are responsible for keeping your Google Cloud Console key appropriately restricted (e.g., API restrictions and HTTP referrer restrictions) and adhering to Google&apos;s quota and API terms.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                4. Data Ownership &amp; Availability
              </h2>
              <p>
                You retain 100% ownership of your curated learning data stored in your browser and your Google Drive <code className="font-mono-stats">appDataFolder</code>. The software is provided &ldquo;as is&rdquo; without warranty; we encourage periodic JSON exports from Settings as an extra safeguard.
              </p>
            </section>
          </div>
        </article>
      </div>
    </div>
  );
}
