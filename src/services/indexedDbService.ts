import { del, get, set } from 'idb-keyval';
import type { RememberedAccount } from '../services/googleAuthService';
import type { LearningHubData, ThemeMode } from '../types';
import { validateImportedData } from '../utils/validation';

const UI_PREFS_KEY = 'my_learning_hub_ui_prefs';
const LAST_ACCOUNT_KEY = 'my_learning_hub_last_account';
const ACTIVE_PROFILE_KEY = 'my_learning_hub_active_profile';
const GUEST_SESSION_KEY = 'my_learning_hub_guest_workspace';
const GUEST_ACTIVE_KEY = 'my_learning_hub_guest_active';
const GUEST_TOUR_KEY = 'my_learning_hub_guest_tour_done';
const LEGACY_LOCAL_STORAGE_KEY = 'my_learning_hub_data';

export interface UiPrefs {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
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
  } catch {
    // Ignore sessionStorage errors
  }
}

// Tier 3: Lightweight localStorage for non-sensitive UI preferences only
export function loadUiPrefs(): UiPrefs {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return { theme: 'dark', sidebarCollapsed: false };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
        ? parsed.theme
        : 'dark';
    return {
      theme,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
    };
  } catch {
    return { theme: 'dark', sidebarCollapsed: false };
  }
}

export function saveUiPrefs(prefs: UiPrefs): void {
  try {
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore localStorage quota issues for small UI prefs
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
  } catch {
    // Ignore errors
  }
}
