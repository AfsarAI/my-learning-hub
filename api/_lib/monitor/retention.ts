import { supabaseRest } from './supabase.js';
import type {
  BrowserActivityLogRow,
  DailyActivityLogRow,
  SourceBreakdownSeconds,
  YouTubeActivityLogRow,
} from './types.js';
import { shiftDateKey } from './validation.js';

const RETENTION_DAYS = 30;
const CLASS_CACHE_RETENTION_DAYS = 120;

const STUDY_KEYS: Array<keyof SourceBreakdownSeconds> = [
  'hub',
  'iitm',
  'leetcode',
  'github',
  'chatgpt',
  'gemini',
  'other_ai',
  'coding_other',
  'docs_research',
  'desktop_ide',
  'desktop_dev',
  'desktop_docs',
  'mobile_study',
  'yt_study',
];

function addBucket(
  target: SourceBreakdownSeconds,
  key: keyof SourceBreakdownSeconds,
  seconds: number
): void {
  if (seconds <= 0) return;
  target[key] = (target[key] ?? 0) + seconds;
}

export interface RetentionRunSummary {
  cutoffDate: string;
  rolledUpDays: number;
  prunedBrowserRows: number;
  prunedYouTubeRows: number;
  prunedCacheRows: boolean;
}

/**
 * 30-day rolling retention for high-volume detailed tables:
 * 1) Aggregates rows older than 30 days into permanent daily_activity_logs.source_breakdown (GREATEST merge).
 * 2) Only after rollup succeeds, deletes those >30-day detailed rows.
 * 3) Prunes video_classification_cache entries older than 120 days.
 */
export async function runRollingRetention(): Promise<RetentionRunSummary> {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const cutoffDate = shiftDateKey(todayUtc, -RETENTION_DAYS);

  const [oldBrowserRows, oldYtRows] = await Promise.all([
    supabaseRest<
      Array<Pick<BrowserActivityLogRow, 'profile_id' | 'study_date' | 'source_bucket' | 'seconds_watched' | 'minutes_watched'>>
    >(
      `browser_activity_logs?study_date=lt.${cutoffDate}&select=profile_id,study_date,source_bucket,seconds_watched,minutes_watched&limit=5000`
    ),
    supabaseRest<
      Array<Pick<YouTubeActivityLogRow, 'profile_id' | 'study_date' | 'classification' | 'is_short' | 'seconds_watched' | 'minutes_watched'>>
    >(
      `youtube_activity_logs?study_date=lt.${cutoffDate}&select=profile_id,study_date,classification,is_short,seconds_watched,minutes_watched&limit=5000`
    ),
  ]);

  const rollups = new Map<string, { profileId: string; studyDate: string; breakdown: SourceBreakdownSeconds }>();

  for (const row of oldBrowserRows) {
    const secs = Math.max(row.seconds_watched ?? 0, (row.minutes_watched ?? 0) * 60);
    if (secs <= 0) continue;
    const key = `${row.profile_id}::${row.study_date}`;
    const entry = rollups.get(key) ?? {
      profileId: row.profile_id,
      studyDate: row.study_date,
      breakdown: {},
    };
    addBucket(entry.breakdown, row.source_bucket as keyof SourceBreakdownSeconds, secs);
    rollups.set(key, entry);
  }

  for (const row of oldYtRows) {
    const secs = Math.max(row.seconds_watched ?? 0, (row.minutes_watched ?? 0) * 60);
    if (secs <= 0) continue;
    const key = `${row.profile_id}::${row.study_date}`;
    const entry = rollups.get(key) ?? {
      profileId: row.profile_id,
      studyDate: row.study_date,
      breakdown: {},
    };
    const bucket: keyof SourceBreakdownSeconds =
      row.classification === 'study'
        ? 'yt_study'
        : row.classification === 'shorts' || row.is_short
          ? 'yt_shorts'
          : 'yt_entertainment';
    addBucket(entry.breakdown, bucket, secs);
    rollups.set(key, entry);
  }

  let rolledUpDays = 0;

  if (rollups.size > 0) {
    const dates = Array.from(rollups.values()).map((r) => r.studyDate).sort();
    const existingDaily = await supabaseRest<
      Array<Pick<DailyActivityLogRow, 'profile_id' | 'study_date' | 'minutes_watched' | 'lessons_completed' | 'source_breakdown'>>
    >(
      `daily_activity_logs?study_date=gte.${dates[0]}&study_date=lte.${dates[dates.length - 1]}&select=profile_id,study_date,minutes_watched,lessons_completed,source_breakdown`
    );

    const existingMap = new Map<string, (typeof existingDaily)[number]>();
    for (const row of existingDaily) {
      existingMap.set(`${row.profile_id}::${row.study_date}`, row);
    }

    const nowIso = new Date().toISOString();
    const upserts: Array<Record<string, unknown>> = [];

    for (const [key, item] of rollups.entries()) {
      const prev = existingMap.get(key);
      const merged: SourceBreakdownSeconds = { ...(prev?.source_breakdown ?? {}) };
      for (const [bKey, bVal] of Object.entries(item.breakdown) as Array<
        [keyof SourceBreakdownSeconds, number]
      >) {
        merged[bKey] = Math.max(merged[bKey] ?? 0, bVal);
      }

      const studySeconds = STUDY_KEYS.reduce((sum, k) => sum + (merged[k] ?? 0), 0);
      const nextMinutes = Math.max(
        prev?.minutes_watched ?? 0,
        studySeconds >= 30 ? Math.max(1, Math.round(studySeconds / 60)) : 0
      );

      upserts.push({
        profile_id: item.profileId,
        study_date: item.studyDate,
        minutes_watched: nextMinutes,
        lessons_completed: prev?.lessons_completed ?? 0,
        source: prev ? 'rollup' : 'rollup',
        source_breakdown: merged,
        updated_at: nowIso,
      });
    }

    for (let i = 0; i < upserts.length; i += 100) {
      await supabaseRest('daily_activity_logs?on_conflict=profile_id,study_date', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: upserts.slice(i, i + 100),
      });
    }
    rolledUpDays = upserts.length;
  }

  // Delete rolled-up >30d detailed rows ONLY after rollup succeeded!
  if (oldBrowserRows.length > 0) {
    await supabaseRest(`browser_activity_logs?study_date=lt.${cutoffDate}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
    });
  }
  if (oldYtRows.length > 0) {
    await supabaseRest(`youtube_activity_logs?study_date=lt.${cutoffDate}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
    });
  }

  // Optional 120-day cleanup of video classification cache
  let prunedCacheRows = false;
  try {
    const cacheCutoffIso = new Date(
      Date.now() - CLASS_CACHE_RETENTION_DAYS * 86_400_000
    ).toISOString();
    await supabaseRest(`video_classification_cache?cached_at=lt.${encodeURIComponent(cacheCutoffIso)}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
    });
    prunedCacheRows = true;
  } catch {
    // Non-fatal cache prune failure
  }

  return {
    cutoffDate,
    rolledUpDays,
    prunedBrowserRows: oldBrowserRows.length,
    prunedYouTubeRows: oldYtRows.length,
    prunedCacheRows,
  };
}
