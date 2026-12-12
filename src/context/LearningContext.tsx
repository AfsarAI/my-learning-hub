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
import { clearUserSearchCache, createInitialData } from '../services/storageService';
import {
  fetchPlaylistWithItems,
  resolveYouTubeApiKey,
  type ResolvedApiKey,
} from '../services/youtubeApiService';
import type {
  Category,
  CategoryAccent,
  CategoryIconName,
  Channel,
  CloudConflictState,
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
  durationSeconds?: number;
  durationFormatted?: string;
  description?: string;
  isFavorite?: boolean;
  isWatchLater?: boolean;
}

interface UpdateVideoInput {
  title?: string;
  videoId?: string;
  categoryId?: string;
  channelTitle?: string;
  durationSeconds?: number;
  durationFormatted?: string;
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
}

interface UpdateChannelInput {
  name?: string;
  channelUrl?: string;
  categoryId?: string;
  description?: string;
}

interface LearningContextValue {
  data: LearningHubData;
  isHydrating: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  conflictState: CloudConflictState | null;
  firstName: string;
  resolvedApi: ResolvedApiKey;
  storageNotice: string | null;
  dismissNotice: () => void;

  // Interactive Tour, Command Palette, & Shortcuts
  tourOpen: boolean;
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

  // Sync & Conflict resolution
  syncNow: () => Promise<void>;
  handleReconnectDrive: () => Promise<void>;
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

  // Videos CRUD
  addVideo: (input: CreateVideoInput) => { video?: Video; duplicate?: boolean };
  updateVideo: (id: string, input: UpdateVideoInput) => void;
  deleteVideo: (id: string) => void;
  toggleVideoFavorite: (id: string) => void;
  toggleVideoWatchLater: (id: string) => void;
  toggleVideoCompleted: (id: string) => void;
  markVideoAccessed: (id: string) => void;

  // Video Study Notes
  saveVideoNote: (videoId: string, content: string) => void;

  // Channels CRUD
  addChannel: (input: CreateChannelInput) => { channel?: Channel; duplicate?: boolean };
  updateChannel: (id: string, input: UpdateChannelInput) => void;
  deleteChannel: (id: string) => void;

  // Settings & Data Management
  updateSettings: (partial: Partial<Settings>) => void;
  importAllData: (nextData: LearningHubData) => void;
  resetAllData: () => void;
}

const LearningContext = createContext<LearningContextValue | null>(null);

const CLOUD_SYNC_DEBOUNCE_MS = 2500;

function bumpActivity(
  log: LearningHubData['activityLog'],
  field: 'opened' | 'completed',
  delta = 1
): LearningHubData['activityLog'] {
  const key = getLocalDateKey();
  const prev = log[key] ?? { opened: 0, completed: 0 };
  return {
    ...log,
    [key]: {
      ...prev,
      [field]: Math.max(0, prev[field] + delta),
    },
  };
}

export function LearningProvider({ children }: { children: ReactNode }) {
  const { authMode, user, getValidToken, reconnectDrive } = useAuth();

  const [data, setData] = useState<LearningHubData>(() => createInitialData());
  const [isHydrating, setIsHydrating] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [conflictState, setConflictState] = useState<CloudConflictState | null>(null);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

  const [tourOpen, setTourOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const dataRef = useRef<LearningHubData>(data);
  dataRef.current = data;

  const prevAuthModeRef = useRef(authMode);
  const guestUpgradeSnapshotRef = useRef<LearningHubData | null>(null);
  const driveFileIdRef = useRef<string | undefined>(undefined);
  const syncTimerRef = useRef<number | null>(null);

  // Capture guest edits right when transitioning from guest -> authenticated
  if (prevAuthModeRef.current === 'guest' && authMode === 'authenticated') {
    if (hasUserContent(dataRef.current)) {
      guestUpgradeSnapshotRef.current = dataRef.current;
    }
  }
  prevAuthModeRef.current = authMode;

  const performDriveUpload = useCallback(
    async (payload: LearningHubData, explicitToken?: string | null) => {
      if (authMode !== 'authenticated' || !user) return;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const token = explicitToken ?? (await getValidToken());
        if (!token) {
          setSyncStatus('paused_token_expired');
          await saveDriveMetaToIdb(user.sub, {
            fileId: driveFileIdRef.current,
            lastSyncedAt: lastSyncedAt ?? undefined,
            hasPendingChanges: true,
          });
          return;
        }

        const meta = await uploadWorkspace(token, payload, driveFileIdRef.current);
        driveFileIdRef.current = meta.id;
        const syncedTime = meta.modifiedTime || new Date().toISOString();
        setLastSyncedAt(syncedTime);
        setSyncStatus('synced');
        await saveDriveMetaToIdb(user.sub, {
          fileId: meta.id,
          lastSyncedAt: syncedTime,
          hasPendingChanges: false,
        });
      } catch (err) {
        if (err instanceof DriveAuthError) {
          setSyncStatus('paused_token_expired');
          setSyncError(err.message);
        } else {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Google Drive sync failed.');
        }
        await saveDriveMetaToIdb(user.sub, {
          fileId: driveFileIdRef.current,
          lastSyncedAt: lastSyncedAt ?? undefined,
          hasPendingChanges: true,
        });
      }
    },
    [authMode, user, getValidToken, lastSyncedAt]
  );

  // Hydrate workspace whenever authMode or user.sub changes
  useEffect(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    if (authMode === 'unauthenticated') {
      driveFileIdRef.current = undefined;
      guestUpgradeSnapshotRef.current = null;
      setConflictState(null);
      setLastSyncedAt(null);
      setSyncError(null);
      setSyncStatus('idle');
      setIsHydrating(false);
      setTourOpen(false);
      setCommandPaletteOpen(false);
      setShortcutsOpen(false);
      setData(createInitialData());
      return;
    }

    if (authMode === 'guest') {
      driveFileIdRef.current = undefined;
      setConflictState(null);
      setLastSyncedAt(null);
      setSyncError(null);
      setSyncStatus('guest');
      const guestData = loadGuestWorkspace() ?? createInitialData();
      setData(guestData);
      saveGuestWorkspace(guestData);
      setIsHydrating(false);

      // Launch tour once per guest session if not yet completed
      if (!isGuestTourCompleted()) {
        setTourOpen(true);
      }
      return;
    }

    if (!user) return;
    let cancelled = false;

    const hydrateAuthenticated = async () => {
      setIsHydrating(true);
      setSyncError(null);
      setSyncStatus('syncing');

      try {
        const guestSnapshot = guestUpgradeSnapshotRef.current;
        guestUpgradeSnapshotRef.current = null;
        clearGuestWorkspace();

        const [idbData, driveMeta] = await Promise.all([
          loadUserWorkspaceFromIdb(user.sub),
          loadDriveMetaFromIdb(user.sub),
        ]);

        if (cancelled) return;
        driveFileIdRef.current = driveMeta.fileId;
        if (driveMeta.lastSyncedAt) {
          setLastSyncedAt(driveMeta.lastSyncedAt);
        }

        if (idbData) {
          setData(idbData);
        } else if (guestSnapshot) {
          setData(guestSnapshot);
        }

        const token = await getValidToken();
        if (!token || cancelled) {
          const fallback = idbData ?? guestSnapshot ?? createInitialData();
          if (!idbData && !guestSnapshot) {
            setData(fallback);
          }
          setSyncStatus('paused_token_expired');
          setIsHydrating(false);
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
            setData(cloudData);
            setConflictState({
              sourceLabel: 'Guest Explore Session',
              localData: guestSnapshot,
              cloudData,
              cloudFileId: cloudFile.id,
            });
            setSyncStatus('synced');
            setIsHydrating(false);
            return;
          }

          if (idbData && driveMeta.hasPendingChanges) {
            if (new Date(idbData.updatedAt).getTime() > new Date(cloudData.updatedAt).getTime()) {
              setData(idbData);
              setConflictState({
                sourceLabel: 'Offline Local Cache',
                localData: idbData,
                cloudData,
                cloudFileId: cloudFile.id,
              });
              setSyncStatus('idle');
              setIsHydrating(false);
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

          setData(mergedLocalKey);
          await saveUserWorkspaceToIdb(user.sub, mergedLocalKey);
          const syncedAt = cloudFile.modifiedTime || new Date().toISOString();
          setLastSyncedAt(syncedAt);
          setSyncStatus('synced');
          await saveDriveMetaToIdb(user.sub, {
            fileId: cloudFile.id,
            lastSyncedAt: syncedAt,
            hasPendingChanges: false,
          });

          if (!mergedLocalKey.settings.onboarding.completedTour) {
            setTourOpen(true);
          }
        } else {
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

          setData(initialChoice);
          await saveUserWorkspaceToIdb(user.sub, initialChoice);
          await performDriveUpload(initialChoice, token);

          if (!initialChoice.settings.onboarding.completedTour) {
            setTourOpen(true);
          }
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DriveAuthError) {
          setSyncStatus('paused_token_expired');
          setSyncError(err.message);
        } else {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Unable to sync with Google Drive.');
        }
      } finally {
        if (!cancelled) {
          setIsHydrating(false);
        }
      }
    };

    void hydrateAuthenticated();

    return () => {
      cancelled = true;
    };
  }, [authMode, user, getValidToken, performDriveUpload]);

  const commit = useCallback(
    (updater: (prev: LearningHubData) => LearningHubData) => {
      setData((prev) => {
        const updated = updater(prev);
        const next: LearningHubData = {
          ...updated,
          updatedAt: new Date().toISOString(),
        };

        saveUiPrefs({
          theme: next.settings.theme,
          sidebarCollapsed: next.settings.sidebarCollapsed,
        });

        if (authMode === 'guest') {
          saveGuestWorkspace(next);
          return next;
        }

        if (authMode === 'authenticated' && user) {
          void saveUserWorkspaceToIdb(user.sub, next);
          void saveDriveMetaToIdb(user.sub, {
            fileId: driveFileIdRef.current,
            lastSyncedAt: lastSyncedAt ?? undefined,
            hasPendingChanges: true,
          });

          if (syncTimerRef.current !== null) {
            window.clearTimeout(syncTimerRef.current);
          }
          syncTimerRef.current = window.setTimeout(() => {
            syncTimerRef.current = null;
            void performDriveUpload(next);
          }, CLOUD_SYNC_DEBOUNCE_MS);
        }

        return next;
      });
    },
    [authMode, user, lastSyncedAt, performDriveUpload]
  );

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
      if (authMode === 'guest') {
        setGuestTourCompleted(true);
        return;
      }
      if (authMode === 'authenticated') {
        commit((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            onboarding: {
              completedTour: true,
              dismissedAt: new Date().toISOString(),
            },
          },
        }));
      }
    },
    [authMode, commit]
  );

  const syncNow = useCallback(async () => {
    if (authMode !== 'authenticated' || !user) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    let token = await getValidToken();
    if (!token) {
      token = await reconnectDrive();
    }
    if (!token) return;
    await performDriveUpload(dataRef.current, token);
    toast.success('Synced to Google Drive');
  }, [authMode, user, getValidToken, reconnectDrive, performDriveUpload]);

  const handleReconnectDrive = useCallback(async () => {
    if (!user) return;
    const token = await reconnectDrive();
    if (!token) return;

    setSyncStatus('syncing');
    try {
      const driveMeta = await loadDriveMetaFromIdb(user.sub);
      const cloudFile = await findWorkspaceFile(token);

      if (cloudFile && !driveMeta.hasPendingChanges) {
        driveFileIdRef.current = cloudFile.id;
        const cloudData = await downloadWorkspace(token, cloudFile.id);
        const cloudTs = new Date(cloudData.updatedAt).getTime();
        const localTs = new Date(dataRef.current.updatedAt).getTime();
        if (cloudTs > localTs) {
          setData(cloudData);
          await saveUserWorkspaceToIdb(user.sub, cloudData);
          const syncedAt = cloudFile.modifiedTime || new Date().toISOString();
          setLastSyncedAt(syncedAt);
          setSyncStatus('synced');
          await saveDriveMetaToIdb(user.sub, {
            fileId: cloudFile.id,
            lastSyncedAt: syncedAt,
            hasPendingChanges: false,
          });
          toast.success('Google Drive reconnected and synced latest backup');
          return;
        }
      }

      await performDriveUpload(dataRef.current, token);
      toast.success('Google Drive reconnected and synced');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sync with Google Drive.';
      setSyncError(msg);
      setSyncStatus('error');
      toast.error(msg);
    }
  }, [user, reconnectDrive, performDriveUpload]);

  const resolveConflict = useCallback(
    async (choice: 'merge' | 'cloud' | 'local') => {
      if (!conflictState || !user) return;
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
      setData(chosen);
      await saveUserWorkspaceToIdb(user.sub, chosen);

      if (choice === 'cloud') {
        setSyncStatus('synced');
        await saveDriveMetaToIdb(user.sub, {
          fileId: cloudFileId,
          lastSyncedAt: new Date().toISOString(),
          hasPendingChanges: false,
        });
        toast.success('Loaded your Google Drive backup');
      } else {
        await performDriveUpload(chosen);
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
    [conflictState, user, performDriveUpload]
  );

  const resolvedApi = useMemo(
    () => resolveYouTubeApiKey(data.settings.youtubeApiKey),
    [data.settings.youtubeApiKey]
  );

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
      const maxOrder = data.categories.reduce((max, c) => Math.max(max, c.order), -1);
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
    [commit, data.categories]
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
          .sort((a, b) => a.order - b.order)
          .map((c, index) => ({ ...c, order: index })),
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
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= sorted.length) return prev;
        const swapped = [...sorted];
        [swapped[index], swapped[targetIndex]] = [swapped[targetIndex], swapped[index]];
        return {
          ...prev,
          categories: swapped.map((c, i) => ({ ...c, order: i })),
        };
      });
    },
    [commit]
  );

  // Playlists CRUD & API Sync
  const addPlaylist = useCallback(
    (input: CreatePlaylistInput) => {
      const existing = data.playlists.find((p) => p.playlistId === input.playlistId);
      if (existing) {
        return { duplicate: true };
      }
      const now = new Date().toISOString();
      const playlist: Playlist = {
        id: generateId('pl'),
        title: input.title.trim() || `Playlist (${input.playlistId})`,
        playlistId: input.playlistId.trim(),
        thumbnailUrl: input.thumbnailUrl?.trim() || undefined,
        channelTitle: input.channelTitle?.trim() || undefined,
        videoCount: input.videoCount ?? input.items?.length,
        items: input.items,
        skippedUnavailableCount: input.skippedUnavailableCount,
        lastSyncedAt: input.lastSyncedAt,
        categoryId: input.categoryId,
        description: input.description?.trim() ?? '',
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
    [commit, data.playlists]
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
                ...(input.thumbnailUrl !== undefined
                  ? { thumbnailUrl: input.thumbnailUrl.trim() || undefined }
                  : {}),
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
        return {
          ...prev,
          playlists: nextPlaylists,
          activityLog: becameCompleted ? bumpActivity(prev.activityLog, 'completed', 1) : prev.activityLog,
        };
      });
    },
    [commit]
  );

  const syncPlaylistById = useCallback(
    async (playlistInternalId: string): Promise<Playlist | null> => {
      const target = data.playlists.find((p) => p.id === playlistInternalId);
      if (!target) return null;
      if (!resolvedApi.apiKey) {
        toast.error('YouTube Data API v3 key required. Add it in Settings.');
        return null;
      }

      const bundle = await fetchPlaylistWithItems(
        target.playlistId,
        resolvedApi.apiKey,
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
    [data.playlists, resolvedApi.apiKey, commit]
  );

  // Videos CRUD
  const addVideo = useCallback(
    (input: CreateVideoInput) => {
      const existing = data.videos.find((v) => v.videoId === input.videoId);
      if (existing) {
        return { duplicate: true };
      }
      const now = new Date().toISOString();
      const video: Video = {
        id: generateId('vid'),
        title: input.title.trim() || `Video (${input.videoId})`,
        videoId: input.videoId.trim(),
        channelTitle: input.channelTitle?.trim() || undefined,
        durationSeconds: input.durationSeconds,
        durationFormatted: input.durationFormatted,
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
    [commit, data.videos]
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
                ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
                ...(input.durationFormatted !== undefined
                  ? { durationFormatted: input.durationFormatted }
                  : {}),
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
      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) => {
          if (v.id !== id) return v;
          becameCompleted = !v.completed;
          return { ...v, completed: !v.completed, updatedAt: new Date().toISOString() };
        }),
        activityLog: becameCompleted ? bumpActivity(prev.activityLog, 'completed', 1) : prev.activityLog,
      }));
    },
    [commit]
  );

  const markVideoAccessed = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        videos: prev.videos.map((v) => (v.id === id ? { ...v, lastAccessedAt: now } : v)),
        activityLog: bumpActivity(prev.activityLog, 'opened', 1),
      }));
    },
    [commit]
  );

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

  // Channels CRUD
  const addChannel = useCallback(
    (input: CreateChannelInput) => {
      const existing = data.channels.find(
        (c) => c.channelUrl.toLowerCase() === input.channelUrl.trim().toLowerCase()
      );
      if (existing) {
        return { duplicate: true };
      }
      const now = new Date().toISOString();
      const channel: Channel = {
        id: generateId('ch'),
        name: input.name.trim(),
        channelUrl: input.channelUrl.trim(),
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
    [commit, data.channels]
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
    if (authMode === 'guest') {
      clearGuestWorkspace();
      setGuestTourCompleted(true);
      setData(initial);
      saveGuestWorkspace(initial);
      return;
    }
    if (authMode === 'authenticated' && user) {
      void clearUserWorkspaceFromIdb(user.sub);
      void clearUserSearchCache(user.sub);
      commit(() => initial);
    }
  }, [authMode, user, commit]);

  const value = useMemo<LearningContextValue>(
    () => ({
      data,
      isHydrating,
      syncStatus,
      lastSyncedAt,
      syncError,
      conflictState,
      firstName,
      resolvedApi,
      storageNotice,
      dismissNotice: () => setStorageNotice(null),
      tourOpen,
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
      syncNow,
      handleReconnectDrive,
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
      saveVideoNote,
      addChannel,
      updateChannel,
      deleteChannel,
      updateSettings,
      importAllData,
      resetAllData,
    }),
    [
      data,
      isHydrating,
      syncStatus,
      lastSyncedAt,
      syncError,
      conflictState,
      firstName,
      resolvedApi,
      storageNotice,
      tourOpen,
      openTour,
      closeTour,
      commandPaletteOpen,
      shortcutsOpen,
      sortedCategories,
      recentItems,
      getCategoryById,
      getCategoryCounts,
      syncNow,
      handleReconnectDrive,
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
      saveVideoNote,
      addChannel,
      updateChannel,
      deleteChannel,
      updateSettings,
      importAllData,
      resetAllData,
    ]
  );

  return <LearningContext.Provider value={value}>{children}</LearningContext.Provider>;
}

export function useLearning(): LearningContextValue {
  const ctx = useContext(LearningContext);
  if (!ctx) {
    throw new Error('useLearning must be used within a LearningProvider');
  }
  return ctx;
}
