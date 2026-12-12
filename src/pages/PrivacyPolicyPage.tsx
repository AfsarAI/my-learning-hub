import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function PrivacyPolicyPage() {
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
            <ShieldCheck className="h-5 w-5 text-emerald-500" />
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Privacy Policy
            </h1>
          </div>

          <p className="text-xs font-mono-stats" style={{ color: 'var(--text-muted)' }}>
            Last updated: December 12, 2026
          </p>

          <div className="space-y-5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                1. 100% Frontend-Only Architecture (Zero Developer Database)
              </h2>
              <p>
                My Learning Hub operates entirely inside your web browser. There is no backend server, no analytics tracker, and no developer-owned database. We cannot access, view, collect, sell, or inspect any of your saved playlists, videos, notes, study activity, or API keys.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                2. Google Sign-In &amp; Private Google Drive Storage (<code className="font-mono-stats">appDataFolder</code>)
              </h2>
              <p>
                When you choose <strong>Continue with Google</strong>, My Learning Hub requests your basic profile (<code className="font-mono-stats">openid email profile</code>) to personalize your workspace and the restricted Google Drive scope <code className="font-mono-stats">https://www.googleapis.com/auth/drive.appdata</code>.
              </p>
              <p>
                Your workspace file (<code className="font-mono-stats">my-learning-hub-workspace.json</code>) is stored exclusively inside your own hidden Google Drive <code className="font-mono-stats">appDataFolder</code>. This folder is private to your Google Account and isolated from your regular Drive files—and My Learning Hub cannot see or access any other files in your Google Drive.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                3. In-Memory OAuth Tokens &amp; Local Browser Cache
              </h2>
              <p>
                Your Google OAuth <code className="font-mono-stats">access_token</code> stays strictly in React memory during your active session and is never written to <code className="font-mono-stats">localStorage</code> or <code className="font-mono-stats">sessionStorage</code>. For fast offline-first loading, your workspace is mirrored locally in your browser&apos;s IndexedDB under your isolated user ID (<code className="font-mono-stats">workspace_&lt;userId&gt;</code>). If you explore in Guest Mode, temporary state stays only in <code className="font-mono-stats">sessionStorage</code> for the active tab.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                4. YouTube Embedded Playback &amp; Optional BYOK API Key
              </h2>
              <p>
                Video and playlist playback uses official YouTube embeds (<code className="font-mono-stats">youtube.com/embed</code>), which are subject to Google/YouTube&apos;s privacy policies. If you enter a personal YouTube Data API v3 key (BYOK), requests go directly from your browser to Google&apos;s API. You can choose whether that key is synced inside your private Google Drive <code className="font-mono-stats">appDataFolder</code> or kept locally in your browser only.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                5. Full Control, Export &amp; Revocation
              </h2>
              <p>
                You can export your complete workspace as JSON or clear all browser data anytime in <strong>Settings</strong>. You can also revoke My Learning Hub&apos;s access at any time from your{' '}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:opacity-80"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Google Account Third-Party Permissions
                </a>
                .
              </p>
            </section>
          </div>
        </article>
      </div>
    </div>
  );
}
