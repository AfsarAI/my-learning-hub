import type {
  BackfillActivityDay,
  BackfillHistoryPayload,
  BackfillLectureItem,
} from '../services/monitorService';
import type { LearningHubData } from '../types';
import { getLocalDateKey } from './format';
import { calculateStreakStats } from './streaks';
import { getVideoThumbnailUrl } from './youtubeUrlParser';

function fingerprintStorageKey(profileId: string): string {
  return `mlh_monitor_backfill_fp_v2_${profileId}`;
}

export function computeBackfillFingerprint(payload: BackfillHistoryPayload): string {
  const totalDays = payload.activityLog.length;
  const totalMinutes = payload.activityLog.reduce((sum, d) => sum + d.minutesWatched, 0);
  const totalCompleted = payload.activityLog.reduce((sum, d) => sum + d.lessonsCompleted, 0);
  const recentCount = payload.recentLectures.length;
  const latestDayDate = payload.activityLog[0]?.date ?? '';
  const latestLectureDate = payload.recentLectures[0]?.studyDate ?? '';
  const latestDate =
    latestDayDate >= latestLectureDate ? latestDayDate : latestLectureDate;
  return `${totalDays}:${totalMinutes}:${totalCompleted}:${recentCount}:${latestDate}`;
}

export function loadSavedBackfillFingerprint(profileId: string): string | null {
  if (!profileId) return null;
  try {
    return window.localStorage.getItem(fingerprintStorageKey(profileId));
  } catch {
    return null;
  }
}

export function saveBackfillFingerprint(profileId: string, fingerprint: string): void {
  if (!profileId || !fingerprint) return;
  try {
    window.localStorage.setItem(fingerprintStorageKey(profileId), fingerprint);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function toSafeStudyDate(iso?: string): string {
  if (iso) {
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) {
      return getLocalDateKey(parsed);
    }
  }
  return getLocalDateKey();
}

export function buildBackfillPayload(data: LearningHubData): BackfillHistoryPayload {
  const categoryNameById = new Map<string, string>();
  for (const cat of data.categories) {
    categoryNameById.set(cat.id, cat.name);
  }

  // 1) Daily activity history (most recent 730 non-zero days)
  const activityLog: BackfillActivityDay[] = Object.entries(data.activityLog)
    .map(([date, entry]) => ({
      date,
      minutesWatched: Math.max(0, Math.round(entry.studyMinutes ?? 0)),
      lessonsCompleted: Math.max(0, Math.round(entry.completed ?? 0)),
    }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && (d.minutesWatched > 0 || d.lessonsCompleted > 0))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 730);

  // 2) Past watched & completed lectures from saved videos & playlists
  const lectures: BackfillLectureItem[] = [];
  let completedFallbackCount = 0;

  for (const video of data.videos) {
    if (video.completed) completedFallbackCount += 1;
    if (!video.lastAccessedAt && !video.completed) continue;
    const watchedAt = video.lastAccessedAt || video.updatedAt || video.createdAt;
    lectures.push({
      videoId: video.videoId,
      title: video.title,
      channelName: video.channelTitle ?? null,
      subjectName: categoryNameById.get(video.categoryId) ?? 'General',
      playlistTitle: null,
      thumbnailUrl: getVideoThumbnailUrl(video.videoId),
      studyDate: toSafeStudyDate(watchedAt),
      minutesWatched: 0,
      durationSeconds: video.durationSeconds ?? null,
      completed: Boolean(video.completed),
      watchedAt,
    });
  }

  for (const pl of data.playlists) {
    const subjectName = categoryNameById.get(pl.categoryId) ?? 'General';
    const plWatchedAt = pl.lastAccessedAt || pl.updatedAt || pl.createdAt;
    const items = pl.items ?? [];
    for (const item of items) {
      if (item.completed) completedFallbackCount += 1;
      const isLastWatched = Boolean(pl.lastWatchedVideoId && pl.lastWatchedVideoId === item.videoId);
      if (!item.completed && !isLastWatched) continue;
      lectures.push({
        videoId: item.videoId,
        title: item.title,
        channelName: item.channelTitle || pl.channelTitle || null,
        subjectName,
        playlistTitle: pl.title,
        thumbnailUrl: item.thumbnailUrl || getVideoThumbnailUrl(item.videoId),
        studyDate: toSafeStudyDate(plWatchedAt),
        minutesWatched: 0,
        durationSeconds: item.durationSeconds ?? null,
        completed: Boolean(item.completed),
        watchedAt: plWatchedAt,
      });
    }
  }

  lectures.sort((a, b) => b.watchedAt.localeCompare(a.watchedAt));

  // Deduplicate client-side by studyDate + videoId so payload stays compact
  const deduped = new Map<string, BackfillLectureItem>();
  for (const lec of lectures) {
    const key = `${lec.studyDate}::${lec.videoId}`;
    const prev = deduped.get(key);
    if (!prev) {
      deduped.set(key, lec);
    } else {
      deduped.set(key, {
        ...prev,
        completed: prev.completed || lec.completed,
        durationSeconds: prev.durationSeconds ?? lec.durationSeconds,
        watchedAt: prev.watchedAt > lec.watchedAt ? prev.watchedAt : lec.watchedAt,
      });
    }
    if (deduped.size >= 300) break;
  }

  const streaks = calculateStreakStats(data.activityLog, completedFallbackCount);

  return {
    activityLog,
    recentLectures: Array.from(deduped.values()),
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    tzOffset: new Date().getTimezoneOffset(),
  };
}
