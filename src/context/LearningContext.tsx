import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import {
  clearStoredData,
  createInitialData,
  loadData,
  saveData,
} from '../services/storageService';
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
  LearningHubData,
  Playlist,
  PlaylistItem,
  RecentItem,
  Settings,
  Video,
} from '../types';
import { generateId, getLocalDateKey } from '../utils/format';
import { getVideoThumbnailUrl } from '../utils/youtubeUrlParser';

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
  resolvedApi: ResolvedApiKey;
  storageNotice: string | null;
  dismissNotice: () => void;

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
  const [initialLoad] = useState(() => loadData());
  const [data, setData] = useState<LearningHubData>(initialLoad.data);
  const [storageNotice, setStorageNotice] = useState<string | null>(initialLoad.warning ?? null);

  const commit = useCallback((updater: (prev: LearningHubData) => LearningHubData) => {
    setData((prev) => {
      const next = updater(prev);
      const result = saveData(next);
      if (!result.ok && result.error) {
        setStorageNotice(result.error);
      }
      return next;
    });
  }, []);

  const resolvedApi = useMemo(
    () => resolveYouTubeApiKey(data.settings.youtubeApiKey),
    [data.settings.youtubeApiKey]
  );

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
        toast.error('YouTube Data API v3 key required. Add it in Settings or .env.local.');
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
        },
      }));
    },
    [commit]
  );

  const importAllData = useCallback((nextData: LearningHubData) => {
    setData(nextData);
    const result = saveData(nextData);
    if (!result.ok && result.error) {
      setStorageNotice(result.error);
    }
  }, []);

  const resetAllData = useCallback(() => {
    clearStoredData();
    const initial = createInitialData();
    setData(initial);
    saveData(initial);
  }, []);

  const value = useMemo<LearningContextValue>(
    () => ({
      data,
      resolvedApi,
      storageNotice,
      dismissNotice: () => setStorageNotice(null),
      sortedCategories,
      recentItems,
      getCategoryById,
      getCategoryCounts,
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
      addChannel,
      updateChannel,
      deleteChannel,
      updateSettings,
      importAllData,
      resetAllData,
    }),
    [
      data,
      resolvedApi,
      storageNotice,
      sortedCategories,
      recentItems,
      getCategoryById,
      getCategoryCounts,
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
