import { del, get, set } from 'idb-keyval';
import type { RememberedAccount } from '../services/googleAuthService';
import type {
  AppLanguage,
  ChannelDetails,
  ChannelFeedPlaylist,
  ChannelFeedVideo,
  LearningHubData,
  ThemeMode,
} from '../types';
import { validateImportedData } from '../utils/validation';

const UI_PREFS_KEY = 'my_learning_hub_ui_prefs';
const LAST_ACCOUNT_KEY = 'my_learning_hub_last_account';
const ACTIVE_PROFILE_KEY = 'my_learning_hub_active_profile';
const OAUTH_GRANT_KEY = 'my_learning_hub_oauth_grant';
const MONITOR_UI_CACHE_PREFIX = 'mlh_monitor_ui_cache_v1_';
const OAUTH_SAFETY_MARGIN_MS = 2 * 60 * 1000; // 2-minute safety margin before expiry
const GUEST_SESSION_KEY = 'my_learning_hub_guest_workspace';
const GUEST_ACTIVE_KEY = 'my_learning_hub_guest_active';
const GUEST_TOUR_KEY = 'my_learning_hub_guest_tour_done';
const GUEST_SEARCH_CACHE_KEY = 'my_learning_hub_guest_search_cache';
const LEGACY_LOCAL_STORAGE_KEY = 'my_learning_hub_data';

export interface UiPrefs {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  language: AppLanguage;
}

export interface DriveSyncMeta {
  fileId?: string;
  lastSyncedAt?: string;
  hasPendingChanges?: boolean;
}

function workspaceKey(userSub: string): string {
  return `workspace_${userSub}`;
}

function driveMetaKey(userSub: string): string {
  return `drive_meta_${userSub}`;
}

export async function loadUserWorkspaceFromIdb(userSub: string): Promise<LearningHubData | null> {
  try {
    const raw = await get<unknown>(workspaceKey(userSub));
    if (!raw) return null;
    const validated = validateImportedData(raw);
    return validated.valid && validated.data ? validated.data : null;
  } catch {
    return null;
  }
}

export async function saveUserWorkspaceToIdb(
  userSub: string,
  data: LearningHubData
): Promise<void> {
  try {
    await set(workspaceKey(userSub), data);
  } catch {
    // Ignore IDB quota/privacy mode errors gracefully
  }
}

export async function clearUserWorkspaceFromIdb(userSub: string): Promise<void> {
  try {
    await del(workspaceKey(userSub));
    await del(driveMetaKey(userSub));
    await clearAllUserChannelCaches(userSub);
  } catch {
    // Ignore cleanup errors
  }
}

export async function loadDriveMetaFromIdb(userSub: string): Promise<DriveSyncMeta> {
  try {
    const meta = await get<DriveSyncMeta>(driveMetaKey(userSub));
    return meta ?? {};
  } catch {
    return {};
  }
}

export async function saveDriveMetaToIdb(userSub: string, meta: DriveSyncMeta): Promise<void> {
  try {
    await set(driveMetaKey(userSub), meta);
  } catch {
    // Ignore IDB errors
  }
}

// Guest Mode temporary sessionStorage (never persisted permanently in IndexedDB)
export function isGuestSessionActive(): boolean {
  try {
    return window.sessionStorage.getItem(GUEST_ACTIVE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setGuestSessionActive(active: boolean): void {
  try {
    if (active) {
      window.sessionStorage.setItem(GUEST_ACTIVE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(GUEST_ACTIVE_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function isGuestTourCompleted(): boolean {
  try {
    return window.sessionStorage.getItem(GUEST_TOUR_KEY) === '1';
  } catch {
    return false;
  }
}

export function setGuestTourCompleted(done: boolean): void {
  try {
    if (done) {
      window.sessionStorage.setItem(GUEST_TOUR_KEY, '1');
    } else {
      window.sessionStorage.removeItem(GUEST_TOUR_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function loadGuestWorkspace(): LearningHubData | null {
  try {
    const raw = window.sessionStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const validated = validateImportedData(parsed);
    return validated.valid && validated.data ? validated.data : null;
  } catch {
    return null;
  }
}

export function saveGuestWorkspace(data: LearningHubData): void {
  try {
    window.sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(data));
  } catch {
    // Ignore sessionStorage errors
  }
}

export function clearGuestWorkspace(): void {
  try {
    window.sessionStorage.removeItem(GUEST_SESSION_KEY);
    window.sessionStorage.removeItem(GUEST_ACTIVE_KEY);
    window.sessionStorage.removeItem(GUEST_TOUR_KEY);
    window.sessionStorage.removeItem(GUEST_SEARCH_CACHE_KEY);
    guestChannelMemoryCache.clear();
  } catch {
    // Ignore sessionStorage errors
  }
}

// Tier 3: Lightweight localStorage for non-sensitive UI preferences only
export function loadUiPrefs(): UiPrefs {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return { theme: 'dark', sidebarCollapsed: false, language: 'en' };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
        ? parsed.theme
        : 'dark';
    const language: AppLanguage =
      parsed.language === 'en' || parsed.language === 'hi' || parsed.language === 'hinglish'
        ? parsed.language
        : 'en';
    return {
      theme,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      language,
    };
  } catch {
    return { theme: 'dark', sidebarCollapsed: false, language: 'en' };
  }
}

export function saveUiPrefs(prefs: Partial<UiPrefs>): void {
  try {
    const current = loadUiPrefs();
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {
    // Ignore localStorage quota issues for small UI prefs
  }
}

const SIDEBAR_SECTIONS_KEY = 'my_learning_hub_sidebar_sections';

export interface SidebarSectionPrefs {
  categoriesCollapsed: boolean;
  channelsCollapsed: boolean;
}

export function loadSidebarSectionPrefs(): SidebarSectionPrefs {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_SECTIONS_KEY);
    if (!raw) return { categoriesCollapsed: false, channelsCollapsed: false };
    const parsed = JSON.parse(raw) as Partial<SidebarSectionPrefs>;
    return {
      categoriesCollapsed: Boolean(parsed.categoriesCollapsed),
      channelsCollapsed: Boolean(parsed.channelsCollapsed),
    };
  } catch {
    return { categoriesCollapsed: false, channelsCollapsed: false };
  }
}

export function saveSidebarSectionPrefs(prefs: SidebarSectionPrefs): void {
  try {
    window.localStorage.setItem(SIDEBAR_SECTIONS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore localStorage quota issues
  }
}

// Legacy v1/v2 migration reader
export function readLegacyLocalStorageData(): LearningHubData | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const validated = validateImportedData(parsed);
    return validated.valid && validated.data ? validated.data : null;
  } catch {
    return null;
  }
}

export function clearLegacyLocalStorageData(): void {
  try {
    window.localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
  } catch {
    // Ignore errors
  }
}

// Strictly non-sensitive Google profile hint metadata (ZERO OAuth tokens persisted)
function sanitizeRememberedAccount(raw: unknown): RememberedAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.sub !== 'string' || !obj.sub || typeof obj.email !== 'string' || !obj.email) {
    return null;
  }
  return {
    sub: obj.sub,
    email: obj.email,
    name: typeof obj.name === 'string' && obj.name ? obj.name : obj.email,
    givenName: typeof obj.givenName === 'string' ? obj.givenName : undefined,
    picture: typeof obj.picture === 'string' ? obj.picture : undefined,
  };
}

export function loadLastAccount(): RememberedAccount | null {
  try {
    const raw = window.localStorage.getItem(LAST_ACCOUNT_KEY);
    if (!raw) return null;
    return sanitizeRememberedAccount(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveLastAccount(account: RememberedAccount): void {
  try {
    const safe = sanitizeRememberedAccount(account);
    if (safe) {
      window.localStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify(safe));
    }
  } catch {
    // Ignore localStorage quota errors
  }
}

export function clearLastAccount(): void {
  try {
    window.localStorage.removeItem(LAST_ACCOUNT_KEY);
  } catch {
    // Ignore errors
  }
}

export function loadActiveUserProfile(): RememberedAccount | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
    if (!raw) return null;
    return sanitizeRememberedAccount(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveActiveUserProfile(account: RememberedAccount): void {
  try {
    const safe = sanitizeRememberedAccount(account);
    if (safe) {
      window.localStorage.setItem(ACTIVE_PROFILE_KEY, JSON.stringify(safe));
    }
  } catch {
    // Ignore localStorage quota errors
  }
}

export function clearActiveUserProfile(): void {
  try {
    window.localStorage.removeItem(ACTIVE_PROFILE_KEY);
    window.localStorage.removeItem(OAUTH_GRANT_KEY);
  } catch {
    // Ignore errors
  }
}

export interface PersistedOAuthGrant {
  sub: string;
  accessToken: string;
  expiresAt: number;
}

export function loadPersistedTokenGrant(userSub: string): PersistedOAuthGrant | null {
  if (!userSub) return null;
  try {
    const raw = window.localStorage.getItem(OAUTH_GRANT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedOAuthGrant>;
    if (
      parsed.sub !== userSub ||
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken ||
      typeof parsed.expiresAt !== 'number' ||
      Date.now() >= parsed.expiresAt - OAUTH_SAFETY_MARGIN_MS
    ) {
      window.localStorage.removeItem(OAUTH_GRANT_KEY);
      return null;
    }
    return {
      sub: parsed.sub,
      accessToken: parsed.accessToken,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function savePersistedTokenGrant(grant: PersistedOAuthGrant): void {
  if (!grant.sub || !grant.accessToken || Date.now() >= grant.expiresAt - OAUTH_SAFETY_MARGIN_MS) {
    return;
  }
  try {
    window.localStorage.setItem(OAUTH_GRANT_KEY, JSON.stringify(grant));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function clearPersistedTokenGrant(): void {
  try {
    window.localStorage.removeItem(OAUTH_GRANT_KEY);
  } catch {
    // Ignore errors
  }
}

// Non-sensitive per-user Study Monitor eligibility cache for 0ms Sidebar rendering
export interface CachedMonitorEligibility {
  userSub: string;
  email: string;
  isAllowed: boolean;
  hasSharedWithMe: boolean;
  handle: string | null;
  monitoringEnabled: boolean;
  cachedAt: number;
}

const MONITOR_UI_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function loadCachedMonitorEligibility(userSub: string): CachedMonitorEligibility | null {
  if (!userSub) return null;
  try {
    const raw = window.localStorage.getItem(`${MONITOR_UI_CACHE_PREFIX}${userSub}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedMonitorEligibility>;
    if (
      parsed.userSub !== userSub ||
      typeof parsed.email !== 'string' ||
      typeof parsed.isAllowed !== 'boolean' ||
      typeof parsed.hasSharedWithMe !== 'boolean' ||
      typeof parsed.cachedAt !== 'number' ||
      Date.now() - parsed.cachedAt > MONITOR_UI_CACHE_MAX_AGE_MS
    ) {
      window.localStorage.removeItem(`${MONITOR_UI_CACHE_PREFIX}${userSub}`);
      return null;
    }
    return {
      userSub: parsed.userSub,
      email: parsed.email,
      isAllowed: parsed.isAllowed,
      hasSharedWithMe: parsed.hasSharedWithMe,
      handle: typeof parsed.handle === 'string' ? parsed.handle : null,
      monitoringEnabled: Boolean(parsed.monitoringEnabled),
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

export function saveCachedMonitorEligibility(entry: CachedMonitorEligibility): void {
  if (!entry.userSub) return;
  try {
    window.localStorage.setItem(
      `${MONITOR_UI_CACHE_PREFIX}${entry.userSub}`,
      JSON.stringify(entry)
    );
  } catch {
    // Ignore localStorage quota errors
  }
}

export function clearCachedMonitorEligibility(userSub?: string | null): void {
  try {
    if (userSub) {
      window.localStorage.removeItem(`${MONITOR_UI_CACHE_PREFIX}${userSub}`);
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(MONITOR_UI_CACHE_PREFIX)) keysToRemove.push(k);
    }
    for (const k of keysToRemove) window.localStorage.removeItem(k);
  } catch {
    // Ignore errors
  }
}

// =========================================================================
// Per-User IndexedDB Cache for Channel Explorer Feeds (ZERO Drive bloat)
// =========================================================================

export const CHANNEL_LATEST_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours (6-12h window)
export const CHANNEL_PLAYLISTS_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
export const CHANNEL_POPULAR_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const CHANNEL_PROFILE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface CachedChannelVideosEntry {
  channelId: string;
  videos: ChannelFeedVideo[];
  nextPageToken?: string;
  cachedAt: string;
}

export interface CachedChannelPlaylistsEntry {
  channelId: string;
  playlists: ChannelFeedPlaylist[];
  nextPageToken?: string;
  cachedAt: string;
}

export interface CachedChannelProfileEntry {
  channelId: string;
  details: ChannelDetails;
  cachedAt: string;
}

const guestChannelMemoryCache = new Map<string, unknown>();

function channelCacheIndexKey(userSub: string): string {
  return `channel_cache_keys_${userSub}`;
}

export function channelFeedKey(userSub: string, channelId: string): string {
  return `channel_feed_${userSub}_${channelId}`;
}

export function channelPlaylistsKey(userSub: string, channelId: string): string {
  return `channel_playlists_${userSub}_${channelId}`;
}

export function channelPopularKey(userSub: string, channelId: string): string {
  return `channel_popular_${userSub}_${channelId}`;
}

export function channelProfileKey(userSub: string, channelId: string): string {
  return `channel_profile_${userSub}_${channelId}`;
}

async function trackUserChannelCacheKey(userSub: string, key: string): Promise<void> {
  try {
    const existing = await get<string[]>(channelCacheIndexKey(userSub));
    if (Array.isArray(existing)) {
      if (!existing.includes(key)) {
        await set(channelCacheIndexKey(userSub), [...existing, key]);
      }
    } else {
      await set(channelCacheIndexKey(userSub), [key]);
    }
  } catch {
    // Ignore IDB errors
  }
}

async function readChannelCacheEntry<T extends { cachedAt: string }>(
  userSub: string,
  key: string,
  ttlMs: number
): Promise<T | null> {
  try {
    const raw =
      userSub === 'guest'
        ? (guestChannelMemoryCache.get(key) as T | undefined)
        : await get<T>(key);
    if (!raw || typeof raw !== 'object' || typeof raw.cachedAt !== 'string') {
      return null;
    }
    const age = Date.now() - new Date(raw.cachedAt).getTime();
    if (Number.isNaN(age) || age > ttlMs) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

async function writeChannelCacheEntry<T extends { cachedAt: string }>(
  userSub: string,
  key: string,
  value: T
): Promise<void> {
  if (userSub === 'guest') {
    guestChannelMemoryCache.set(key, value);
    return;
  }
  try {
    await set(key, value);
    await trackUserChannelCacheKey(userSub, key);
  } catch {
    // Ignore IDB quota errors
  }
}

export async function getCachedChannelFeed(
  userSub: string,
  channelId: string
): Promise<CachedChannelVideosEntry | null> {
  return readChannelCacheEntry<CachedChannelVideosEntry>(
    userSub,
    channelFeedKey(userSub, channelId),
    CHANNEL_LATEST_TTL_MS
  );
}

export async function setCachedChannelFeed(
  userSub: string,
  channelId: string,
  videos: ChannelFeedVideo[],
  nextPageToken?: string
): Promise<CachedChannelVideosEntry> {
  const entry: CachedChannelVideosEntry = {
    channelId,
    videos,
    nextPageToken,
    cachedAt: new Date().toISOString(),
  };
  await writeChannelCacheEntry(userSub, channelFeedKey(userSub, channelId), entry);
  return entry;
}

export async function getCachedChannelPlaylists(
  userSub: string,
  channelId: string
): Promise<CachedChannelPlaylistsEntry | null> {
  return readChannelCacheEntry<CachedChannelPlaylistsEntry>(
    userSub,
    channelPlaylistsKey(userSub, channelId),
    CHANNEL_PLAYLISTS_TTL_MS
  );
}

export async function setCachedChannelPlaylists(
  userSub: string,
  channelId: string,
  playlists: ChannelFeedPlaylist[],
  nextPageToken?: string
): Promise<CachedChannelPlaylistsEntry> {
  const entry: CachedChannelPlaylistsEntry = {
    channelId,
    playlists,
    nextPageToken,
    cachedAt: new Date().toISOString(),
  };
  await writeChannelCacheEntry(userSub, channelPlaylistsKey(userSub, channelId), entry);
  return entry;
}

export async function getCachedChannelPopular(
  userSub: string,
  channelId: string
): Promise<CachedChannelVideosEntry | null> {
  return readChannelCacheEntry<CachedChannelVideosEntry>(
    userSub,
    channelPopularKey(userSub, channelId),
    CHANNEL_POPULAR_TTL_MS
  );
}

export async function setCachedChannelPopular(
  userSub: string,
  channelId: string,
  videos: ChannelFeedVideo[]
): Promise<CachedChannelVideosEntry> {
  const entry: CachedChannelVideosEntry = {
    channelId,
    videos,
    cachedAt: new Date().toISOString(),
  };
  await writeChannelCacheEntry(userSub, channelPopularKey(userSub, channelId), entry);
  return entry;
}

export async function getCachedChannelProfile(
  userSub: string,
  channelId: string
): Promise<CachedChannelProfileEntry | null> {
  return readChannelCacheEntry<CachedChannelProfileEntry>(
    userSub,
    channelProfileKey(userSub, channelId),
    CHANNEL_PROFILE_TTL_MS
  );
}

export async function setCachedChannelProfile(
  userSub: string,
  channelId: string,
  details: ChannelDetails
): Promise<CachedChannelProfileEntry> {
  const entry: CachedChannelProfileEntry = {
    channelId,
    details,
    cachedAt: new Date().toISOString(),
  };
  await writeChannelCacheEntry(userSub, channelProfileKey(userSub, channelId), entry);
  return entry;
}

export async function clearAllUserChannelCaches(userSub: string): Promise<void> {
  if (userSub === 'guest') {
    guestChannelMemoryCache.clear();
    return;
  }
  try {
    const keys = await get<string[]>(channelCacheIndexKey(userSub));
    if (Array.isArray(keys)) {
      await Promise.all(keys.map((k) => del(k)));
    }
    await del(channelCacheIndexKey(userSub));
  } catch {
    // Ignore cleanup errors
  }
}
