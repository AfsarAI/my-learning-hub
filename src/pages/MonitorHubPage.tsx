import {
  Activity,
  ArrowRight,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Plus,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { useLearning } from '../context/LearningContext';
import { useMonitor } from '../context/MonitorContext';
import {
  backfillMonitorHistory,
  generateExtensionToken,
  manageMonitorViewers,
  revokeExtensionToken,
  setupMonitorProfile,
  syncExternalCodingStats,
} from '../services/monitorService';
import { formatRelativeTime, formatStudyMinutes } from '../utils/format';
import {
  buildBackfillPayload,
  computeBackfillFingerprint,
  saveBackfillFingerprint,
} from '../utils/monitorBackfill';

type HubTab = 'manage' | 'shared';

export function MonitorHubPage() {
  const { authMode, user, isSessionInitializing, hasLiveToken, getValidToken, reconnectDrive } = useAuth();
  const { data: learningData } = useLearning();
  const {
    isMonitorBackendReady,
    isAllowed,
    githubTokenEnabled,
    profile,
    viewers,
    sharedWithMe,
    isLoading,
    hasServerChecked,
    isMonitorCheckPending,
    refreshMonitor,
    setLocalProfile,
    setLocalViewers,
  } = useMonitor();

  const [tab, setTab] = useState<HubTab>(isAllowed ? 'manage' : 'shared');

  useEffect(() => {
    if (!isAllowed && sharedWithMe.length > 0) {
      setTab('shared');
    } else if (isAllowed && tab !== 'manage' && tab !== 'shared') {
      setTab('manage');
    }
  }, [isAllowed, sharedWithMe.length, tab]);

  // Form fields synced from server profile
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(profile?.dailyGoalMinutes ?? 120);
  const [monitoringEnabled, setMonitoringEnabled] = useState(profile?.monitoringEnabled ?? true);
  const [shareLectureTitles, setShareLectureTitles] = useState(profile?.shareLectureTitles ?? true);
  const [pinEnabled, setPinEnabled] = useState(profile?.pinEnabled ?? true);
  const [newPin, setNewPin] = useState('');
  const [leetcodeUsername, setLeetcodeUsername] = useState(profile?.leetcodeUsername ?? '');
  const [githubUsername, setGithubUsername] = useState(profile?.githubUsername ?? '');
  const [codolioUsername, setCodolioUsername] = useState(profile?.codolioUsername ?? '');

  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [syncingCoding, setSyncingCoding] = useState(false);

  // Viewer management
  const [viewerEmail, setViewerEmail] = useState('');
  const [viewerLabel, setViewerLabel] = useState('');
  const [updatingViewers, setUpdatingViewers] = useState(false);

  // Extension pairing token management (token shown ONCE in memory only)
  const [extBusy, setExtBusy] = useState(false);
  const [freshExtToken, setFreshExtToken] = useState<string | null>(null);
  const [extCopied, setExtCopied] = useState(false);

  useEffect(() => {
    if (profile) {
      setHandle(profile.handle);
      setDisplayName(profile.displayName);
      setBio(profile.bio ?? '');
      setDailyGoalMinutes(profile.dailyGoalMinutes);
      setMonitoringEnabled(profile.monitoringEnabled);
      setShareLectureTitles(profile.shareLectureTitles);
      setPinEnabled(profile.pinEnabled);
      setLeetcodeUsername(profile.leetcodeUsername ?? '');
      setGithubUsername(profile.githubUsername ?? '');
      setCodolioUsername(profile.codolioUsername ?? '');
    } else if (user?.name && !displayName) {
      setDisplayName(user.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const cleanHandlePreview = handle.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const profileUrl =
    typeof window !== 'undefined' && cleanHandlePreview
      ? `${window.location.origin}/u/${cleanHandlePreview}`
      : `https://my-learning-hub-steel.vercel.app/u/${cleanHandlePreview || 'your-handle'}`;

  const ensureToken = async (): Promise<string | null> => {
    const existing = await getValidToken();
    if (existing) return existing;
    return reconnectDrive();
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!cleanHandlePreview || cleanHandlePreview.length < 2) {
      toast.error('Choose a handle with at least 2 lowercase letters or numbers.');
      return;
    }
    if (newPin.trim() && !/^\d{4,6}$/.test(newPin.trim())) {
      toast.error('PIN must be 4 to 6 digits (numbers only).');
      return;
    }
    setSaving(true);
    try {
      const token = await ensureToken();
      if (!token) {
        toast.error('Sign in session expired. Please reconnect Google.');
        return;
      }
      const res = await setupMonitorProfile(token, {
        handle: cleanHandlePreview,
        displayName: displayName.trim() || user?.name || 'Learner',
        bio: bio.trim() || null,
        dailyGoalMinutes,
        monitoringEnabled,
        shareLectureTitles,
        pinEnabled,
        ...(newPin.trim() ? { newPin: newPin.trim() } : {}),
        leetcodeUsername: leetcodeUsername.trim() || null,
        githubUsername: githubUsername.trim() || null,
        codolioUsername: codolioUsername.trim() || null,
      });
      setLocalProfile(res.profile);
      setLocalViewers(res.viewers);
      setNewPin('');
      toast.success(
        newPin.trim()
          ? 'Profile saved & PIN rotated (older PIN sessions invalidated).'
          : 'Study Monitor profile saved!'
      );

      // Automatically run idempotent Drive/IndexedDB -> Supabase backfill on profile create/save (zero extra clicks!)
      if (res.profile.monitoringEnabled) {
        const payload = buildBackfillPayload(learningData);
        if (payload.activityLog.length > 0 || payload.recentLectures.length > 0) {
          const fingerprint = computeBackfillFingerprint(payload);
          void backfillMonitorHistory(token, payload)
            .then((backfillRes) => {
              if (backfillRes.ok) {
                saveBackfillFingerprint(res.profile.id, fingerprint);
              }
            })
            .catch(() => {
              // Silent fallback — MonitorAutoBackfill retries automatically after Drive sync
            });
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddViewer = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = viewerEmail.trim().toLowerCase();
    if (!cleaned) return;
    setUpdatingViewers(true);
    try {
      const token = await ensureToken();
      if (!token) return;
      const res = await manageMonitorViewers(token, {
        operation: 'add',
        email: cleaned,
        label: viewerLabel.trim() || undefined,
      });
      setLocalViewers(res.viewers);
      setViewerEmail('');
      setViewerLabel('');
      toast.success(`Invited ${cleaned}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to invite viewer.');
    } finally {
      setUpdatingViewers(false);
    }
  };

  const handleRemoveViewer = async (viewerId: string, email: string) => {
    setUpdatingViewers(true);
    try {
      const token = await ensureToken();
      if (!token) return;
      const res = await manageMonitorViewers(token, { operation: 'remove', viewerId });
      setLocalViewers(res.viewers);
      toast.success(`Removed ${email}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove viewer.');
    } finally {
      setUpdatingViewers(false);
    }
  };

  const handleSyncCoding = async () => {
    if (!profile) {
      toast.error('Save your profile first before syncing coding stats.');
      return;
    }
    if (!leetcodeUsername.trim() && !githubUsername.trim()) {
      toast.info('Add a LeetCode or GitHub username and save first.');
      return;
    }
    setSyncingCoding(true);
    try {
      const token = await ensureToken();
      if (!token) return;
      const res = await syncExternalCodingStats({ token, force: true });
      if (res.warnings.length > 0) {
        toast.warning(res.warnings.join(' • '));
      } else {
        toast.success('LeetCode & GitHub stats synced!');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncingCoding(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!cleanHandlePreview) return;
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      toast.success('Profile link copied!');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy link.');
    }
  };

  const handleGenerateExtToken = async () => {
    if (!profile) {
      toast.error('Create your profile first to pair the companion extension.');
      return;
    }
    setExtBusy(true);
    try {
      const token = await ensureToken();
      if (!token) return;
      const res = await generateExtensionToken(token);
      setFreshExtToken(res.token);
      setLocalProfile({
        ...profile,
        extTokenConfigured: true,
        extTokenPrefix: res.extTokenPrefix,
        extLastConnectedAt: res.extLastConnectedAt,
      });
      toast.success('Sync Token generated — copy it now (shown only once).');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate token.');
    } finally {
      setExtBusy(false);
    }
  };

  const handleRevokeExtToken = async () => {
    if (!profile) return;
    setExtBusy(true);
    try {
      const token = await ensureToken();
      if (!token) return;
      await revokeExtensionToken(token);
      setFreshExtToken(null);
      setLocalProfile({
        ...profile,
        extTokenConfigured: false,
        extTokenPrefix: null,
      });
      toast.success('Companion extension token revoked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke token.');
    } finally {
      setExtBusy(false);
    }
  };

  const handleCopyExtToken = async () => {
    if (!freshExtToken) return;
    try {
      await navigator.clipboard.writeText(freshExtToken);
      setExtCopied(true);
      toast.success('Extension Sync Token copied!');
      window.setTimeout(() => setExtCopied(false), 2000);
    } catch {
      toast.error('Could not copy token.');
    }
  };

  // Never flash "Private Feature" while auth token or /api/monitor?action=me is still resolving!
  const isResolvingAccess =
    authMode === 'authenticated' &&
    (isSessionInitializing ||
      isMonitorCheckPending ||
      (isLoading && !isAllowed && sharedWithMe.length === 0) ||
      (!hasServerChecked && hasLiveToken));

  if (isResolvingAccess) {
    return (
      <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3 py-16">
        <Loader2 className="h-5 w-5 animate-spin text-rose-500" />
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Checking Study Monitor access...
        </p>
      </div>
    );
  }

  if (authMode === 'authenticated' && !hasLiveToken && !hasServerChecked && !isAllowed && sharedWithMe.length === 0) {
    return (
      <div className="py-12">
        <div className="surface-card mx-auto max-w-lg rounded-2xl p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-500">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Reconnect Google Session
          </h1>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Your short-lived Google session expired. Reconnect once to verify Study Monitor access and resume automatic Drive sync.
          </p>
          <button
            type="button"
            onClick={() => void ensureToken().then(() => refreshMonitor())}
            className="btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reconnect Google
          </button>
        </div>
      </div>
    );
  }

  if (authMode !== 'authenticated' || (hasServerChecked && !isAllowed && sharedWithMe.length === 0)) {
    return (
      <div className="py-12">
        <div className="surface-card mx-auto max-w-lg rounded-2xl p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-500/12 text-zinc-400">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Private Feature
          </h1>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {!isMonitorBackendReady
              ? 'Study Monitor is not configured on this server yet.'
              : 'Study Monitor is restricted to invited accounts. If someone shared a private profile link with you, open that link directly or ask them to invite your Google email.'}
          </p>
          <Link
            to="/"
            className="btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-500" />
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Study Monitor
            </h1>
          </div>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {isAllowed
              ? 'Manage your private shareable study profile, viewer PIN, invited emails, and optional coding links.'
              : 'Profiles shared with your Google account.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshMonitor()}
          disabled={isLoading}
          className="btn-secondary inline-flex w-fit items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Tabs */}
      {isAllowed && (
        <div
          className="inline-flex rounded-xl border p-1 gap-1"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'manage'}
            onClick={() => setTab('manage')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'manage'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            style={tab === 'manage' ? undefined : { color: 'var(--text-secondary)' }}
          >
            <Activity className="h-3.5 w-3.5" />
            My Profile &amp; Sharing
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'shared'}
            onClick={() => setTab('shared')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'shared'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'hover:bg-black/5 dark:hover:bg-white/5'
            }`}
            style={tab === 'shared' ? undefined : { color: 'var(--text-secondary)' }}
          >
            <Users className="h-3.5 w-3.5" />
            Shared With Me
            {sharedWithMe.length > 0 && (
              <span className="font-mono-stats text-[10px] opacity-75">({sharedWithMe.length})</span>
            )}
          </button>
        </div>
      )}

      {/* TAB 1: MANAGE OWN PROFILE (ALLOWLISTED ONLY) */}
      {isAllowed && tab === 'manage' && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,1fr)]">
          {/* Left: Profile & Coding Form */}
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
            {/* Shareable Link Banner */}
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Your Private Profile URL
                </span>
                {profile && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-500">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Active
                  </span>
                )}
              </div>

              <div
                className="flex flex-col gap-2 rounded-xl border p-2.5 sm:flex-row sm:items-center"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <span className="font-mono flex-1 truncate text-xs px-1.5" style={{ color: 'var(--text-primary)' }}>
                  {profileUrl}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!cleanHandlePreview}
                    onClick={() => void handleCopyUrl()}
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  {profile && (
                    <Link
                      to={`/u/${profile.handle}`}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Open
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* Identity & Privacy Settings */}
            <div className="surface-card rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                Profile &amp; Telemetry Settings
              </h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="mon-handle" className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Custom Handle *
                  </label>
                  <div className="flex items-center rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                    <span className="pl-3 font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                      /u/
                    </span>
                    <input
                      id="mon-handle"
                      type="text"
                      required
                      value={handle}
                      onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                      placeholder="afsarai"
                      className="w-full bg-transparent px-2 py-2.5 font-mono text-xs focus:outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mon-display-name" className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Display Name
                  </label>
                  <input
                    id="mon-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    className="input-field w-full rounded-xl px-3 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="mon-bio" className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Short Bio (optional)
                </label>
                <input
                  id="mon-bio"
                  type="text"
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Preparing for placements • Building consistency daily"
                  className="input-field w-full rounded-xl px-3 py-2.5 text-xs"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="mon-goal" className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Daily Study Goal (minutes)
                  </label>
                  <input
                    id="mon-goal"
                    type="number"
                    min={10}
                    max={960}
                    value={dailyGoalMinutes}
                    onChange={(e) => setDailyGoalMinutes(Number(e.target.value) || 120)}
                    className="input-field font-mono-stats w-full rounded-xl px-3 py-2.5 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mon-pin" className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    {profile?.hasPin ? 'Rotate Viewer PIN (optional)' : 'Set 4–6 Digit Viewer PIN'}
                  </label>
                  <input
                    id="mon-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={profile?.hasPin ? 'Leave blank to keep current PIN' : 'e.g. 2468'}
                    className="input-field font-mono-stats w-full rounded-xl px-3 py-2.5 text-xs"
                  />
                </div>
              </div>

              {/* Clean Toggles */}
              <div className="space-y-2.5 pt-1">
                <label className="flex items-start justify-between gap-3 rounded-xl border p-3 cursor-pointer" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Enable Study Telemetry
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Automatically sends lightweight heartbeats from the video player while watching.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={monitoringEnabled}
                    onChange={(e) => setMonitoringEnabled(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-rose-600 cursor-pointer"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 rounded-xl border p-3 cursor-pointer" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Share Lecture Titles with Viewers
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Turn off to mask video titles as &ldquo;Study Lecture&rdquo; while still sharing study minutes &amp; streaks.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={shareLectureTitles}
                    onChange={(e) => setShareLectureTitles(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-rose-600 cursor-pointer"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 rounded-xl border p-3 cursor-pointer" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Allow PIN Unlock
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Changing or disabling PIN immediately invalidates older PIN sessions.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={pinEnabled}
                    onChange={(e) => setPinEnabled(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-rose-600 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Optional Coding Integrations (Codolio-Style Tab) */}
            <div className="surface-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-amber-500" />
                  <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Optional Coding Integrations
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={syncingCoding || !profile}
                  onClick={() => void handleSyncCoding()}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncingCoding ? 'animate-spin text-emerald-500' : ''}`} />
                  Sync Now
                </button>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Leave blank for a clean lecture-only profile. When filled, a Codolio-style <strong>Coding &amp; Dev</strong> tab appears automatically on your profile.
              </p>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="mon-lc" className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    LeetCode Username
                  </label>
                  <input
                    id="mon-lc"
                    type="text"
                    value={leetcodeUsername}
                    onChange={(e) => setLeetcodeUsername(e.target.value)}
                    placeholder="optional"
                    className="input-field font-mono w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="mon-gh" className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    GitHub Username
                  </label>
                  <input
                    id="mon-gh"
                    type="text"
                    value={githubUsername}
                    onChange={(e) => setGithubUsername(e.target.value)}
                    placeholder="optional"
                    className="input-field font-mono w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="mon-codolio" className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Codolio Username
                  </label>
                  <input
                    id="mon-codolio"
                    type="text"
                    value={codolioUsername}
                    onChange={(e) => setCodolioUsername(e.target.value)}
                    placeholder="optional"
                    className="input-field font-mono w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>
              {!githubTokenEnabled && githubUsername.trim() && (
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Tip: Adding an optional free <code className="font-mono">GITHUB_TOKEN</code> in Vercel Environment Variables unlocks the full 1-year GitHub contribution heatmap.
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                {profile ? 'Save Profile Changes' : 'Create Study Profile'}
              </button>
            </div>
          </form>

          {/* Right: Invited Google Email Viewers */}
          <div className="space-y-5">
            <section className="surface-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-rose-500" />
                <div>
                  <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Invited Google Viewers
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    These Gmail accounts unlock your report seamlessly with zero PIN needed.
                  </p>
                </div>
              </div>

              {!profile ? (
                <div className="rounded-xl border border-dashed p-5 text-center text-xs" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}>
                  Create your profile on the left first to invite trusted viewers.
                </div>
              ) : (
                <>
                  <form onSubmit={(e) => void handleAddViewer(e)} className="space-y-2.5">
                    <input
                      type="email"
                      required
                      value={viewerEmail}
                      onChange={(e) => setViewerEmail(e.target.value)}
                      placeholder="partner@gmail.com"
                      className="input-field w-full rounded-xl px-3 py-2 text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={40}
                        value={viewerLabel}
                        onChange={(e) => setViewerLabel(e.target.value)}
                        placeholder="Label (e.g. Partner, Parents)"
                        className="input-field flex-1 rounded-xl px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={updatingViewers}
                        className="btn-primary inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Invite
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2 pt-1">
                    {viewers.length === 0 ? (
                      <p className="py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                        No invited emails yet. Anyone with your PIN can still unlock via the link.
                      </p>
                    ) : (
                      viewers.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5"
                          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {v.email}
                            </p>
                            {v.label && (
                              <span className="mt-0.5 inline-block rounded bg-rose-500/12 px-1.5 py-0.5 text-[10px] font-medium text-rose-500">
                                {v.label}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={updatingViewers}
                            onClick={() => void handleRemoveViewer(v.id, v.email)}
                            aria-label={`Remove ${v.email}`}
                            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </section>

            {/* YouTube.com Companion Extension Pairing Card */}
            <section className="surface-card rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Puzzle className="h-4 w-4 text-rose-500 shrink-0" />
                  <div>
                    <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                      Multi-Device Monitor (Ext v2.3 + Desktop + Android APK)
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      One token powers Chrome/Brave Extension v2.3, Ubuntu Desktop Agent, and the Android Mobile Companion APK with sub-second Realtime sync.
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                    profile?.extTokenConfigured
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                      : 'border-zinc-500/25 bg-zinc-500/10'
                  }`}
                  style={profile?.extTokenConfigured ? undefined : { color: 'var(--text-muted)' }}
                >
                  {profile?.extTokenConfigured ? 'Paired' : 'Not connected'}
                </span>
              </div>

              {!profile ? (
                <div className="rounded-xl border border-dashed p-4 text-center text-xs" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}>
                  Create your profile on the left first to generate an extension token.
                </div>
              ) : (
                <>
                  <div
                    className="rounded-xl border p-3 text-xs space-y-1"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>Browser Extension</span>
                      <span className="font-mono-stats font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {profile.extTokenConfigured
                          ? profile.extLastConnectedAt
                            ? `Connected • ${formatRelativeTime(profile.extLastConnectedAt)}`
                            : 'Token ready • awaiting sync'
                          : 'Not connected yet'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>Ubuntu Desktop Agent</span>
                      <span className="font-mono-stats font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {profile.desktopLastConnectedAt
                          ? `Active • ${formatRelativeTime(profile.desktopLastConnectedAt)}`
                          : 'Not configured yet'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>Android Mobile APK</span>
                      <span className="font-mono-stats font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {profile.mobileLastConnectedAt
                          ? `Connected • ${formatRelativeTime(profile.mobileLastConnectedAt)}`
                          : 'Not paired yet'}
                      </span>
                    </div>
                    {profile.extTokenPrefix && (
                      <div className="flex items-center justify-between gap-2">
                        <span style={{ color: 'var(--text-muted)' }}>Active Token</span>
                        <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          {profile.extTokenPrefix}
                        </span>
                      </div>
                    )}
                  </div>

                  {freshExtToken && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                      <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                        Copy this Sync Token now — it is hashed on the server and shown only once.
                      </p>
                      <div className="flex items-center gap-2">
                        <code
                          className="font-mono flex-1 truncate rounded-lg border px-2.5 py-1.5 text-[11px]"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {freshExtToken}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyExtToken()}
                          className="btn-primary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          {extCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {extCopied ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={extBusy}
                      onClick={() => void handleGenerateExtToken()}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {extBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                      {profile.extTokenConfigured ? 'Regenerate Token' : 'Generate Sync Token'}
                    </button>
                    {profile.extTokenConfigured && (
                      <button
                        type="button"
                        disabled={extBusy}
                        onClick={() => void handleRevokeExtToken()}
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-rose-500 cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revoke Token
                      </button>
                    )}
                  </div>

                  <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    <strong>Upgrading to v2.3?</strong> Click <strong>Reload (↻)</strong> in <code className="font-mono">brave://extensions</code> and <code className="font-mono">chrome://extensions</code> — your existing <code className="font-mono">mlh_ext_...</code> token stays connected!
                  </p>
                  <div
                    className="rounded-xl border p-3 text-[11px] space-y-1.5"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Android Mobile Companion APK (Motorola / Android 8–15)
                    </p>
                    <p style={{ color: 'var(--text-muted)' }}>
                      Download <code className="font-mono">mlh-mobile-monitor.apk</code> from your repo&apos;s <strong>GitHub Actions → Build Mobile Companion APK</strong> artifact, grant Usage Access + Notification Access, and paste the same <code className="font-mono">mlh_ext_...</code> token. See <code className="font-mono">mobile-agent/README.md</code>.
                    </p>
                  </div>
                  <div
                    className="rounded-xl border p-3 text-[11px] space-y-1.5"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Ubuntu Desktop Agent (AntiGravity / VS Code / Terminal / PDFs)
                    </p>
                    <code className="block overflow-x-auto rounded-lg border px-2.5 py-1.5 font-mono text-[10.5px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      cd desktop-agent &amp;&amp; chmod +x install.sh &amp;&amp; ./install.sh --token mlh_ext_...
                    </code>
                    <p style={{ color: 'var(--text-muted)' }}>
                      Pure Python 3 stdlib (~10–20 MB RAM, <code className="font-mono">Nice=19</code>). Zero screenshots, zero keystrokes, skips password managers &amp; browsers (no double-counting).
                    </p>
                  </div>
                  <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    <li>
                      Open <code className="font-mono">chrome://extensions</code> or <code className="font-mono">brave://extensions</code> and enable <strong>Developer mode</strong>.
                    </li>
                    <li>
                      Click <strong>Load unpacked</strong> and select the repo&apos;s <code className="font-mono">extension/</code> folder.
                    </li>
                    <li>
                      Click the extension icon, paste your <code className="font-mono">mlh_ext_...</code> token, and press <strong>Connect &amp; Verify</strong>.
                    </li>
                  </ol>
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: SHARED WITH ME */}
      {tab === 'shared' && (
        <div className="space-y-4">
          {sharedWithMe.length === 0 ? (
            <div className="surface-card rounded-2xl py-14 px-6 text-center space-y-2">
              <Users className="mx-auto h-7 w-7 opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                No profiles shared with you yet
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                When someone invites your Gmail ({user?.email}), their private study report will appear here for 1-click access.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sharedWithMe.map((item) => {
                const goalPct = Math.min(
                  100,
                  Math.round((item.todayMinutes / Math.max(1, item.dailyGoalMinutes)) * 100)
                );
                return (
                  <Link
                    key={item.handle}
                    to={`/u/${item.handle}`}
                    className="surface-card-hover flex flex-col justify-between gap-4 rounded-2xl p-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {item.avatarUrl ? (
                            <img
                              src={item.avatarUrl}
                              alt={item.displayName}
                              className="h-11 w-11 shrink-0 rounded-full object-cover border"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-600 text-sm font-bold text-white">
                              {item.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                              {item.displayName}
                            </p>
                            <p className="truncate font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              @{item.handle}
                            </p>
                          </div>
                        </div>

                        {item.label && (
                          <span className="shrink-0 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                            {item.label}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            item.liveStatus === 'watching' || item.liveStatus === 'active' || item.liveStatus === 'online'
                              ? 'bg-emerald-500'
                              : item.liveStatus === 'away' || item.liveStatus === 'idle' || item.liveStatus === 'paused'
                                ? 'bg-amber-500'
                                : 'bg-zinc-400'
                          }`}
                        />
                        <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                          {(item.liveStatus === 'watching' || item.liveStatus === 'active') && item.currentlyWatchingTitle
                            ? `Active: ${item.currentlyWatchingTitle}`
                            : item.liveStatus === 'away' || item.liveStatus === 'idle'
                              ? 'Online • Away'
                              : item.liveStatus === 'online'
                                ? 'Online'
                                : 'Offline'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span style={{ color: 'var(--text-muted)' }}>Today&apos;s goal</span>
                          <span className="font-mono-stats font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {formatStudyMinutes(item.todayMinutes)} / {formatStudyMinutes(item.dailyGoalMinutes)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                          <div
                            className={`h-full rounded-full ${goalPct >= 100 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                            style={{ width: `${goalPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t pt-3 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="font-mono-stats inline-flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                        <Flame className="h-3.5 w-3.5 text-amber-500" />
                        {item.currentStreak}d streak
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-500">
                        Open Report
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
