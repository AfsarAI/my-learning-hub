import type { Category, LearningHubData, Settings } from '../types';

export const SCHEMA_VERSION = 7;

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  language: 'en',
  sidebarCollapsed: false,
  defaultLandingPage: '/',
  displayName: undefined,
  youtubeApiKey: '',
  syncApiKeyToDrive: true,
  syncMode: 'auto',
  syncIntervalMinutes: 5,
  playerPreferences: {
    autoplay: false,
    showRelatedFromCategory: true,
    ambientMode: false,
  },
  onboarding: {
    completedTour: false,
  },
  studyReminder: {
    enabled: false,
    time: '20:00',
  },
};

export function createDefaultCategories(): Category[] {
  return [];
}

export function createDefaultLearningData(overrides?: Partial<Settings>): LearningHubData {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    categories: createDefaultCategories(),
    playlists: [],
    videos: [],
    channels: [],
    activityLog: {},
    videoNotes: {},
    playbackPositions: {},
    settings: {
      ...DEFAULT_SETTINGS,
      ...overrides,
      playerPreferences: {
        ...DEFAULT_SETTINGS.playerPreferences,
        ...(overrides?.playerPreferences ?? {}),
      },
      onboarding: {
        ...DEFAULT_SETTINGS.onboarding,
        ...(overrides?.onboarding ?? {}),
      },
      studyReminder: {
        enabled: overrides?.studyReminder?.enabled ?? DEFAULT_SETTINGS.studyReminder?.enabled ?? false,
        time: overrides?.studyReminder?.time ?? DEFAULT_SETTINGS.studyReminder?.time ?? '20:00',
      },
    },
  };
}
