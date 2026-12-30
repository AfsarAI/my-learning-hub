import { supabaseRest } from './supabase.js';
import type { VideoClassification, VideoClassificationCacheRow } from './types.js';

export interface ClassificationResult {
  classification: VideoClassification;
  youtubeCategoryId: string | null;
  youtubeCategoryName: string | null;
  reason: string;
  resolvedTitle?: string | null;
  channelTitle?: string | null;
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

const STRICT_NON_STUDY_CATEGORIES = new Set(['1', '2', '10', '15', '17', '19', '20', '23', '24']);

const STUDY_KEYWORDS = [
  'lecture',
  'tutorial',
  'course',
  'full course',
  'playlist',
  'explained',
  'documentation',
  'research',
  'paper',
  'framework',
  'programming',
  'coding',
  'dsa',
  'algorithm',
  'data structure',
  'system design',
  'react',
  'python',
  'java',
  'javascript',
  'typescript',
  'sql',
  'dbms',
  'operating system',
  'computer network',
  'machine learning',
  'deep learning',
  'artificial intelligence',
  'rag',
  'langchain',
  'llm',
  'docker',
  'kubernetes',
  'linux',
  'git',
  'math',
  'mathematics',
  'calculus',
  'linear algebra',
  'probability',
  'statistics',
  'physics',
  'chemistry',
  'biology',
  'history',
  'geography',
  'economics',
  'polity',
  'upsc',
  'gate',
  'jee',
  'neet',
  'ncert',
  'iit',
  'mit',
  'stanford',
  'nptel',
  'interview',
  'leetcode',
  'codeforces',
  'roadmap',
  'crash course',
  'oneshot',
  'one shot',
  'gk',
  'general knowledge',
  'current affairs',
  'documentary',
  'case study',
  'campusx',
  'freecodecamp',
  'cs50',
  'bootcamp',
  'backend',
  'frontend',
  'api',
  'architecture',
  'database',
  'cloud',
  'aws',
  'devops',
];

const ENTERTAINMENT_KEYWORDS = [
  'official video',
  'official audio',
  'official music video',
  'lyrical',
  'lyrics',
  'full song',
  'music video',
  'lofi',
  'lo-fi',
  'remix',
  'dj ',
  'jukebox',
  'vlog',
  'roast',
  'prank',
  'reaction',
  'trailer',
  'teaser',
  'highlights',
  'standup',
  'stand up',
  'comedy',
  'funny',
  'meme',
  'memes',
  'unboxing',
  'gaming',
  'gameplay',
  'bgmi',
  'valorant',
  'minecraft',
  'gta ',
  'pubg',
  'try not to laugh',
  'challenge',
  'song',
  'mashup',
  'cover song',
  'movie',
  'full movie',
  'web series',
  'episode',
  'cricket match',
  'ipl',
  'podcast drama',
];

function matchKeywords(haystack: string, keywords: string[]): number {
  let score = 0;
  for (const kw of keywords) {
    if (kw.length <= 3) {
      const re = new RegExp(`\\b${kw.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (re.test(haystack)) score += 1;
    } else if (haystack.includes(kw)) {
      score += 1;
    }
  }
  return score;
}

export function classifyByHeuristic(
  title: string,
  channelTitle: string | null,
  tags: string[] = [],
  categoryId: string | null = null
): { classification: VideoClassification; reason: string } {
  const categoryName = categoryId ? (YOUTUBE_CATEGORIES[categoryId] ?? null) : null;
  const combined = `${title} ${channelTitle ?? ''} ${tags.slice(0, 12).join(' ')}`.toLowerCase();
  const titleLower = title.toLowerCase();

  // Rule A: Explicit non-study YouTube categories stay strictly 'entertainment'
  if (categoryId && STRICT_NON_STUDY_CATEGORIES.has(categoryId)) {
    return {
      classification: 'entertainment',
      reason: categoryName || 'Entertainment',
    };
  }

  const studyHits = matchKeywords(combined, STUDY_KEYWORDS);
  const entHits = matchKeywords(titleLower, ENTERTAINMENT_KEYWORDS);

  // Rule B: Explicit study categories ('27' Education, '28' Science & Technology)
  if (categoryId === '27' || categoryId === '28') {
    const isClickbaitNonStudy =
      /\b(roast|prank|meme|funny|unboxing|reaction|trailer|teaser|full song|official video|music video|lyrical|lyrics|bgmi|valorant|minecraft)\b/i.test(
        titleLower
      ) && studyHits === 0;
    if (isClickbaitNonStudy) {
      return { classification: 'entertainment', reason: 'Entertainment' };
    }
    return {
      classification: 'study',
      reason: categoryName || 'Education',
    };
  }

  // Rule C: Mixed categories ('22', '25', '26', '29') or fallback heuristic
  if (entHits > 0 && studyHits === 0) {
    return {
      classification: 'entertainment',
      reason: categoryName || 'Entertainment',
    };
  }

  if (studyHits > 0 && studyHits >= entHits) {
    return {
      classification: 'study',
      reason: categoryName ? `${categoryName} • Study` : 'Study Keyword',
    };
  }

  // Ambiguous defaults honestly to 'entertainment' so official Study Hours stay trustworthy
  return {
    classification: 'entertainment',
    reason: categoryName || 'Entertainment',
  };
}

export async function classifyYouTubeVideo(params: {
  videoId: string;
  title: string;
  channelName?: string | null;
  url?: string | null;
  isShort?: boolean;
}): Promise<ClassificationResult> {
  const { videoId, title, channelName = null, url = null, isShort = false } = params;

  // Rule 1: Instant Shorts check (0 API quota, 0 DB lookups)
  if (isShort || (url && /\/shorts\//i.test(url))) {
    return {
      classification: 'shorts',
      youtubeCategoryId: null,
      youtubeCategoryName: 'Shorts',
      reason: 'YouTube Short',
    };
  }

  // Rule 2: Global cache lookup (classifies each unique videoId at most once globally)
  try {
    const cached = await supabaseRest<VideoClassificationCacheRow[]>(
      `video_classification_cache?video_id=eq.${encodeURIComponent(videoId)}&select=*&limit=1`,
      { timeoutMs: 3_000 }
    );
    if (cached[0]) {
      return {
        classification: cached[0].classification,
        youtubeCategoryId: cached[0].youtube_category_id,
        youtubeCategoryName: cached[0].youtube_category_name,
        reason: cached[0].classification_reason || cached[0].youtube_category_name || 'Cached',
        resolvedTitle: cached[0].resolved_title,
        channelTitle: cached[0].channel_title,
      };
    }
  } catch {
    // Non-fatal: continue to YouTube API / heuristic
  }

  // Rule 3: Official YouTube Data API v3 Category lookup (1 quota unit, 4s timeout)
  const ytKey = (process.env.YOUTUBE_API_KEY ?? '').trim();
  let categoryId: string | null = null;
  let resolvedTitle: string | null = null;
  let resolvedChannel: string | null = null;
  let tags: string[] = [];
  let fetchedFromApi = false;

  if (ytKey && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4_000);
    try {
      const apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(ytKey)}`;
      const res = await fetch(apiUrl, { signal: controller.signal });
      if (res.ok) {
        const json = (await res.json()) as {
          items?: Array<{
            snippet?: {
              categoryId?: string;
              title?: string;
              channelTitle?: string;
              tags?: string[];
            };
          }>;
        };
        const snippet = json.items?.[0]?.snippet;
        if (snippet) {
          fetchedFromApi = true;
          categoryId = typeof snippet.categoryId === 'string' ? snippet.categoryId : null;
          resolvedTitle = typeof snippet.title === 'string' ? snippet.title : null;
          resolvedChannel = typeof snippet.channelTitle === 'string' ? snippet.channelTitle : null;
          tags = Array.isArray(snippet.tags)
            ? snippet.tags.filter((t): t is string => typeof t === 'string')
            : [];
        }
      }
    } catch {
      // Graceful fallback to keyword heuristic below
    } finally {
      clearTimeout(timer);
    }
  }

  const effectiveTitle = resolvedTitle || title;
  const effectiveChannel = resolvedChannel || channelName;
  const youtubeCategoryName = categoryId ? (YOUTUBE_CATEGORIES[categoryId] ?? null) : null;
  const decision = classifyByHeuristic(effectiveTitle, effectiveChannel, tags, categoryId);

  // Persist into cache (always cache API-verified results; also cache heuristic fallback to keep writes light)
  if (fetchedFromApi || effectiveTitle.trim().length > 0) {
    void supabaseRest('video_classification_cache?on_conflict=video_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      timeoutMs: 3_000,
      body: {
        video_id: videoId,
        youtube_category_id: categoryId,
        youtube_category_name: youtubeCategoryName,
        classification: decision.classification,
        classification_reason: decision.reason,
        channel_title: effectiveChannel,
        resolved_title: effectiveTitle,
        cached_at: new Date().toISOString(),
      },
    }).catch(() => {
      // Non-fatal cache write error
    });
  }

  return {
    classification: decision.classification,
    youtubeCategoryId: categoryId,
    youtubeCategoryName,
    reason: decision.reason,
    resolvedTitle,
    channelTitle: resolvedChannel,
  };
}
