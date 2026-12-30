import crypto from 'node:crypto';
import { classifyBrowserSite } from './siteClassifier.js';
import { supabaseRest } from './supabase.js';
import type { MobileBackgroundMediaItem, VideoClassification } from './types.js';
import { classifyByHeuristic, classifyYouTubeVideo } from './videoClassifier.js';

export const DAILY_MOBILE_SEARCH_BUDGET = 45;
const NO_MATCH_TTL_MS = 24 * 60 * 60 * 1000;
const MATCH_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface MobileVideoLookupCacheRow {
  lookup_key: string;
  video_id: string | null;
  thumbnail_url: string | null;
  resolved_title: string | null;
  channel_title: string | null;
  duration_seconds: number | null;
  classification: VideoClassification | null;
  youtube_category_id: string | null;
  youtube_category_name: string | null;
  classification_reason: string | null;
  resolved_via: 'cache' | 'video_id' | 'search' | 'no_match' | 'heuristic';
  cached_at: string;
}

export interface MobileVideoResolution {
  videoId: string | null;
  thumbnailUrl: string | null;
  resolvedTitle: string | null;
  channelTitle: string | null;
  durationSeconds: number | null;
  classification: VideoClassification;
  youtubeCategoryId: string | null;
  youtubeCategoryName: string | null;
  classificationReason: string;
  resolvedVia: 'cache' | 'video_id' | 'search' | 'no_match' | 'heuristic';
}

export interface MobileVideoResolverDeps {
  apiKey?: string;
  nowMs?: () => number;
  lookupCache?: (key: string) => Promise<MobileVideoLookupCacheRow | null>;
  saveCache?: (row: MobileVideoLookupCacheRow) => Promise<void>;
  countDailySearches?: (utcDayStartIso: string) => Promise<number>;
  fetchFn?: typeof fetch;
  classifyByVideoId?: typeof classifyYouTubeVideo;
}

const YOUTUBE_PACKAGES = new Set([
  'com.google.android.youtube',
  'app.revanced.android.youtube',
  'app.morphe.android.youtube',
  'com.google.android.apps.youtube.music',
]);

const BROWSER_PACKAGE_LABELS = new Map<string, string>([
  ['com.brave.browser', 'Brave'],
  ['com.brave.browser_beta', 'Brave'],
  ['com.android.chrome', 'Chrome'],
  ['com.chrome.beta', 'Chrome'],
  ['com.chrome.dev', 'Chrome'],
  ['com.chrome.canary', 'Chrome'],
  ['com.microsoft.emmx', 'Edge'],
  ['org.mozilla.firefox', 'Firefox'],
  ['org.mozilla.firefox_beta', 'Firefox'],
  ['com.sec.android.app.sbrowser', 'Samsung Internet'],
  ['com.opera.browser', 'Opera'],
]);

export function sanitizeIncognitoPackages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const item of raw.slice(0, 12)) {
    if (typeof item !== 'string') continue;
    const pkg = item.trim().toLowerCase().slice(0, 120);
    if (pkg && BROWSER_PACKAGE_LABELS.has(pkg)) {
      out.add(pkg);
    }
  }
  return Array.from(out);
}

/**
 * Strict fail-closed per-browser Incognito check:
 * - If foreground/delta pkg is NOT a browser, returns false (native apps unaffected).
 * - If `isPrivateWindow` is true OR `incognitoPackages` includes `pkg`, returns true (scrub!).
 * - Backward compat: if `incognitoOpen` is true and client sent NO `incognitoPackages` list
 *   (legacy v1.2 APK), fail-closed and scrub the browser!
 * - Per-browser isolation: if Chrome is in `incognitoPackages` while foreground is Brave
 *   (`isPrivateWindow === false`), returns false so Brave normal mode keeps working!
 */
export function shouldScrubBrowserForIncognito(
  pkg: string | null | undefined,
  incognitoOpen: boolean,
  incognitoPackages: string[],
  isPrivateWindow: boolean
): boolean {
  const p = (pkg ?? '').trim().toLowerCase();
  if (!p || !BROWSER_PACKAGE_LABELS.has(p)) return false;
  if (isPrivateWindow) return true;
  if (incognitoPackages.includes(p)) return true;
  if (incognitoPackages.length === 0 && incognitoOpen) return true;
  return false;
}

export function computeLivePositionSeconds(params: {
  positionSeconds: number | null | undefined;
  durationSeconds: number | null | undefined;
  playbackRate?: number | null;
  isPlaying?: boolean | null;
  updatedAtMs?: number | null;
  nowMs?: number;
}): number {
  const base =
    typeof params.positionSeconds === 'number' && Number.isFinite(params.positionSeconds)
      ? Math.max(0, params.positionSeconds)
      : 0;
  const dur =
    typeof params.durationSeconds === 'number' && Number.isFinite(params.durationSeconds) && params.durationSeconds > 0
      ? params.durationSeconds
      : null;
  const rate =
    typeof params.playbackRate === 'number' && Number.isFinite(params.playbackRate) && params.playbackRate >= 0.25 && params.playbackRate <= 4
      ? params.playbackRate
      : 1;
  const playing = params.isPlaying !== false;
  const updatedMs =
    typeof params.updatedAtMs === 'number' && Number.isFinite(params.updatedAtMs) && params.updatedAtMs > 0
      ? params.updatedAtMs
      : 0;
  const nowMs = params.nowMs ?? Date.now();
  const elapsedSec =
    playing && updatedMs > 0 ? Math.max(0, Math.min(300, (nowMs - updatedMs) / 1000)) : 0;
  const raw = base + elapsedSec * rate;
  return dur !== null ? Math.min(dur, Math.max(0, raw)) : Math.max(0, raw);
}

const YOUTUBE_CATEGORIES: Record<string, string> = {
  '1': 'Film & Animation',
  '2': 'Autos & Vehicles',
  '10': 'Music',
  '15': 'Pets & Animals',
  '17': 'Sports',
  '19': 'Travel & Events',
  '20': 'Gaming',
  '22': 'People & Blogs',
  '23': 'Comedy',
  '24': 'Entertainment',
  '25': 'News & Politics',
  '26': 'Howto & Style',
  '27': 'Education',
  '28': 'Science & Technology',
  '29': 'Nonprofits & Activism',
};

const LAUNCHER_PKG_RE =
  /(^|\.)(launcher\d*|nexuslauncher|miui\.home|trebuchet|quickstep|oneui|pixel\.launcher|home\.launcher|actionlauncher|smartlauncher|teslacoilsw\.launcher)$/i;

export function isHomeLauncherPackage(pkg?: string | null, appName?: string | null): boolean {
  const p = (pkg ?? '').trim().toLowerCase();
  const n = (appName ?? '').trim().toLowerCase();
  if (n === 'home screen' || n === 'moto app launcher' || n === 'pixel launcher') {
    return true;
  }
  if (!p) return false;
  if (p.includes('launcher3') || p.includes('motorola.launcher') || p.includes('miui.home')) {
    return true;
  }
  if (p === 'com.google.android.apps.nexuslauncher' || p === 'com.sec.android.app.launcher') {
    return true;
  }
  if (p === 'com.oppo.launcher' || p === 'com.vivo.launcher' || p === 'com.realme.launcher') {
    return true;
  }
  return LAUNCHER_PKG_RE.test(p);
}

export function isYouTubePackage(pkg?: string | null): boolean {
  const p = (pkg ?? '').trim().toLowerCase();
  if (!p) return false;
  return YOUTUBE_PACKAGES.has(p) || p.includes('android.youtube');
}

export function isBrowserPackage(pkg?: string | null): boolean {
  const p = (pkg ?? '').trim().toLowerCase();
  return BROWSER_PACKAGE_LABELS.has(p);
}

export function getBrowserDisplayName(pkg?: string | null): string | null {
  const p = (pkg ?? '').trim().toLowerCase();
  return BROWSER_PACKAGE_LABELS.get(p) ?? null;
}

export function parseDurationText(raw?: string | null): number | null {
  const text = (raw ?? '').trim();
  const m = text.match(/^(\d{1,2}:)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hours = m[1] ? Number(m[1].replace(':', '')) : 0;
  const minutes = Number(m[2]);
  const seconds = Number(m[3]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
  if (minutes >= 60 || seconds >= 60) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

export function parseYouTubeTimebar(
  raw?: string | null
): { positionSeconds: number; durationSeconds: number } | null {
  const text = (raw ?? '').trim();
  const parts = text.split('/').map((s) => s.trim());
  if (parts.length !== 2) return null;
  const pos = parseDurationText(parts[0]);
  const dur = parseDurationText(parts[1]);
  if (pos === null || dur === null || dur <= 0) return null;
  return {
    positionSeconds: Math.min(pos, dur),
    durationSeconds: dur,
  };
}

export function parseIsoDurationSeconds(iso?: string | null): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const min = m[2] ? Number(m[2]) : 0;
  const s = m[3] ? Number(m[3]) : 0;
  const total = h * 3600 + min * 60 + s;
  return total > 0 ? total : null;
}

export function extractYouTubeVideoId(rawUrl?: string | null): {
  videoId: string | null;
  isShort: boolean;
} {
  const s = (rawUrl ?? '').trim();
  if (!s) return { videoId: null, isShort: false };
  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id)
        ? { videoId: id, isShort: false }
        : { videoId: null, isShort: false };
    }
    if (host === 'youtube.com' || host === 'music.youtube.com' || host.endsWith('.youtube.com')) {
      const shortsMatch = parsed.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,20})/i);
      if (shortsMatch) {
        return { videoId: shortsMatch[1], isShort: true };
      }
      const v = parsed.searchParams.get('v')?.trim() ?? '';
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return { videoId: v, isShort: false };
      }
      const liveMatch = parsed.pathname.match(/^\/live\/([a-zA-Z0-9_-]{6,20})/i);
      if (liveMatch) {
        return { videoId: liveMatch[1], isShort: false };
      }
    }
  } catch {
    return { videoId: null, isShort: false };
  }
  return { videoId: null, isShort: false };
}

export interface SanitizedMobileBrowserResult {
  excluded: boolean;
  domain: string | null;
  url: string | null;
  videoId: string | null;
  isShort: boolean;
  leetcodeSlug: string | null;
  sourceBucket?: string;
  classification?: 'study' | 'distraction' | 'other';
  safeTitle?: string;
  section?: string | null;
}

export function sanitizeMobileBrowserUrl(
  rawUrl?: string | null,
  rawDomain?: string | null
): SanitizedMobileBrowserResult {
  const urlCandidate = (rawUrl ?? '').trim();
  const domainCandidate = (rawDomain ?? '').trim();
  const combined = urlCandidate || domainCandidate;
  if (!combined || /\s/.test(combined.split('?')[0] ?? '')) {
    return { excluded: false, domain: null, url: null, videoId: null, isShort: false, leetcodeSlug: null };
  }

  const withProto = /^https?:\/\//i.test(combined) ? combined : `https://${combined}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    return { excluded: true, domain: null, url: null, videoId: null, isShort: false, leetcodeSlug: null };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { excluded: true, domain: null, url: null, videoId: null, isShort: false, leetcodeSlug: null };
  }

  // First check YouTube extraction & reuse classifyBrowserSite sensitive exclusions
  const hostBare = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (!hostBare.includes('.') || hostBare.includes('..')) {
    return { excluded: true, domain: null, url: null, videoId: null, isShort: false, leetcodeSlug: null };
  }

  if (hostBare === 'youtube.com' || hostBare === 'youtu.be' || hostBare === 'music.youtube.com') {
    const yt = extractYouTubeVideoId(parsed.toString());
    const canonicalUrl = yt.videoId
      ? yt.isShort
        ? `https://www.youtube.com/shorts/${yt.videoId}`
        : `https://www.youtube.com/watch?v=${yt.videoId}`
      : `https://${hostBare}`;
    return {
      excluded: false,
      domain: hostBare === 'youtu.be' ? 'youtube.com' : hostBare,
      url: canonicalUrl,
      videoId: yt.videoId,
      isShort: yt.isShort,
      leetcodeSlug: null,
      safeTitle: yt.isShort ? 'YouTube Short' : 'YouTube',
      section: yt.isShort ? 'Shorts' : 'Video',
    };
  }

  const cls = classifyBrowserSite({ url: parsed.toString(), title: '' });
  if (cls.excluded) {
    return { excluded: true, domain: null, url: null, videoId: null, isShort: false, leetcodeSlug: null };
  }

  const probMatch = parsed.pathname.match(/^\/problems\/([a-z0-9-]+)/i);
  const leetcodeSlug = cls.sourceBucket === 'leetcode' && probMatch ? probMatch[1].toLowerCase() : null;

  return {
    excluded: false,
    domain: cls.domain,
    url: cls.sanitizedUrl,
    videoId: null,
    isShort: false,
    leetcodeSlug,
    sourceBucket: cls.sourceBucket,
    classification: cls.classification,
    safeTitle: cls.safeTitle,
    section: cls.contextMeta.section ?? null,
  };
}

export function cleanMediaTitle(raw?: string | null): string {
  return (raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s•|\-–—]+|[\s•|\-–—]+$/g, '')
    .trim()
    .slice(0, 180);
}

export function cleanChannelName(raw?: string | null): string | null {
  const cleaned = (raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^@+/, '')
    .replace(/\s*[•·]\s*[\d.,]+\s*(?:lakh|crore|views|subscribers|subs|k|m|b|yr|mo|day|hr).*$/i, '')
    .trim()
    .slice(0, 80);
  return cleaned || null;
}

export function computeMobileVideoLookupKey(cleanTitle: string, cleanChannel?: string | null): string {
  const norm = `${cleanTitle.trim().toLowerCase()}|${(cleanChannel ?? '').trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(norm).digest('hex');
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2)
  );
}

function scoreCandidate(
  queryTitle: string,
  queryChannel: string | null,
  candTitle: string,
  candChannel: string
): number {
  const qTokens = tokenize(queryTitle);
  const cTokens = tokenize(candTitle);
  if (qTokens.size === 0 || cTokens.size === 0) return 0;
  let overlap = 0;
  for (const t of qTokens) {
    if (cTokens.has(t)) overlap += 1;
  }
  const titleScore = overlap / Math.max(1, Math.min(qTokens.size, cTokens.size));
  const titleRecall = overlap / Math.max(1, qTokens.size);
  let score = titleScore * 0.5 + titleRecall * 0.35;

  if (queryChannel) {
    const qc = queryChannel.toLowerCase().replace(/[^a-z0-9]/g, '');
    const cc = candChannel.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (qc && cc && (cc.includes(qc) || qc.includes(cc))) {
      score += 0.25;
    }
  }
  return Math.min(1, score);
}

async function defaultLookupCache(key: string): Promise<MobileVideoLookupCacheRow | null> {
  const rows = await supabaseRest<MobileVideoLookupCacheRow[]>(
    `mobile_video_lookup_cache?lookup_key=eq.${encodeURIComponent(key)}&select=*&limit=1`,
    { timeoutMs: 2_500 }
  );
  return rows[0] ?? null;
}

async function defaultSaveCache(row: MobileVideoLookupCacheRow): Promise<void> {
  await supabaseRest('mobile_video_lookup_cache?on_conflict=lookup_key', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    timeoutMs: 2_500,
    body: row,
  });
}

async function defaultCountDailySearches(utcDayStartIso: string): Promise<number> {
  const rows = await supabaseRest<Array<{ lookup_key: string }>>(
    `mobile_video_lookup_cache?resolved_via=eq.search&cached_at=gte.${encodeURIComponent(utcDayStartIso)}&select=lookup_key&limit=${DAILY_MOBILE_SEARCH_BUDGET + 5}`,
    { timeoutMs: 2_500 }
  );
  return rows.length;
}

export async function resolveMobileYouTubeVideo(
  params: {
    videoId?: string | null;
    title?: string | null;
    channelName?: string | null;
    durationSeconds?: number | null;
    isShort?: boolean;
    url?: string | null;
  },
  deps: MobileVideoResolverDeps = {}
): Promise<MobileVideoResolution> {
  const nowMs = (deps.nowMs ?? Date.now)();
  const title = cleanMediaTitle(params.title);
  const channel = cleanChannelName(params.channelName);
  const expectedDur =
    typeof params.durationSeconds === 'number' && Number.isFinite(params.durationSeconds) && params.durationSeconds > 0
      ? Math.round(params.durationSeconds)
      : null;

  // Path 0: Shorts -> instant zero-quota classification
  if (params.isShort || (params.url && /\/shorts\//i.test(params.url))) {
    const vid = params.videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(params.videoId) ? params.videoId : null;
    return {
      videoId: vid,
      thumbnailUrl: vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : null,
      resolvedTitle: title || 'YouTube Short',
      channelTitle: channel,
      durationSeconds: expectedDur,
      classification: 'shorts',
      youtubeCategoryId: null,
      youtubeCategoryName: 'Shorts',
      classificationReason: 'YouTube Short',
      resolvedVia: 'heuristic',
    };
  }

  // Path 1: Exact videoId available (0 search.list quota!)
  if (params.videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(params.videoId)) {
    const vid = params.videoId;
    const classifier = deps.classifyByVideoId ?? classifyYouTubeVideo;
    const res = await classifier({
      videoId: vid,
      title: title || 'YouTube Video',
      channelName: channel,
      url: params.url ?? `https://www.youtube.com/watch?v=${vid}`,
      isShort: false,
    });
    return {
      videoId: vid,
      thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      resolvedTitle: res.resolvedTitle || title || 'YouTube Video',
      channelTitle: res.channelTitle || channel,
      durationSeconds: expectedDur,
      classification: res.classification,
      youtubeCategoryId: res.youtubeCategoryId,
      youtubeCategoryName: res.youtubeCategoryName,
      classificationReason: res.reason,
      resolvedVia: 'video_id',
    };
  }

  // Empty title fallback
  if (!title) {
    return {
      videoId: null,
      thumbnailUrl: null,
      resolvedTitle: null,
      channelTitle: channel,
      durationSeconds: expectedDur,
      classification: 'entertainment',
      youtubeCategoryId: null,
      youtubeCategoryName: null,
      classificationReason: 'YouTube',
      resolvedVia: 'heuristic',
    };
  }

  // Path 2: Title + Channel lookup in Supabase cache
  const lookupKey = computeMobileVideoLookupKey(title, channel);
  const lookupCache = deps.lookupCache ?? defaultLookupCache;
  const saveCache = deps.saveCache ?? defaultSaveCache;
  const countDailySearches = deps.countDailySearches ?? defaultCountDailySearches;
  const fetchFn = deps.fetchFn ?? fetch;
  const apiKey = (deps.apiKey ?? process.env.YOUTUBE_API_KEY ?? '').trim();

  let cached: MobileVideoLookupCacheRow | null = null;
  try {
    cached = await lookupCache(lookupKey);
  } catch {
    cached = null;
  }

  if (cached) {
    const cachedMs = Date.parse(cached.cached_at);
    const ageMs = Number.isNaN(cachedMs) ? Infinity : nowMs - cachedMs;
    if (cached.resolved_via === 'no_match' && ageMs < NO_MATCH_TTL_MS) {
      const h = classifyByHeuristic(title, channel, [], null);
      return {
        videoId: null,
        thumbnailUrl: null,
        resolvedTitle: title,
        channelTitle: channel,
        durationSeconds: expectedDur,
        classification: h.classification,
        youtubeCategoryId: null,
        youtubeCategoryName: null,
        classificationReason: h.reason,
        resolvedVia: 'no_match',
      };
    }
    if (cached.resolved_via !== 'no_match' && cached.classification && ageMs < MATCH_CACHE_TTL_MS) {
      return {
        videoId: cached.video_id,
        thumbnailUrl:
          cached.thumbnail_url ||
          (cached.video_id ? `https://i.ytimg.com/vi/${cached.video_id}/hqdefault.jpg` : null),
        resolvedTitle: cached.resolved_title || title,
        channelTitle: cached.channel_title || channel,
        durationSeconds: cached.duration_seconds ?? expectedDur,
        classification: cached.classification,
        youtubeCategoryId: cached.youtube_category_id,
        youtubeCategoryName: cached.youtube_category_name,
        classificationReason: cached.classification_reason || cached.youtube_category_name || 'Cached',
        resolvedVia: 'cache',
      };
    }
  }

  // Path 3: Quota-guarded YouTube Data API v3 search.list (<= 45 searches/UTC day)
  if (apiKey && title.length >= 4) {
    const utcMidnightIso = new Date(nowMs).toISOString().slice(0, 10) + 'T00:00:00.000Z';
    let usedToday = DAILY_MOBILE_SEARCH_BUDGET;
    try {
      usedToday = await countDailySearches(utcMidnightIso);
    } catch {
      usedToday = DAILY_MOBILE_SEARCH_BUDGET;
    }

    if (usedToday < DAILY_MOBILE_SEARCH_BUDGET) {
      const query = channel ? `${title} ${channel}` : title;
      const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=3&q=${encodeURIComponent(query)}&key=${encodeURIComponent(apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4_000);
      try {
        const sRes = await fetchFn(searchUrl, { signal: controller.signal });
        if (sRes.ok) {
          const sJson = (await sRes.json()) as {
            items?: Array<{
              id?: { videoId?: string };
              snippet?: { title?: string; channelTitle?: string };
            }>;
          };
          const candidates = (sJson.items ?? [])
            .map((item) => {
              const vid = item.id?.videoId ?? '';
              const cTitle = item.snippet?.title ?? '';
              const cChannel = item.snippet?.channelTitle ?? '';
              return {
                videoId: vid,
                title: cTitle,
                channelTitle: cChannel,
                score: vid ? scoreCandidate(title, channel, cTitle, cChannel) : 0,
              };
            })
            .filter((c) => /^[a-zA-Z0-9_-]{6,20}$/.test(c.videoId))
            .sort((a, b) => b.score - a.score);

          const best = candidates[0];
          if (best && best.score >= 0.45) {
            // Verify category & duration via 1-unit videos.list call
            let catId: string | null = null;
            let resolvedTitle = best.title || title;
            let resolvedChannel = best.channelTitle || channel;
            let resolvedDur: number | null = expectedDur;
            let tags: string[] = [];
            let durationMismatch = false;

            const vUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${encodeURIComponent(best.videoId)}&key=${encodeURIComponent(apiKey)}`;
            const vRes = await fetchFn(vUrl, { signal: controller.signal });
            if (vRes.ok) {
              const vJson = (await vRes.json()) as {
                items?: Array<{
                  snippet?: {
                    categoryId?: string;
                    title?: string;
                    channelTitle?: string;
                    tags?: string[];
                  };
                  contentDetails?: { duration?: string };
                }>;
              };
              const vItem = vJson.items?.[0];
              if (vItem?.snippet) {
                catId = typeof vItem.snippet.categoryId === 'string' ? vItem.snippet.categoryId : null;
                resolvedTitle = vItem.snippet.title || resolvedTitle;
                resolvedChannel = vItem.snippet.channelTitle || resolvedChannel;
                tags = Array.isArray(vItem.snippet.tags)
                  ? vItem.snippet.tags.filter((t): t is string => typeof t === 'string')
                  : [];
              }
              const apiDur = parseIsoDurationSeconds(vItem?.contentDetails?.duration);
              if (apiDur !== null) {
                if (expectedDur !== null && Math.abs(apiDur - expectedDur) > 90) {
                  durationMismatch = true;
                } else {
                  resolvedDur = apiDur;
                }
              }
            }

            if (!durationMismatch) {
              const decision = classifyByHeuristic(resolvedTitle, resolvedChannel, tags, catId);
              const catName = catId ? (YOUTUBE_CATEGORIES[catId] ?? null) : null;
              const thumb = `https://i.ytimg.com/vi/${best.videoId}/hqdefault.jpg`;
              const row: MobileVideoLookupCacheRow = {
                lookup_key: lookupKey,
                video_id: best.videoId,
                thumbnail_url: thumb,
                resolved_title: resolvedTitle,
                channel_title: resolvedChannel,
                duration_seconds: resolvedDur,
                classification: decision.classification,
                youtube_category_id: catId,
                youtube_category_name: catName,
                classification_reason: decision.reason,
                resolved_via: 'search',
                cached_at: new Date(nowMs).toISOString(),
              };
              void saveCache(row).catch(() => {});
              return {
                videoId: best.videoId,
                thumbnailUrl: thumb,
                resolvedTitle,
                channelTitle: resolvedChannel,
                durationSeconds: resolvedDur,
                classification: decision.classification,
                youtubeCategoryId: catId,
                youtubeCategoryName: catName,
                classificationReason: decision.reason,
                resolvedVia: 'search',
              };
            }
          }

          // Cache negative no_match for 24h so unmatchable titles never burn quota repeatedly
          const noMatchRow: MobileVideoLookupCacheRow = {
            lookup_key: lookupKey,
            video_id: null,
            thumbnail_url: null,
            resolved_title: title,
            channel_title: channel,
            duration_seconds: expectedDur,
            classification: null,
            youtube_category_id: null,
            youtube_category_name: null,
            classification_reason: null,
            resolved_via: 'no_match',
            cached_at: new Date(nowMs).toISOString(),
          };
          void saveCache(noMatchRow).catch(() => {});
        }
      } catch {
        // Transient network/timeout: fall through to heuristic without caching negative no_match
      } finally {
        clearTimeout(timer);
      }
    }
  }

  // Path 4: Guaranteed heuristic fallback (0 quota!)
  const decision = classifyByHeuristic(title, channel, [], null);
  return {
    videoId: null,
    thumbnailUrl: null,
    resolvedTitle: title,
    channelTitle: channel,
    durationSeconds: expectedDur,
    classification: decision.classification,
    youtubeCategoryId: null,
    youtubeCategoryName: null,
    classificationReason: decision.reason,
    resolvedVia: 'heuristic',
  };
}

export function sanitizeMobileBackgroundMedia(
  raw: unknown,
  showTitles: boolean,
  incognitoPackages: string[] = [],
  incognitoOpenLegacy = false
): MobileBackgroundMediaItem[] {
  if (!Array.isArray(raw)) return [];
  const out: MobileBackgroundMediaItem[] = [];
  for (const item of raw.slice(0, 2)) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const pkg = typeof m.packageName === 'string' ? m.packageName.trim().toLowerCase().slice(0, 120) : null;
    if (shouldScrubBrowserForIncognito(pkg, incognitoOpenLegacy, incognitoPackages, false)) {
      continue;
    }
    const appName = typeof m.appName === 'string' ? m.appName.trim().slice(0, 60) : 'Media';
    const rawTitle = cleanMediaTitle(typeof m.title === 'string' ? m.title : null);
    if (!rawTitle) continue;
    const rawChannel = cleanChannelName(typeof m.channelName === 'string' ? m.channelName : null);
    const vid =
      typeof m.videoId === 'string' && /^[a-zA-Z0-9_-]{6,20}$/.test(m.videoId.trim())
        ? m.videoId.trim()
        : null;
    const pos =
      typeof m.positionSeconds === 'number' && Number.isFinite(m.positionSeconds) && m.positionSeconds >= 0
        ? Math.min(86_400, Math.round(m.positionSeconds))
        : null;
    const dur =
      typeof m.durationSeconds === 'number' && Number.isFinite(m.durationSeconds) && m.durationSeconds > 0
        ? Math.min(86_400, Math.round(m.durationSeconds))
        : null;
    const rateRaw = Number(m.playbackRate);
    const playbackRate =
      Number.isFinite(rateRaw) && rateRaw >= 0.25 && rateRaw <= 4 ? rateRaw : 1;
    const sampledRaw = Number(m.positionSampledAtMs);
    const positionUpdatedAt =
      Number.isFinite(sampledRaw) && sampledRaw > 0 ? Math.round(sampledRaw) : null;
    out.push({
      packageName: pkg,
      appName,
      title: showTitles ? rawTitle : 'Playing media',
      channelName: showTitles ? rawChannel : null,
      isPlaying: m.isPlaying !== false,
      positionSeconds: pos,
      durationSeconds: dur,
      playbackRate,
      positionUpdatedAt,
      videoId: showTitles ? vid : null,
      thumbnailUrl:
        showTitles && vid ? `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg` : null,
    });
  }
  return out;
}
