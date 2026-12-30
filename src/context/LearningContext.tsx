import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import {
  downloadWorkspace,
  DriveAuthError,
  findWorkspaceFile,
  uploadWorkspace,
} from '../services/googleDriveService';
import {
  clearGuestWorkspace,
  clearLegacyLocalStorageData,
  clearUserWorkspaceFromIdb,
  isGuestTourCompleted,
  loadDriveMetaFromIdb,
  loadGuestWorkspace,
  loadUiPrefs,
  loadUserWorkspaceFromIdb,
  readLegacyLocalStorageData,
  saveDriveMetaToIdb,
  saveGuestWorkspace,
  saveUiPrefs,
  saveUserWorkspaceToIdb,
  setGuestTourCompleted,
} from '../services/indexedDbService';
import {
  getRuntimeConfig,
  isProviderAvailableSync,
  subscribeRuntimeConfig,
} from '../services/runtimeConfigService';
import { clearUserSearchCache, createInitialData } from '../services/storageService';
import {
  fetchPlaylistWithItems,
  fetchVideoMetadata,
  fetchVideosBatchMetadata,
  resolveAndFetchChannel,
  resolveYouTubeApiKey,
  type ResolvedApiKey,
} from '../services/youtubeApiService';
import type {
  Category,
  CategoryAccent,
  CategoryIconName,
  Channel,
  CloudConflictState,
  LastPlayedItem,
  LearningHubData,
  Playlist,
  PlaylistItem,
  RecentItem,
  Settings,
  SyncStatus,
  Video,
} from '../types';
import { generateId, getLocalDateKey } from '../utils/format';
import { hasUserContent, mergeWorkspaces } from '../utils/mergeWorkspace';
import { getVideoThumbnailUrl } from '../utils/youtubeUrlParser';
import { useAuth } from './AuthContext';

interface CreateCategoryInput {
  name: string;
  icon: CategoryIconName;
  accent?: CategoryAccent;
  description?: string;
}

interface UpdateCategoryInput {
  name?: string;
  icon?: CategoryIconName;
  accent?: CategoryAccent;
  description?: string;
}

interface CreatePlaylistInput {
  title: string;
  playlistId: string;
  categoryId: string;
  description?: string;
  thumbnailUrl?: string;
  channelTitle?: string;
  videoCount?: number;
  items?: PlaylistItem[];
  skippedUnavailableCount?: number;
  lastSyncedAt?: string;
  isFavorite?: boolean;
}

interface UpdatePlaylistInput {
  title?: string;
  playlistId?: string;
  categoryId?: string;
  description?: string;
  thumbnailUrl?: string;
  channelTitle?: string;
  videoCount?: number;
  items?: PlaylistItem[];
  skippedUnavailableCount?: number;
  lastSyncedAt?: string;
  lastWatchedVideoId?: string;
  isFavorite?: boolean;
}

interface CreateVideoInput {
  title: string;
  videoId: string;
  categoryId: string;
  channelTitle?: string;
  channelId?: string;
  durationSeconds?: number;
  durationFormatted?: string;
  viewCount?: number;
  publishedAt?: string;
  description?: string;
  isFavorite?: boolean;
  isWatchLater?: boolean;
}

interface UpdateVideoInput {
  title?: string;
  videoId?: string;
  categoryId?: string;
  channelTitle?: string;
  channelId?: string;
  durationSeconds?: number;
  durationFormatted?: string;
  viewCount?: number;
  publishedAt?: string;
  completed?: boolean;
  description?: string;
  isFavorite?: boolean;
  isWatchLater?: boolean;
}

interface CreateChannelInput {
  name: string;
  channelUrl: string;
  categoryId: string;
  description?: string;
  channelId?: string;
  handle?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  subscriberCount?: number;
  videoCount?: number;
  uploadsPlaylistId?: string;
  lastMetadataSyncAt?: string;
}

interface UpdateChannelInput {
  name?: string;
  channelUrl?: string;
  categoryId?: string;
  description?: string;
  channelId?: string;
  handle?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  subscriberCount?: number;
  videoCount?: number;
  uploadsPlaylistId?: string;
  lastMetadataSyncAt?: string;
}

interface SyncStatusContextValue {
  isInitialBootLoading: boolean;
  hasHydratedOnce: boolean;
  hasCompletedDriveSync: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  hasPendingChanges: boolean;
  syncNow: () => Promise<void>;
  handleReconnectDrive: () => Promise<void>;
}

interface LearningContextValue {
  data: LearningHubData;
  conflictState: CloudConflictState | null;
  firstName: string;
  resolvedApi: ResolvedApiKey;
  storageNotice: string | null;
  dismissNotice: () => void;

  // Interactive Tour, Command Palette, & Shortcuts
  tourOpen: boolean;
  tourJustCompleted: boolean;
  openTour: () => void;
  closeTour: (markCompleted?: boolean) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;

  // Derived helpers
  sortedCategories: Category[];
  recentItems: RecentItem[];
  getCategoryById: (id: string) => Category | undefined;
  getCategoryCounts: (categoryId: string) => {
    playlists: number;
    videos: number;
    channels: number;
    total: number;
    totalItems: number;
    completedItems: number;
    completionPercent: number;
  };

  // Conflict resolution
  resolveConflict: (choice: 'merge' | 'cloud' | 'local') => Promise<void>;

  // Categories CRUD
  addCategory: (input: CreateCategoryInput) => Category;
  updateCategory: (id: string, input: UpdateCategoryInput) => void;
  deleteCategory: (id: string) => void;
  reorderCategory: (id: string, direction: 'up' | 'down') => void;

  // Playlists CRUD & API Sync
  addPlaylist: (input: CreatePlaylistInput) => { playlist?: Playlist; duplicate?: boolean };
  updatePlaylist: (id: string, input: UpdatePlaylistInput) => void;
  deletePlaylist: (id: string) => void;
  togglePlaylistFavorite: (id: string) => void;
  markPlaylistAccessed: (id: string, watchedVideoId?: string) => void;
  togglePlaylistItemCompleted: (playlistInternalId: string, videoId: string) => void;
  syncPlaylistById: (playlistInternalId: string) => Promise<Playlist | null>;

  // Videos CRUD & API Sync
  addVideo: (input: CreateVideoInput) => { video?: Video; duplicate?: boolean };
  updateVideo: (id: string, input: UpdateVideoInput) => void;
  deleteVideo: (id: string) => void;
  toggleVideoFavorite: (id: string) => void;
  toggleVideoWatchLater: (id: string) => void;
  toggleVideoCompleted: (id: string) => void;
  markVideoAccessed: (id: string) => void;
  syncVideoById: (id: string) => Promise<Video | null>;
  syncMissingVideosMetadata: () => Promise<number>;

  // Video Study Notes, Playback Resume & Real Study Time
  saveVideoNote: (videoId: string, content: string) => void;
  recordStudyMinutes: (minutesDelta: number) => void;
  savePlaybackProgress: (input: {
    type?: 'playlist' | 'video';
    id?: string;
    videoId: string;
    title: string;
    thumbnailUrl?: string;
    positionSeconds: number;
    durationSeconds?: number;
    ended?: boolean;
  }) => void;
  markLastPlayed: (item: Omit<LastPlayedItem, 'updatedAt'>) => void;

  // Channels CRUD & API Sync
  addChannel: (input: CreateChannelInput) => { channel?: Channel; duplicate?: boolean; existing?: Channel };
  updateChannel: (id: string, input: UpdateChannelInput) => void;
  deleteChannel: (id: string) => void;
  syncChannelById: (id: string, options?: { silent?: boolean }) => Promise<Channel | null>;
  syncAllMissingChannels: () => Promise<number>;
  findSavedChannel: (channelId?: string, channelUrl?: string) => Channel | undefined;

  // Settings & Data Management
  updateSettings: (partial: Partial<Settings>) => void;
  importAllData: (nextData: LearningHubData) => void;
  resetAllData: () => void;
}

const LearningContext = createContext<LearningContextValue | null>(null);
const SyncStatusContext = createContext<SyncStatusContextValue | null>(null);

const CLOUD_SYNC_DEBOUNCE_MS = 2500;

/**
 * Deterministic workspace fingerprint excluding volatile top-level `updatedAt`
 * so sync metadata updates never trigger feedback loops or redundant Drive calls.
 */
function computeWorkspaceHash(payload: LearningHubData): string {
  return JSON.stringify({
    schemaVersion: payload.schemaVersion,
    categories: payload.categories,
    playlists: payload.playlists,
    videos: payload.videos,
    channels: payload.channels,
    activityLog: payload.activityLog,
    videoNotes: payload.videoNotes,
    lastPlayed: payload.lastPlayed,
    playbackPositions: payload.playbackPositions,
    settings: payload.settings,
  });
}

function bumpActivity(
  log: LearningHubData['activityLog'],
  field: 'opened' | 'completed' | 'studyMinutes',
  delta = 1
): LearningHubData['activityLog'] {
  const key = getLocalDateKey();
  const prev = log[key] ?? { opened: 0, completed: 0 };
  return {
    ...log,
    [key]: {
      ...prev,
      [field]: Math.max(0, (prev[field] ?? 0) + delta),
    },
  };
}

export function LearningProvider({ children }: { children: ReactNode }) {
  const { authMode, user, hasLiveToken, tokenVersion, getValidToken, reconnectDrive, clearTokenGrant } = useAuth();

  const [data, setData] = useState<LearningHubData>(() => createInitialData());
  const [isInitialBootLoading, setIsInitialBootLoading] = useState(false);
  const [hasHydratedOnce, setHasHydratedOnce] = useState(false);
  const [hasCompletedDriveSync, setHasCompletedDriveSync] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [conflictState, setConflictState] = useState<CloudConflictState | null>(null);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

  const [tourOpen, setTourOpen] = useState(false);
  const [sharedYoutubeAvailable, setSharedYoutubeAvailable] = useState<boolean>(() =>
    isProviderAvailableSync('youtube')
  );
  const [tourJustCompleted, setTourJustCompleted] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('mlh_tour_just_completed') === '1';
    } catch {
      return false;
    }
  });
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Refs for reference-stable async callbacks (prevents effect dependency loops)
  const dataRef = useRef<LearningHubData>(data);
  dataRef.current = data;

  const authModeRef = useRef(authMode);
  authModeRef.current = authMode;

  const userRef = useRef(user);
  userRef.current = user;

  const lastSyncedAtRef = useRef(lastSyncedAt);
  lastSyncedAtRef.current = lastSyncedAt;

  const hasHydratedOnceRef = useRef(hasHydratedOnce);
  hasHydratedOnceRef.current = hasHydratedOnce;

  const hasCompletedDriveSyncRef = useRef(hasCompletedDriveSync);
  hasCompletedDriveSyncRef.current = hasCompletedDriveSync;

  const reconciledTokenVersionRef = useRef<number>(0);

  const getValidTokenRef = useRef(getValidToken);
  getValidTokenRef.current = getValidToken;

  const reconnectDriveRef = useRef(reconnectDrive);
  reconnectDriveRef.current = reconnectDrive;

  const clearTokenGrantRef = useRef(clearTokenGrant);
  clearTokenGrantRef.current = clearTokenGrant;

  const prevAuthModeRef = useRef(authMode);
  const guestUpgradeSnapshotRef = useRef<LearningHubData | null>(null);
  const hydratedSubRef = useRef<string | null>(null);
  const driveFileIdRef = useRef<string | undefined>(undefined);
  const lastSyncedHashRef = useRef<string>('');
  const syncTimerRef = useRef<number | null>(null);
  const isUploadingRef = useRef(false);
  const queuedUploadRef = useRef(false);
  const lastSessionAccessRef = useRef<{ key: string; at: number } | null>(null);

  // Capture guest edits right when transitioning from guest -> authenticated
  if (prevAuthModeRef.current === 'guest' && authMode === 'authenticated') {
    if (hasUserContent(dataRef.current)) {
      guestUpgradeSnapshotRef.current = dataRef.current;
    }
  }
  prevAuthModeRef.current = authMode;

  /**
   * Silent background Drive uploader.
   * Never blanks the UI, never sets `data` state, and aborts with 0 network calls
   * if `computeWorkspaceHash(payload) === lastSyncedHashRef.current`.
   */
  const performDriveUpload = useCallback(
    async (
      payload: LearningHubData,
      explicitToken?: string | null,
      force = false
    ): Promise<boolean> => {
      const activeUser = userRef.current;
      if (authModeRef.current !== 'authenticated' || !activeUser) return false;

      const payloadHash = computeWorkspaceHash(payload);
      if (!force && lastSyncedHashRef.current && payloadHash === lastSyncedHashRef.current) {
        setHasPendingChanges(false);
        setSyncStatus('synced');
        return true;
      }

      if (isUploadingRef.current) {
        queuedUploadRef.current = true;
        return false;
      }

      isUploadingRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const token = explicitToken ?? (await getValidTokenRef.current());
        if (!token) {
          setSyncStatus('paused_token_expired');
          setHasPendingChanges(true);
          await saveDriveMetaToIdb(activeUser.sub, {
            fileId: driveFileIdRef.current,
            lastSyncedAt: lastSyncedAtRef.current ?? undefined,
            hasPendingChanges: true,
          });
          return false;
        }

        const meta = await uploadWorkspace(token, payload, driveFileIdRef.current);
        driveFileIdRef.current = meta.id;
        lastSyncedHashRef.current = payloadHash;
        const syncedTime = meta.modifiedTime || new Date().toISOString();
        setLastSyncedAt(syncedTime);
        setSyncStatus('synced');
        setHasPendingChanges(false);
        await saveDriveMetaToIdb(activeUser.sub, {
          fileId: meta.id,
          lastSyncedAt: syncedTime,
          hasPendingChanges: false,
        });
        return true;
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearTokenGrantRef.current();
          setSyncStatus('paused_token_expired');
          setSyncError(err.message);
        } else {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Google Drive sync failed.');
        }
        setHasPendingChanges(true);
        await saveDriveMetaToIdb(activeUser.sub, {
          fileId: driveFileIdRef.current,
          lastSyncedAt: lastSyncedAtRef.current ?? undefined,
          hasPendingChanges: true,
        });
        return false;
      } finally {
        isUploadingRef.current = false;
        if (queuedUploadRef.current) {
          queuedUploadRef.current = false;
          const latest = dataRef.current;
          if (computeWorkspaceHash(latest) !== lastSyncedHashRef.current) {
            void performDriveUpload(latest);
          }
        }
      }
    },
    []
  );

  const userSub = user?.sub ?? null;

  // Hydrate workspace strictly ONCE per auth session / signed-in userSub
  useEffect(() => {
    if (authMode === 'unauthenticated') {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      hydratedSubRef.current = null;
      reconciledTokenVersionRef.current = 0;
      driveFileIdRef.current = undefined;
      guestUpgradeSnapshotRef.current = null;
      lastSyncedHashRef.current = '';
      lastSessionAccessRef.current = null;
      setConflictState(null);
      setLastSyncedAt(null);
      setSyncError(null);
      setHasPendingChanges(false);
      setSyncStatus('idle');
      setIsInitialBootLoading(false);
      setHasHydratedOnce(false);
      setHasCompletedDriveSync(false);
      setTourOpen(false);
      setTourJustCompleted(false);
      try {
        window.sessionStorage.removeItem('mlh_tour_just_completed');
      } catch {
        // Ignore sessionStorage errors
      }
      setCommandPaletteOpen(false);
      setShortcutsOpen(false);
      const reset = createInitialData();
      dataRef.current = reset;
      setData(reset);
      return;
    }

    if (authMode === 'guest') {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      hydratedSubRef.current = '__guest__';
      reconciledTokenVersionRef.current = 0;
      driveFileIdRef.current = undefined;
      lastSyncedHashRef.current = '';
      lastSessionAccessRef.current = null;
      setConflictState(null);
      setLastSyncedAt(null);
      setSyncError(null);
      setHasPendingChanges(false);
      setSyncStatus('guest');
      const guestData = loadGuestWorkspace() ?? createInitialData();
      dataRef.current = guestData;
      setData(guestData);
      saveGuestWorkspace(guestData);
      setIsInitialBootLoading(false);
      setHasHydratedOnce(true);
      setHasCompletedDriveSync(false);

      if (!isGuestTourCompleted()) {
        setTourOpen(true);
      }
      return;
    }

    if (!userSub) return;

    // Crucial guard: never re-run full hydration for the already-hydrated user session
    if (hydratedSubRef.current === userSub) return;
    hydratedSubRef.current = userSub;

    let cancelled = false;
    let hydrationSettled = false;

    const hydrateAuthenticated = async () => {
      setSyncError(null);

      try {
        const guestSnapshot = guestUpgradeSnapshotRef.current;
        guestUpgradeSnapshotRef.current = null;
        clearGuestWorkspace();

        // Tier 2 local IndexedDB check first (~2ms)
        const [idbData, driveMeta] = await Promise.all([
          loadUserWorkspaceFromIdb(userSub),
          loadDriveMetaFromIdb(userSub),
        ]);

        if (cancelled) return;
        driveFileIdRef.current = driveMeta.fileId;
        if (driveMeta.lastSyncedAt) {
          setLastSyncedAt(driveMeta.lastSyncedAt);
        }

        // If local IndexedDB (or guest snapshot) is ready, render workspace immediately
        // without blocking UI behind a full-screen spinner
        if (idbData || guestSnapshot) {
          const immediate = idbData ?? guestSnapshot!;
          dataRef.current = immediate;
          setData(immediate);
          setHasHydratedOnce(true);
          setIsInitialBootLoading(false);
          if (idbData && !driveMeta.hasPendingChanges) {
            lastSyncedHashRef.current = computeWorkspaceHash(idbData);
          }
          setHasPendingChanges(Boolean(driveMeta.hasPendingChanges));
        } else {
          // Only show initial boot loader on true cold boot with zero cached IDB data
          setIsInitialBootLoading(true);
        }

        setSyncStatus('syncing');

        const token = await getValidTokenRef.current();
        if (!token || cancelled) {
          const fallback = idbData ?? guestSnapshot ?? createInitialData();
          if (!idbData && !guestSnapshot) {
            dataRef.current = fallback;
            setData(fallback);
          }
          setHasHydratedOnce(true);
          setIsInitialBootLoading(false);
          setSyncStatus('paused_token_expired');
          if (!fallback.settings.onboarding.completedTour) {
            setTourOpen(true);
          }
          return;
        }

        const cloudFile = await findWorkspaceFile(token);
        if (cancelled) return;

        if (cloudFile) {
          driveFileIdRef.current = cloudFile.id;
          const cloudData = await downloadWorkspace(token, cloudFile.id);
          if (cancelled) return;

          if (guestSnapshot && hasUserContent(guestSnapshot)) {
            lastSyncedHashRef.current = computeWorkspaceHash(cloudData);
            dataRef.current = cloudData;
            setData(cloudData);
            setConflictState({
              sourceLabel: 'Guest Explore Session',
              localData: guestSnapshot,
              cloudData,
              cloudFileId: cloudFile.id,
            });
            setSyncStatus('synced');
            setHasPendingChanges(false);
            setHasHydratedOnce(true);
            setIsInitialBootLoading(false);
            return;
          }

          if (idbData && driveMeta.hasPendingChanges) {
            if (new Date(idbData.updatedAt).getTime() > new Date(cloudData.updatedAt).getTime()) {
              lastSyncedHashRef.current = computeWorkspaceHash(cloudData);
              dataRef.current = idbData;
              setData(idbData);
              setConflictState({
                sourceLabel: 'Offline Local Cache',
                localData: idbData,
                cloudData,
                cloudFileId: cloudFile.id,
              });
              setHasPendingChanges(true);
              setSyncStatus('idle');
              setHasHydratedOnce(true);
              setIsInitialBootLoading(false);
              return;
            }
          }

          const mergedLocalKey =
            !cloudData.settings.syncApiKeyToDrive && idbData?.settings.youtubeApiKey
              ? {
                  ...cloudData,
                  settings: {
                    ...cloudData.settings,
                    youtubeApiKey: idbData.settings.youtubeApiKey,
                  },
                }
              : cloudData;

          lastSyncedHashRef.current = computeWorkspaceHash(mergedLocalKey);
          dataRef.current = mergedLocalKey;
          setData(mergedLocalKey);
          await saveUserWorkspaceToIdb(userSub, mergedLocalKey);

          const syncedAt = cloudFile.modifiedTime || new Date().toISOString();
          setLastSyncedAt(syncedAt);
          setSyncStatus('synced');
          setHasPendingChanges(false);
          setHasCompletedDriveSync(true);
          await saveDriveMetaToIdb(userSub, {
            fileId: cloudFile.id,
            lastSyncedAt: syncedAt,
            hasPendingChanges: false,
          });

          if (!mergedLocalKey.settings.onboarding.completedTour) {
            setTourOpen(true);
          }
        } else {
          // Brand new Drive appDataFolder: seed from guest / IDB / legacy localStorage
          const legacyData = readLegacyLocalStorageData();
          const initialChoice =
            guestSnapshot ??
            idbData ??
            (legacyData && hasUserContent(legacyData) ? legacyData : null) ??
            createInitialData();

          if (legacyData && hasUserContent(legacyData) && initialChoice === legacyData) {
            clearLegacyLocalStorageData();
            toast.success('Migrated your previous local library to Google Drive');
          }

          dataRef.current = initialChoice;
          setData(initialChoice);
          await saveUserWorkspaceToIdb(userSub, initialChoice);
          const uploadedOk = await performDriveUpload(initialChoice, token, true);
          if (uploadedOk) {
            setHasCompletedDriveSync(true);
          }

          if (!initialChoice.settings.onboarding.completedTour) {
            setTourOpen(true);
          }
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DriveAuthError) {
          clearTokenGrantRef.current();
          setSyncStatus('paused_token_expired');
          setSyncError(err.message);
        } else {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Unable to sync with Google Drive.');
        }
      } finally {
        if (!cancelled) {
          hydrationSettled = true;
          setHasHydratedOnce(true);
          setIsInitialBootLoading(false);
        }
      }
    };

    void hydrateAuthenticated();

    return () => {
      cancelled = true;
      if (!hydrationSettled && hydratedSubRef.current === userSub) {
        hydratedSubRef.current = null;
      }
    };
  }, [authMode, userSub, performDriveUpload]);

  // Automatic silent Drive reconcile when OAuth token restores/refreshes after boot
  // (e.g. silent token refresh succeeded or user reconnected — zero manual click needed!)
  useEffect(() => {
    if (authMode !== 'authenticated' || !userSub || !hasLiveToken || tokenVersion <= 0) {
      return;
    }
    if (hydratedSubRef.current !== userSub) return;
    if (hasCompletedDriveSyncRef.current) return;
    if (!hasHydratedOnceRef.current) return;
    if (reconciledTokenVersionRef.current === tokenVersion) return;

    reconciledTokenVersionRef.current = tokenVersion;
    let cancelled = false;

    const autoReconcile = async () => {
      const token = await getValidTokenRef.current();
      if (!token || cancelled) return;

      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const [cloudFile, driveMeta] = await Promise.all([
          findWorkspaceFile(token),
          loadDriveMetaFromIdb(userSub),
        ]);
        if (cancelled) return;

        if (cloudFile) {
          driveFileIdRef.current = cloudFile.id;
          const cloudData = await downloadWorkspace(token, cloudFile.id);
          if (cancelled) return;

          const cloudTs = new Date(cloudData.updatedAt).getTime();
          const localTs = new Date(dataRef.current.updatedAt).getTime();

          if (driveMeta.hasPendingChanges && localTs > cloudTs) {
            lastSyncedHashRef.current = computeWorkspaceHash(cloudData);
            const ok = await performDriveUpload(dataRef.current, token, true);
            if (ok && !cancelled) setHasCompletedDriveSync(true);
            return;
          }

          const mergedLocalKey =
            !cloudData.settings.syncApiKeyToDrive && dataRef.current.settings.youtubeApiKey
              ? {
                  ...cloudData,
                  settings: {
                    ...cloudData.settings,
                    youtubeApiKey: dataRef.current.settings.youtubeApiKey,
                  },
                }
              : cloudData;

          lastSyncedHashRef.current = computeWorkspaceHash(mergedLocalKey);
          dataRef.current = mergedLocalKey;
          setData(mergedLocalKey);
          await saveUserWorkspaceToIdb(userSub, mergedLocalKey);

          const syncedAt = cloudFile.modifiedTime || new Date().toISOString();
          setLastSyncedAt(syncedAt);
          setSyncStatus('synced');
          setHasPendingChanges(false);
          setHasCompletedDriveSync(true);
          await saveDriveMetaToIdb(userSub, {
            fileId: cloudFile.id,
            lastSyncedAt: syncedAt,
            hasPendingChanges: false,
          });
        } else {
          const ok = await performDriveUpload(dataRef.current, token, true);
          if (ok && !cancelled) setHasCompletedDriveSync(true);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DriveAuthError) {
          clearTokenGrantRef.current();
          setSyncStatus('paused_token_expired');
          setSyncError(err.message);
        } else {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Unable to sync with Google Drive.');
        }
      }
    };

    void autoReconcile();

    return () => {
      cancelled = true;
    };
  }, [authMode, userSub, hasLiveToken, tokenVersion, performDriveUpload]);

  /**
   * Pure event-driven state commit:
   * Updates React state + IndexedDB immediately, then triggers background Drive push
   * ONLY if dirty content changed and `syncMode === 'auto'`.
   */
  const commit = useCallback(
    (updater: (prev: LearningHubData) => LearningHubData) => {
      const prev = dataRef.current;
      const updated = updater(prev);
      const prevHash = computeWorkspaceHash(prev);
      const nextHash = computeWorkspaceHash(updated);

      if (nextHash === prevHash) {
        return;
      }

      const next: LearningHubData = {
        ...updated,
        updatedAt: new Date().toISOString(),
      };

      dataRef.current = next;
      setData(next);

      saveUiPrefs({
        theme: next.settings.theme,
        sidebarCollapsed: next.settings.sidebarCollapsed,
        language: next.settings.language ?? 'en',
      });

      if (authModeRef.current === 'guest') {
        saveGuestWorkspace(next);
        return;
      }

      const activeUser = userRef.current;
      if (authModeRef.current === 'authenticated' && activeUser) {
        void saveUserWorkspaceToIdb(activeUser.sub, next);

        const isDirtyComparedToCloud = nextHash !== lastSyncedHashRef.current;
        if (!isDirtyComparedToCloud) {
          setHasPendingChanges(false);
          return;
        }

        setHasPendingChanges(true);
        void saveDriveMetaToIdb(activeUser.sub, {
          fileId: driveFileIdRef.current,
          lastSyncedAt: lastSyncedAtRef.current ?? undefined,
          hasPendingChanges: true,
        });

        const mode = next.settings.syncMode;
        if (mode === 'auto') {
          if (syncTimerRef.current !== null) {
            window.clearTimeout(syncTimerRef.current);
          }
          syncTimerRef.current = window.setTimeout(() => {
            syncTimerRef.current = null;
            const latest = dataRef.current;
            if (computeWorkspaceHash(latest) !== lastSyncedHashRef.current) {
              void performDriveUpload(latest);
            }
          }, CLOUD_SYNC_DEBOUNCE_MS);
        } else {
          if (syncTimerRef.current !== null) {
            window.clearTimeout(syncTimerRef.current);
            syncTimerRef.current = null;
          }
        }
      }
    },
    [performDriveUpload]
  );

  // Optional Periodic Background Check when user chooses Settings -> Sync Mode: 'interval'
  useEffect(() => {
    if (authMode !== 'authenticated' || !userSub) return;
    if (data.settings.syncMode !== 'interval') return;

    const intervalMs = data.settings.syncIntervalMinutes * 60_000;
    const timer = window.setInterval(() => {
      const latest = dataRef.current;
      if (computeWorkspaceHash(latest) === lastSyncedHashRef.current) {
        return; // Zero API calls when clean
      }
      void getValidTokenRef.current().then((token) => {
        if (token) {
          void performDriveUpload(latest, token);
        }
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [authMode, userSub, data.settings.syncMode, data.settings.syncIntervalMinutes, performDriveUpload]);

  // Sync lightweight Tier 3 UI prefs when unauthenticated
  useEffect(() => {
    const uiPrefs = loadUiPrefs();
    if (authMode === 'unauthenticated') {
      setData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          theme: uiPrefs.theme,
          sidebarCollapsed: uiPrefs.sidebarCollapsed,
          language: uiPrefs.language,
        },
      }));
    }
  }, [authMode]);

  // Apply theme class to document element
  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = (mode: Settings['theme']) => {
      const resolved =
        mode === 'system'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : mode;
      root.classList.remove('light', 'dark');
      root.classList.add(resolved);
    };

    applyTheme(data.settings.theme);

    if (data.settings.theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => applyTheme('system');
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [data.settings.theme]);

  const openTour = useCallback(() => {
    setTourOpen(true);
  }, []);

  const closeTour = useCallback(
    (markCompleted = true) => {
      setTourOpen(false);
      if (!markCompleted) return;
      setTourJustCompleted(true);
      try {
        window.sessionStorage.setItem('mlh_tour_just_completed', '1');
      } catch {
        // Ignore sessionStorage errors
      }
      if (authModeRef.current === 'guest') {
        setGuestTourCompleted(true);
      }
      if (authModeRef.current === 'guest' || authModeRef.current === 'authenticated') {
        commit((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            onboarding: {
              ...prev.settings.onboarding,
              completedTour: true,
              dismissedAt: new Date().toISOString(),
            },
          },
        }));
      }
    },
    [commit]
  );

  const syncNow = useCallback(async () => {
    const activeUser = userRef.current;
    if (authModeRef.current !== 'authenticated' || !activeUser) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    let token = await getValidTokenRef.current();
    if (!token) {
      token = await reconnectDriveRef.current();
    }
    if (!token) return;

    const ok = await performDriveUpload(dataRef.current, token, true);
    if (ok) {
      toast.success('Synced to Google Drive');
    }
  }, [performDriveUpload]);

  const handleReconnectDrive = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser) return;
    const token = await reconnectDriveRef.current();
    if (!token) return;

    setSyncStatus('syncing');
    try {
      const driveMeta = await loadDriveMetaFromIdb(activeUser.sub);
      const cloudFile = await findWorkspaceFile(token);

      if (cloudFile && !driveMeta.hasPendingChanges) {
        driveFileIdRef.current = cloudFile.id;
        const cloudData = await downloadWorkspace(token, cloudFile.id);
        const cloudTs = new Date(cloudData.updatedAt).getTime();
        const localTs = new Date(dataRef.current.updatedAt).getTime();
        if (cloudTs > localTs) {
          lastSyncedHashRef.current = computeWorkspaceHash(cloudData);
          dataRef.current = cloudData;
          setData(cloudData);
          await saveUserWorkspaceToIdb(activeUser.sub, cloudData);
          const syncedAt = cloudFile.modifiedTime || new Date().toISOString();
          setLastSyncedAt(syncedAt);
          setSyncStatus('synced');
          setHasPendingChanges(false);
          await saveDriveMetaToIdb(activeUser.sub, {
            fileId: cloudFile.id,
            lastSyncedAt: syncedAt,
            hasPendingChanges: false,
          });
          toast.success('Google Drive reconnected and synced latest backup');
          return;
        }
      }

      const ok = await performDriveUpload(dataRef.current, token, true);
      if (ok) {
        toast.success('Google Drive reconnected and synced');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sync with Google Drive.';
      setSyncError(msg);
      setSyncStatus('error');
      toast.error(msg);
    }
  }, [performDriveUpload]);

  const resolveConflict = useCallback(
    async (choice: 'merge' | 'cloud' | 'local') => {
      const activeUser = userRef.current;
      if (!conflictState || !activeUser) return;
      const { localData, cloudData, cloudFileId } = conflictState;
      driveFileIdRef.current = cloudFileId;

      let chosen: LearningHubData;
      if (choice === 'merge') {
        chosen = mergeWorkspaces(cloudData, localData);
      } else if (choice === 'cloud') {
        chosen = cloudData;
      } else {
        chosen = { ...localData, updatedAt: new Date().toISOString() };
      }

      setConflictState(null);
      dataRef.current = chosen;
      setData(chosen);
      await saveUserWorkspaceToIdb(activeUser.sub, chosen);

      if (choice === 'cloud') {
        lastSyncedHashRef.current = computeWorkspaceHash(chosen);
        setSyncStatus('synced');
        setHasPendingChanges(false);
        setHasCompletedDriveSync(true);
        await saveDriveMetaToIdb(activeUser.sub, {
          fileId: cloudFileId,
          lastSyncedAt: new Date().toISOString(),
          hasPendingChanges: false,
        });
        toast.success('Loaded your Google Drive backup');
      } else {
        const ok = await performDriveUpload(chosen, undefined, true);
        if (ok) setHasCompletedDriveSync(true);
        toast.success(
          choice === 'merge'
            ? 'Merged local changes with Google Drive'
            : 'Updated Google Drive with local workspace'
        );
      }

      if (!chosen.settings.onboarding.completedTour) {
        setTourOpen(true);
      }
    },
    [conflictState, performDriveUpload]
  );

  const resolvedApi = useMemo(
    () => resolveYouTubeApiKey(data.settings.youtubeApiKey, sharedYoutubeAvailable),
    [data.settings.youtubeApiKey, sharedYoutubeAvailable]
  );

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeRuntimeConfig((cfg) => {
      if (!cancelled) {
        setSharedYoutubeAvailable(Boolean(cfg.providers.youtube));
      }
    });
    void getRuntimeConfig().then((cfg) => {
      if (!cancelled) {
        setSharedYoutubeAvailable(Boolean(cfg.providers.youtube));
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const firstName = useMemo(() => {
    if (data.settings.displayName?.trim()) return data.settings.displayName.trim();
    if (authMode === 'guest') return 'Guest';
    if (user?.given_name?.trim()) return user.given_name.trim();
    if (user?.name?.trim()) return user.name.trim().split(/\s+/)[0];
    return 'Learner';
  }, [data.settings.displayName, authMode, user]);

  const sortedCategories = useMemo(
    () => [...data.categories].sort((a, b) => a.order - b.order),
    [data.categories]
  );

  const getCategoryById = useCallback(
    (id: string) => data.categories.find((c) => c.id === id),
    [data.categories]
  );

  const getCategoryCounts = useCallback(
    (categoryId: string) => {
      const catPlaylists = data.playlists.filter((p) => p.categoryId === categoryId);
      const catVideos = data.videos.filter((v) => v.categoryId === categoryId);
      const catChannels = data.channels.filter((c) => c.categoryId === categoryId);

      let totalItems = catVideos.length;
      let completedItems = catVideos.filter((v) => v.completed).length;

      for (const pl of catPlaylists) {
        if (pl.items && pl.items.length > 0) {
          totalItems += pl.items.length;
          completedItems += pl.items.filter((item) => item.completed).length;
        }
      }

      const completionPercent =
        totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

      return {
        playlists: catPlaylists.length,
        videos: catVideos.length,
        channels: catChannels.length,
        total: catPlaylists.length + catVideos.length + catChannels.length,
        totalItems,
        completedItems,
        completionPercent,
      };
    },
    [data.playlists, data.videos, data.channels]
  );

  const recentItems = useMemo<RecentItem[]>(() => {
    const items: RecentItem[] = [];
    for (const v of data.videos) {
      if (v.lastAccessedAt) {
        items.push({
          id: v.id,
          itemType: 'video',
          title: v.title,
          subtitle: v.channelTitle,
          categoryId: v.categoryId,
          thumbnailUrl: getVideoThumbnailUrl(v.videoId),
          lastAccessedAt: v.lastAccessedAt,
          externalId: v.videoId,
          progressPercent: v.completed ? 100 : undefined,
        });
      }
    }
    for (const p of data.playlists) {
      if (p.lastAccessedAt) {
        const plItems = p.items ?? [];
        const activeIdx = p.lastWatchedVideoId
          ? plItems.findIndex((i) => i.videoId === p.lastWatchedVideoId)
          : -1;
        const activeItem = activeIdx >= 0 ? plItems[activeIdx] : plItems[0];
        const completedCount = plItems.filter((i) => i.completed).length;
        const progressPercent =
          plItems.length > 0 ? Math.round((completedCount / plItems.length) * 100) : undefined;

        items.push({
          id: p.id,
          itemType: 'playlist',
          title: p.title,
          subtitle: activeItem
            ? `Ep ${activeIdx >= 0 ? activeIdx + 1 : 1}/${plItems.length} • ${activeItem.title}`
            : p.channelTitle,
          categoryId: p.categoryId,
          thumbnailUrl: activeItem?.thumbnailUrl || p.thumbnailUrl || '',
          lastAccessedAt: p.lastAccessedAt,
          externalId: p.playlistId,
          activeVideoId: activeItem?.videoId,
          progressPercent,
        });
      }
    }
    return items.sort(
      (a, b) => new Date(b.lastAccessedAt).getTime() - new Date(a.lastAccessedAt).getTime()
    );
  }, [data.videos, data.playlists]);

  // Categories CRUD
  const addCategory = useCallback(
    (input: CreateCategoryInput): Category => {
      const now = new Date().toISOString();
      const maxOrder = dataRef.current.categories.reduce((max, c) => Math.max(max, c.order), -1);
      const category: Category = {
        id: generateId('cat'),
        name: input.name.trim(),
        icon: input.icon,
        accent: input.accent,
        description: input.description?.trim() ?? '',
        createdAt: now,
        updatedAt: now,
        order: maxOrder + 1,
      };
      commit((prev) => ({
        ...prev,
        categories: [...prev.categories, category],
      }));
      toast.success(`Category "${category.name}" created`);
      return category;
    },
    [commit]
  );

  const updateCategory = useCallback(
    (id: string, input: UpdateCategoryInput) => {
      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === id
            ? {
                ...c,
                ...(input.name !== undefined ? { name: input.name.trim() } : {}),
                ...(input.icon !== undefined ? { icon: input.icon } : {}),
                ...(input.accent !== undefined ? { accent: input.accent } : {}),
                ...(input.description !== undefined ? { description: input.description.trim() } : {}),
                updatedAt: now,
              }
            : c
        ),
      }));
      toast.success('Category updated');
    },
    [commit]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        categories: prev.categories
          .filter((c) => c.id !== id)
          .map((c, idx) => ({ ...c, order: idx })),
        playlists: prev.playlists.filter((p) => p.categoryId !== id),
        videos: prev.videos.filter((v) => v.categoryId !== id),
        channels: prev.channels.filter((ch) => ch.categoryId !== id),
      }));
      toast.success('Category removed');
    },
    [commit]
  );

  const reorderCategory = useCallback(
    (id: string, direction: 'up' | 'down') => {
      commit((prev) => {
        const sorted = [...prev.categories].sort((a, b) => a.order - b.order);
        const index = sorted.findIndex((c) => c.id === id);
        if (index === -1) return prev;
        const swapIndex = direction === 'up' ? index - 1 : index + 1;
        if (swapIndex < 0 || swapIndex >= sorted.length) return prev;
        const next = [...sorted];
        const temp = next[index];
        next[index] = next[swapIndex];
        next[swapIndex] = temp;
        return {
          ...prev,
          categories: next.map((c, idx) => ({ ...c, order: idx })),
        };
      });
    },
    [commit]
  );

  // Playlists CRUD & Sync
  const addPlaylist = useCallback(
    (input: CreatePlaylistInput) => {
      const existing = dataRef.current.playlists.find((p) => p.playlistId === input.playlistId);
      if (existing) {
        return { duplicate: true };
      }
      const now = new Date().toISOString();
      const playlist: Playlist = {
        id: generateId('pl'),
        title: input.title.trim() || `Playlist (${input.playlistId})`,
        playlistId: input.playlistId.trim(),
        categoryId: input.categoryId,
        description: input.description?.trim() ?? '',
        thumbnailUrl: input.thumbnailUrl,
        channelTitle: input.channelTitle,
        videoCount: input.videoCount ?? input.items?.length,
        items: input.items,
        skippedUnavailableCount: input.skippedUnavailableCount,
        lastSyncedAt: input.lastSyncedAt,
        isFavorite: Boolean(input.isFavorite),
        createdAt: now,
        updatedAt: now,
      };
      commit((prev) => ({
        ...prev,
        playlists: [playlist, ...prev.playlists],
      }));
      return { playlist };
    },
    [commit]
  );

  const updatePlaylist = useCallback(
    (id: string, input: UpdatePlaylistInput) => {
      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        playlists: prev.playlists.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(input.title !== undefined ? { title: input.title.trim() } : {}),
                ...(input.playlistId !== undefined ? { playlistId: input.playlistId.trim() } : {}),
                ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
                ...(input.description !== undefined ? { description: input.description.trim() } : {}),
                ...(input.thumbnailUrl !== undefined ? { thumbnailUrl: input.thumbnailUrl } : {}),
                ...(input.channelTitle !== undefined ? { channelTitle: input.channelTitle } : {}),
                ...(input.videoCount !== undefined ? { videoCount: input.videoCount } : {}),
                ...(input.items !== undefined ? { items: input.items } : {}),
                ...(input.skippedUnavailableCount !== undefined
                  ? { skippedUnavailableCount: input.skippedUnavailableCount }
                  : {}),
                ...(input.lastSyncedAt !== undefined ? { lastSyncedAt: input.lastSyncedAt } : {}),
                ...(input.lastWatchedVideoId !== undefined
                  ? { lastWatchedVideoId: input.lastWatchedVideoId }
                  : {}),
                ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
                updatedAt: now,
              }
            : p
        ),
      }));
    },
    [commit]
  );

  const deletePlaylist = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        playlists: prev.playlists.filter((p) => p.id !== id),
        ...(prev.lastPlayed?.type === 'playlist' && prev.lastPlayed.id === id
          ? { lastPlayed: undefined }
          : {}),
      }));
      toast.success('Playlist removed');
    },
    [commit]
  );

  const togglePlaylistFavorite = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        playlists: prev.playlists.map((p) =>
          p.id === id ? { ...p, isFavorite: !p.isFavorite, updatedAt: new Date().toISOString() } : p
        ),
      }));
    },
    [commit]
  );

  const markPlaylistAccessed = useCallback(
    (id: string, watchedVideoId?: string) => {
      const accessKey = `playlist:${id}:${watchedVideoId ?? ''}`;
      const nowMs = Date.now();
      if (
        lastSessionAccessRef.current &&
        lastSessionAccessRef.current.key === accessKey &&
        nowMs - lastSessionAccessRef.current.at < 30_000
      ) {
        return;
      }
      lastSessionAccessRef.current = { key: accessKey, at: nowMs };

      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        playlists: prev.playlists.map((p) =>
          p.id === id
            ? {
                ...p,
                lastAccessedAt: now,
                ...(watchedVideoId ? { lastWatchedVideoId: watchedVideoId } : {}),
              }
            : p
        ),
        activityLog: bumpActivity(prev.activityLog, 'opened', 1),
      }));
    },
    [commit]
  );

  const togglePlaylistItemCompleted = useCallback(
    (playlistInternalId: string, videoId: string) => {
      let becameCompleted = false;
      commit((prev) => {
        const nextPlaylists = prev.playlists.map((p) => {
          if (p.id !== playlistInternalId || !p.items) return p;
          return {
            ...p,
            updatedAt: new Date().toISOString(),
            items: p.items.map((item) => {
              if (item.videoId !== videoId) return item;
              becameCompleted = !item.completed;
              return { ...item, completed: !item.completed };
            }),
          };
        });
        const nextPositions =
          becameCompleted && prev.playbackPositions?.[videoId] !== undefined
            ? { ...prev.playbackPositions, [videoId]: 0 }
            : prev.playbackPositions;
        const nextLastPlayed =
          becameCompleted && prev.lastPlayed?.videoId === videoId
            ? { ...prev.lastPlayed, positionSeconds: 0 }
            : prev.lastPlayed;
        return {
          ...prev,
          playlists: nextPlaylists,
          playbackPositions: nextPositions,
          ...(nextLastPlayed ? { lastPlayed: nextLastPlayed } : {}),
          activityLog: becameCompleted ? bumpActivity(prev.activityLog, 'completed', 1) : prev.activityLog,
        };
      });
    },
    [commit]
  );

  const syncPlaylistById = useCallback(
    async (playlistInternalId: string): Promise<Playlist | null> => {
      const target = dataRef.current.playlists.find((p) => p.id === playlistInternalId);
      if (!target) return null;
      if (!resolvedApi.available) {
        throw new Error('Add a YouTube Data API v3 key in Settings to sync playlist videos.');
      }

      const bundle = await fetchPlaylistWithItems(
        target.playlistId,
        resolvedApi,
        target.items
      );

      const now = new Date().toISOString();
      let updated: Playlist | null = null;

      commit((prev) => ({
        ...prev,
        playlists: prev.playlists.map((p) => {
          if (p.id !== playlistInternalId) return p;
          const keepCustomTitle =
            p.title && !p.title.startsWith(`Playlist (${p.playlistId})`) && p.lastSyncedAt
              ? p.title
              : bundle.title;
          updated = {
            ...p,
            title: keepCustomTitle,
            channelTitle: bundle.channelTitle || p.channelTitle,
            thumbnailUrl: bundle.thumbnailUrl || p.thumbnailUrl,
            description: p.description || bundle.description,
            videoCount: bundle.videoCount,
            items: bundle.items,
            skippedUnavailableCount: bundle.skippedUnavailableCount,
            lastSyncedAt: now,
            updatedAt: now,
          };
          return updated;
        }),
      }));

      toast.success(`Playlist synced — ${bundle.items.length} videos loaded`);
      return updated;
    },
    [resolvedApi, commit]
  );

  // Videos CRUD
  const addVideo = useCallback(
    (input: CreateVideoInput) => {
      const existing = dataRef.current.videos.find((v) => v.videoId === input.videoId);
      if (existing) {
        return { duplicate: true };
      }
      const now = new Date().toISOString();
      const video: Video = {
        id: generateId('vid'),
        title: input.title.trim() || `Video (${input.videoId})`,
        videoId: input.videoId.trim(),
        channelTitle: input.channelTitle?.trim() || undefined,
        channelId: input.channelId?.trim() || undefined,
        durationSeconds: input.durationSeconds,
        durationFormatted: input.durationFormatted,
        viewCount: input.viewCount,
        publishedAt: input.publishedAt,
        completed: false,
        categoryId: input.categoryId,
        description: input.description?.trim() ?? '',
        isFavorite: Boolean(input.isFavorite),
        isWatchLater: Boolean(input.isWatchLater),
        createdAt: now,
        updatedAt: now,
      };
      commit((prev) => ({
        ...prev,
        videos: [video, ...prev.videos],
      }));
      return { video };
    },
    [commit]
  );

  const updateVideo = useCallback(
    (id: string, input: UpdateVideoInput) => {
      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) =>
          v.id === id
            ? {
                ...v,
                ...(input.title !== undefined ? { title: input.title.trim() } : {}),
                ...(input.videoId !== undefined ? { videoId: input.videoId.trim() } : {}),
                ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
                ...(input.channelTitle !== undefined ? { channelTitle: input.channelTitle } : {}),
                ...(input.channelId !== undefined ? { channelId: input.channelId } : {}),
                ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
                ...(input.durationFormatted !== undefined
                  ? { durationFormatted: input.durationFormatted }
                  : {}),
                ...(input.viewCount !== undefined ? { viewCount: input.viewCount } : {}),
                ...(input.publishedAt !== undefined ? { publishedAt: input.publishedAt } : {}),
                ...(input.completed !== undefined ? { completed: input.completed } : {}),
                ...(input.description !== undefined ? { description: input.description.trim() } : {}),
                ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
                ...(input.isWatchLater !== undefined ? { isWatchLater: input.isWatchLater } : {}),
                updatedAt: now,
              }
            : v
        ),
      }));
    },
    [commit]
  );

  const deleteVideo = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        videos: prev.videos.filter((v) => v.id !== id),
        ...(prev.lastPlayed?.type === 'video' && prev.lastPlayed.id === id
          ? { lastPlayed: undefined }
          : {}),
      }));
      toast.success('Video removed');
    },
    [commit]
  );

  const toggleVideoFavorite = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) =>
          v.id === id ? { ...v, isFavorite: !v.isFavorite, updatedAt: new Date().toISOString() } : v
        ),
      }));
    },
    [commit]
  );

  const toggleVideoWatchLater = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) =>
          v.id === id ? { ...v, isWatchLater: !v.isWatchLater, updatedAt: new Date().toISOString() } : v
        ),
      }));
    },
    [commit]
  );

  const toggleVideoCompleted = useCallback(
    (id: string) => {
      let becameCompleted = false;
      let targetVideoId = '';
      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) => {
          if (v.id !== id) return v;
          becameCompleted = !v.completed;
          targetVideoId = v.videoId;
          return { ...v, completed: !v.completed, updatedAt: new Date().toISOString() };
        }),
        playbackPositions:
          becameCompleted && targetVideoId && prev.playbackPositions?.[targetVideoId] !== undefined
            ? { ...prev.playbackPositions, [targetVideoId]: 0 }
            : prev.playbackPositions,
        ...(becameCompleted && targetVideoId && prev.lastPlayed?.videoId === targetVideoId
          ? { lastPlayed: { ...prev.lastPlayed, positionSeconds: 0 } }
          : {}),
        activityLog: becameCompleted ? bumpActivity(prev.activityLog, 'completed', 1) : prev.activityLog,
      }));
    },
    [commit]
  );

  const markVideoAccessed = useCallback(
    (id: string) => {
      const accessKey = `video:${id}`;
      const nowMs = Date.now();
      if (
        lastSessionAccessRef.current &&
        lastSessionAccessRef.current.key === accessKey &&
        nowMs - lastSessionAccessRef.current.at < 30_000
      ) {
        return;
      }
      lastSessionAccessRef.current = { key: accessKey, at: nowMs };

      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) => (v.id === id ? { ...v, lastAccessedAt: now } : v)),
        activityLog: bumpActivity(prev.activityLog, 'opened', 1),
      }));
    },
    [commit]
  );

  const syncVideoById = useCallback(
    async (id: string): Promise<Video | null> => {
      const target = dataRef.current.videos.find((v) => v.id === id);
      if (!target) return null;
      if (!resolvedApi.available) {
        throw new Error('Add a YouTube Data API v3 key in Settings to sync video metadata.');
      }

      const meta = await fetchVideoMetadata(target.videoId, resolvedApi);
      if (!meta) {
        throw new Error('Video not found or private on YouTube.');
      }

      const now = new Date().toISOString();
      let updatedVideo: Video | null = null;

      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) => {
          if (v.id !== id) return v;
          const isFallbackTitle = !v.title || v.title.startsWith(`Video (${v.videoId})`);
          updatedVideo = {
            ...v,
            title: isFallbackTitle ? meta.title : v.title,
            channelTitle: meta.channelTitle || v.channelTitle,
            channelId: meta.channelId || v.channelId,
            durationSeconds: meta.durationSeconds || v.durationSeconds,
            durationFormatted: meta.durationFormatted || v.durationFormatted,
            viewCount: meta.viewCount ?? v.viewCount,
            publishedAt: meta.publishedAt || v.publishedAt,
            updatedAt: now,
          };
          return updatedVideo;
        }),
      }));

      toast.success('Video metadata synced from YouTube');
      return updatedVideo;
    },
    [resolvedApi, commit]
  );

  const syncMissingVideosMetadata = useCallback(async (): Promise<number> => {
    if (!resolvedApi.available) {
      throw new Error('Add a YouTube Data API v3 key in Settings to sync video metadata.');
    }

    const candidates = dataRef.current.videos.filter(
      (v) => !v.durationFormatted || !v.channelTitle || !v.channelId || v.viewCount === undefined
    );
    if (candidates.length === 0) {
      toast.info('All saved videos already have rich YouTube metadata');
      return 0;
    }

    const metaMap = await fetchVideosBatchMetadata(
      candidates.map((v) => v.videoId),
      resolvedApi
    );

    let updatedCount = 0;
    const now = new Date().toISOString();

    commit((prev) => ({
      ...prev,
      videos: prev.videos.map((v) => {
        const meta = metaMap.get(v.videoId);
        if (!meta) return v;
        const isFallbackTitle = !v.title || v.title.startsWith(`Video (${v.videoId})`);
        const next: Video = {
          ...v,
          title: isFallbackTitle ? meta.title : v.title,
          channelTitle: v.channelTitle || meta.channelTitle || undefined,
          channelId: v.channelId || meta.channelId || undefined,
          durationSeconds: v.durationSeconds || meta.durationSeconds || undefined,
          durationFormatted: v.durationFormatted || meta.durationFormatted || undefined,
          viewCount: v.viewCount ?? meta.viewCount,
          publishedAt: v.publishedAt || meta.publishedAt,
          updatedAt: now,
        };
        updatedCount += 1;
        return next;
      }),
    }));

    toast.success(`Synced metadata for ${updatedCount} video${updatedCount === 1 ? '' : 's'}`);
    return updatedCount;
  }, [resolvedApi, commit]);

  const saveVideoNote = useCallback(
    (videoId: string, content: string) => {
      const trimmedId = videoId.trim();
      if (!trimmedId) return;
      commit((prev) => {
        const nextNotes = { ...prev.videoNotes };
        if (!content.trim()) {
          delete nextNotes[trimmedId];
        } else {
          nextNotes[trimmedId] = {
            content,
            updatedAt: new Date().toISOString(),
          };
        }
        return {
          ...prev,
          videoNotes: nextNotes,
        };
      });
    },
    [commit]
  );

  const recordStudyMinutes = useCallback(
    (minutesDelta: number) => {
      const clean = Math.round(minutesDelta);
      if (!Number.isFinite(clean) || clean <= 0) return;
      commit((prev) => ({
        ...prev,
        activityLog: bumpActivity(prev.activityLog, 'studyMinutes', clean),
      }));
    },
    [commit]
  );

  const savePlaybackProgress = useCallback(
    (input: {
      type?: 'playlist' | 'video';
      id?: string;
      videoId: string;
      title: string;
      thumbnailUrl?: string;
      positionSeconds: number;
      durationSeconds?: number;
      ended?: boolean;
    }) => {
      const cleanVideoId = input.videoId.trim();
      if (!cleanVideoId) return;

      const rawSec = Number.isFinite(input.positionSeconds) ? Math.max(0, Math.floor(input.positionSeconds)) : 0;
      const durSec =
        input.durationSeconds !== undefined && Number.isFinite(input.durationSeconds) && input.durationSeconds > 0
          ? Math.floor(input.durationSeconds)
          : undefined;
      const reachedEnd = Boolean(input.ended || (durSec !== undefined && durSec > 10 && rawSec >= durSec - 2));
      const nextPos = reachedEnd ? 0 : rawSec;

      commit((prev) => {
        const prevPos = prev.playbackPositions?.[cleanVideoId] ?? 0;
        const targetSame =
          !input.type ||
          !input.id ||
          (prev.lastPlayed?.type === input.type &&
            prev.lastPlayed?.id === input.id &&
            prev.lastPlayed?.videoId === cleanVideoId);

        if (!reachedEnd && targetSame && Math.abs(prevPos - nextPos) < 3) {
          return prev;
        }

        const nextPositions = {
          ...(prev.playbackPositions ?? {}),
          [cleanVideoId]: nextPos,
        };

        const nextLastPlayed: LastPlayedItem | undefined =
          input.type && input.id
            ? {
                type: input.type,
                id: input.id,
                videoId: cleanVideoId,
                title: input.title || prev.lastPlayed?.title || 'Lesson',
                thumbnailUrl: input.thumbnailUrl || prev.lastPlayed?.thumbnailUrl,
                positionSeconds: nextPos,
                durationSeconds: durSec ?? prev.lastPlayed?.durationSeconds,
                updatedAt: new Date().toISOString(),
              }
            : prev.lastPlayed;

        return {
          ...prev,
          playbackPositions: nextPositions,
          ...(nextLastPlayed ? { lastPlayed: nextLastPlayed } : {}),
        };
      });
    },
    [commit]
  );

  const markLastPlayed = useCallback(
    (item: Omit<LastPlayedItem, 'updatedAt'>) => {
      commit((prev) => {
        const storedPos = item.videoId ? prev.playbackPositions?.[item.videoId] : undefined;
        const positionSeconds =
          storedPos !== undefined ? storedPos : Math.max(0, Math.floor(item.positionSeconds));

        if (
          prev.lastPlayed?.type === item.type &&
          prev.lastPlayed?.id === item.id &&
          prev.lastPlayed?.videoId === item.videoId &&
          prev.lastPlayed?.positionSeconds === positionSeconds
        ) {
          return prev;
        }

        return {
          ...prev,
          lastPlayed: {
            ...item,
            positionSeconds,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [commit]
  );

  // Channels CRUD & API Sync
  const findSavedChannel = useCallback(
    (channelId?: string, channelUrl?: string): Channel | undefined => {
      if (channelId) {
        const byId = dataRef.current.channels.find((c) => c.channelId === channelId);
        if (byId) return byId;
      }
      if (channelUrl) {
        const norm = channelUrl.trim().toLowerCase().replace(/\/+$/, '');
        return dataRef.current.channels.find(
          (c) => c.channelUrl.trim().toLowerCase().replace(/\/+$/, '') === norm
        );
      }
      return undefined;
    },
    []
  );

  const addChannel = useCallback(
    (input: CreateChannelInput) => {
      const normUrl = input.channelUrl.trim().toLowerCase().replace(/\/+$/, '');
      const existing = dataRef.current.channels.find(
        (c) =>
          (input.channelId && c.channelId === input.channelId) ||
          c.channelUrl.trim().toLowerCase().replace(/\/+$/, '') === normUrl
      );
      if (existing) {
        return { duplicate: true, existing };
      }
      const now = new Date().toISOString();
      const channel: Channel = {
        id: generateId('ch'),
        name: input.name.trim(),
        channelUrl: input.channelUrl.trim(),
        channelId: input.channelId?.trim() || undefined,
        handle: input.handle?.trim() || undefined,
        avatarUrl: input.avatarUrl?.trim() || undefined,
        bannerUrl: input.bannerUrl?.trim() || undefined,
        subscriberCount: input.subscriberCount,
        videoCount: input.videoCount,
        uploadsPlaylistId: input.uploadsPlaylistId?.trim() || undefined,
        lastMetadataSyncAt: input.lastMetadataSyncAt,
        categoryId: input.categoryId,
        description: input.description?.trim() ?? '',
        createdAt: now,
        updatedAt: now,
      };
      commit((prev) => ({
        ...prev,
        channels: [channel, ...prev.channels],
      }));
      return { channel };
    },
    [commit]
  );

  const updateChannel = useCallback(
    (id: string, input: UpdateChannelInput) => {
      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        channels: prev.channels.map((c) =>
          c.id === id
            ? {
                ...c,
                ...(input.name !== undefined ? { name: input.name.trim() } : {}),
                ...(input.channelUrl !== undefined ? { channelUrl: input.channelUrl.trim() } : {}),
                ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
                ...(input.description !== undefined ? { description: input.description.trim() } : {}),
                ...(input.channelId !== undefined ? { channelId: input.channelId } : {}),
                ...(input.handle !== undefined ? { handle: input.handle } : {}),
                ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
                ...(input.bannerUrl !== undefined ? { bannerUrl: input.bannerUrl } : {}),
                ...(input.subscriberCount !== undefined ? { subscriberCount: input.subscriberCount } : {}),
                ...(input.videoCount !== undefined ? { videoCount: input.videoCount } : {}),
                ...(input.uploadsPlaylistId !== undefined
                  ? { uploadsPlaylistId: input.uploadsPlaylistId }
                  : {}),
                ...(input.lastMetadataSyncAt !== undefined
                  ? { lastMetadataSyncAt: input.lastMetadataSyncAt }
                  : {}),
                updatedAt: now,
              }
            : c
        ),
      }));
      toast.success('Channel updated');
    },
    [commit]
  );

  const deleteChannel = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        channels: prev.channels.filter((c) => c.id !== id),
      }));
      toast.success('Channel removed');
    },
    [commit]
  );

  const syncChannelById = useCallback(
    async (id: string, options?: { silent?: boolean }): Promise<Channel | null> => {
      const target = dataRef.current.channels.find((c) => c.id === id);
      if (!target) return null;
      if (!resolvedApi.available) {
        throw new Error('Add a YouTube Data API v3 key in Settings to sync channel details.');
      }

      const details = await resolveAndFetchChannel(
        target.channelId || target.channelUrl,
        resolvedApi
      );

      const now = new Date().toISOString();
      let synced: Channel | null = null;

      commit((prev) => ({
        ...prev,
        channels: prev.channels.map((c) => {
          if (c.id !== id) return c;
          synced = {
            ...c,
            name: c.name.trim() || details.title,
            channelId: details.channelId,
            handle: details.handle || c.handle,
            avatarUrl: details.avatarUrl || c.avatarUrl,
            bannerUrl: details.bannerUrl || c.bannerUrl,
            subscriberCount: details.subscriberCount ?? c.subscriberCount,
            videoCount: details.videoCount ?? c.videoCount,
            uploadsPlaylistId: details.uploadsPlaylistId || c.uploadsPlaylistId,
            description: c.description.trim() || details.description || '',
            lastMetadataSyncAt: now,
            updatedAt: now,
          };
          return synced;
        }),
      }));

      if (!options?.silent) {
        toast.success(`Synced "${details.title}" metadata`);
      }
      return synced;
    },
    [resolvedApi, commit]
  );

  const syncAllMissingChannels = useCallback(async (): Promise<number> => {
    if (!resolvedApi.available) {
      throw new Error('Add a YouTube Data API v3 key in Settings to sync channel details.');
    }

    const targets = dataRef.current.channels.filter(
      (c) => !c.channelId || !c.avatarUrl || !c.uploadsPlaylistId
    );
    if (targets.length === 0) {
      toast.info('All saved channels already have full YouTube metadata');
      return 0;
    }

    let count = 0;
    for (const ch of targets) {
      try {
        const res = await syncChannelById(ch.id, { silent: true });
        if (res) count += 1;
      } catch {
        // Continue syncing remaining channels gracefully
      }
    }

    if (count > 0) {
      toast.success(`Upgraded ${count} channel${count === 1 ? '' : 's'} with full YouTube metadata`);
    } else {
      toast.error('Could not sync channel metadata. Check channel URLs or API key.');
    }
    return count;
  }, [resolvedApi, syncChannelById]);

  // Settings & Data Management
  const updateSettings = useCallback(
    (partial: Partial<Settings>) => {
      commit((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...partial,
          playerPreferences: {
            ...prev.settings.playerPreferences,
            ...(partial.playerPreferences ?? {}),
          },
          onboarding: {
            ...prev.settings.onboarding,
            ...(partial.onboarding ?? {}),
          },
          studyReminder: {
            enabled: partial.studyReminder?.enabled ?? prev.settings.studyReminder?.enabled ?? false,
            time: partial.studyReminder?.time ?? prev.settings.studyReminder?.time ?? '20:00',
          },
        },
      }));
    },
    [commit]
  );

  const importAllData = useCallback(
    (nextData: LearningHubData) => {
      commit(() => nextData);
    },
    [commit]
  );

  const resetAllData = useCallback(() => {
    const initial = createInitialData();
    if (authModeRef.current === 'guest') {
      clearGuestWorkspace();
      setGuestTourCompleted(true);
      dataRef.current = initial;
      setData(initial);
      saveGuestWorkspace(initial);
      return;
    }
    const activeUser = userRef.current;
    if (authModeRef.current === 'authenticated' && activeUser) {
      void clearUserWorkspaceFromIdb(activeUser.sub);
      void clearUserSearchCache(activeUser.sub);
      commit(() => initial);
    }
  }, [commit]);

  const dismissNotice = useCallback(() => setStorageNotice(null), []);

  // Isolated sync state value: updating syncStatus/lastSyncedAt/syncError NEVER
  // invalidates LearningContext consumers (such as PlayerPage / YouTubePlayer).
  const syncValue = useMemo<SyncStatusContextValue>(
    () => ({
      isInitialBootLoading,
      hasHydratedOnce,
      hasCompletedDriveSync,
      syncStatus,
      lastSyncedAt,
      syncError,
      hasPendingChanges,
      syncNow,
      handleReconnectDrive,
    }),
    [
      isInitialBootLoading,
      hasHydratedOnce,
      hasCompletedDriveSync,
      syncStatus,
      lastSyncedAt,
      syncError,
      hasPendingChanges,
      syncNow,
      handleReconnectDrive,
    ]
  );

  const value = useMemo<LearningContextValue>(
    () => ({
      data,
      conflictState,
      firstName,
      resolvedApi,
      storageNotice,
      dismissNotice,
      tourOpen,
      tourJustCompleted,
      openTour,
      closeTour,
      commandPaletteOpen,
      setCommandPaletteOpen,
      shortcutsOpen,
      setShortcutsOpen,
      sortedCategories,
      recentItems,
      getCategoryById,
      getCategoryCounts,
      resolveConflict,
      addCategory,
      updateCategory,
      deleteCategory,
      reorderCategory,
      addPlaylist,
      updatePlaylist,
      deletePlaylist,
      togglePlaylistFavorite,
      markPlaylistAccessed,
      togglePlaylistItemCompleted,
      syncPlaylistById,
      addVideo,
      updateVideo,
      deleteVideo,
      toggleVideoFavorite,
      toggleVideoWatchLater,
      toggleVideoCompleted,
      markVideoAccessed,
      syncVideoById,
      syncMissingVideosMetadata,
      saveVideoNote,
      recordStudyMinutes,
      savePlaybackProgress,
      markLastPlayed,
      addChannel,
      updateChannel,
      deleteChannel,
      syncChannelById,
      syncAllMissingChannels,
      findSavedChannel,
      updateSettings,
      importAllData,
      resetAllData,
    }),
    [
      data,
      conflictState,
      firstName,
      resolvedApi,
      storageNotice,
      dismissNotice,
      tourOpen,
      tourJustCompleted,
      openTour,
      closeTour,
      commandPaletteOpen,
      shortcutsOpen,
      sortedCategories,
      recentItems,
      getCategoryById,
      getCategoryCounts,
      resolveConflict,
      addCategory,
      updateCategory,
      deleteCategory,
      reorderCategory,
      addPlaylist,
      updatePlaylist,
      deletePlaylist,
      togglePlaylistFavorite,
      markPlaylistAccessed,
      togglePlaylistItemCompleted,
      syncPlaylistById,
      addVideo,
      updateVideo,
      deleteVideo,
      toggleVideoFavorite,
      toggleVideoWatchLater,
      toggleVideoCompleted,
      markVideoAccessed,
      syncVideoById,
      syncMissingVideosMetadata,
      saveVideoNote,
      recordStudyMinutes,
      savePlaybackProgress,
      markLastPlayed,
      addChannel,
      updateChannel,
      deleteChannel,
      syncChannelById,
      syncAllMissingChannels,
      findSavedChannel,
      updateSettings,
      importAllData,
      resetAllData,
    ]
  );

  return (
    <SyncStatusContext.Provider value={syncValue}>
      <LearningContext.Provider value={value}>{children}</LearningContext.Provider>
    </SyncStatusContext.Provider>
  );
}

export function useLearning(): LearningContextValue {
  const ctx = useContext(LearningContext);
  if (!ctx) {
    throw new Error('useLearning must be used within a LearningProvider');
  }
  return ctx;
}

export function useSyncStatus(): SyncStatusContextValue {
  const ctx = useContext(SyncStatusContext);
  if (!ctx) {
    throw new Error('useSyncStatus must be used within a LearningProvider');
  }
  return ctx;
}
