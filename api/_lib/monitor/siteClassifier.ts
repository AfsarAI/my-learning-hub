import type {
  BrowserActivityContextMeta,
  BrowserClassification,
  BrowserSourceBucket,
} from './types.js';

export interface SiteClassificationResult {
  excluded: boolean;
  excludeReason?: string;
  domain: string;
  sourceBucket: BrowserSourceBucket;
  classification: BrowserClassification;
  pageKey: string;
  sanitizedUrl: string | null;
  safeTitle: string;
  contextMeta: BrowserActivityContextMeta;
}

const EXCLUDED_DOMAINS = new Set([
  'my-learning-hub-steel.vercel.app',
  'accounts.google.com',
  'myaccount.google.com',
  'mail.google.com',
  'passwords.google.com',
  'pay.google.com',
  'payments.google.com',
  'login.microsoftonline.com',
  'auth0.com',
]);

const EXCLUDED_DOMAIN_PATTERNS = [
  /(^|\.)onlinesbi\.sbi$/i,
  /(^|\.)hdfcbank\.com$/i,
  /(^|\.)icicibank\.com$/i,
  /(^|\.)axisbank\.com$/i,
  /(^|\.)kotak\.com$/i,
  /(^|\.)sbi\.co\.in$/i,
  /(^|\.)pnbindia\.in$/i,
  /(^|\.)paytm\.com$/i,
  /(^|\.)phonepe\.com$/i,
  /(^|\.)razorpay\.com$/i,
  /(^|\.)stripe\.com$/i,
  /(^|\.)1password\.com$/i,
  /(^|\.)bitwarden\.com$/i,
  /(^|\.)lastpass\.com$/i,
  /(^|\.)dashlane\.com$/i,
];

const SAFE_QUERY_PARAMS = new Set(['v', 'slug', 'list', 'course', 'week', 'id']);

const CODING_OTHER_DOMAINS = new Set([
  'codeforces.com',
  'atcoder.jp',
  'hackerrank.com',
  'codechef.com',
  'neetcode.io',
  'geeksforgeeks.org',
  'takeuforward.org',
  'codolio.com',
  'interviewbit.com',
]);

const OTHER_AI_DOMAINS = new Set([
  'claude.ai',
  'perplexity.ai',
  'poe.com',
  'notebooklm.google.com',
  'grok.com',
  'x.ai',
  'huggingface.co',
  'colab.research.google.com',
  'kaggle.com',
  'vercel.com',
  'supabase.com',
]);

const DOCS_RESEARCH_DOMAINS = new Set([
  'stackoverflow.com',
  'developer.mozilla.org',
  'react.dev',
  'nextjs.org',
  'docs.python.org',
  'fastapi.tiangolo.com',
  'docs.djangoproject.com',
  'flask.palletsprojects.com',
  'postgresql.org',
  'typescriptlang.org',
  'w3schools.com',
  'arxiv.org',
  'wikipedia.org',
  'coursera.org',
  'edx.org',
  'nptel.ac.in',
  'swayam.gov.in',
  'freecodecamp.org',
]);

const DISTRACTION_DOMAINS = new Set([
  'instagram.com',
  'x.com',
  'twitter.com',
  'reddit.com',
  'facebook.com',
  'threads.net',
  'snapchat.com',
  'pinterest.com',
  'tiktok.com',
  'netflix.com',
  'primevideo.com',
  'hotstar.com',
  'jiohotstar.com',
  'jiocinema.com',
  'twitch.tv',
  'cricbuzz.com',
  'espncricinfo.com',
  'flipkart.com',
  'amazon.in',
  'amazon.com',
]);

const TECH_STUDY_KEYWORDS = [
  'tutorial',
  'guide',
  'explained',
  'documentation',
  'react',
  'python',
  'java',
  'javascript',
  'typescript',
  'sql',
  'dbms',
  'machine learning',
  'deep learning',
  'ai',
  'llm',
  'rag',
  'algorithm',
  'dsa',
  'system design',
  'architecture',
  'backend',
  'frontend',
  'docker',
  'kubernetes',
  'api',
  'database',
  'research',
  'paper',
  'interview',
  'statistics',
  'calculus',
  'probability',
  'course',
  'lecture',
  'iitm',
  'engineering',
];

function stripWww(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
}

function matchesDomainOrSub(host: string, target: string): boolean {
  return host === target || host.endsWith(`.${target}`);
}

function sanitizeBrowserUrl(parsed: URL): string {
  const clean = new URL(`${parsed.protocol}//${parsed.host}${parsed.pathname}`);
  for (const [key, val] of parsed.searchParams.entries()) {
    if (SAFE_QUERY_PARAMS.has(key.toLowerCase()) && val.length <= 120) {
      clean.searchParams.set(key, val);
    }
  }
  return clean.toString().slice(0, 400);
}

function shortenKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9:/._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

function sanitizeMeta(
  incoming?: Partial<BrowserActivityContextMeta> | null
): BrowserActivityContextMeta {
  if (!incoming || typeof incoming !== 'object') return {};
  const out: BrowserActivityContextMeta = {};
  if (
    incoming.activityType === 'lecture' ||
    incoming.activityType === 'assignment' ||
    incoming.activityType === 'quiz' ||
    incoming.activityType === 'problem' ||
    incoming.activityType === 'repo' ||
    incoming.activityType === 'page'
  ) {
    out.activityType = incoming.activityType;
  }
  if (typeof incoming.courseName === 'string' && incoming.courseName.trim()) {
    out.courseName = incoming.courseName.trim().slice(0, 120);
  }
  if (
    incoming.difficulty === 'Easy' ||
    incoming.difficulty === 'Medium' ||
    incoming.difficulty === 'Hard'
  ) {
    out.difficulty = incoming.difficulty;
  }
  if (typeof incoming.repo === 'string' && incoming.repo.trim()) {
    out.repo = incoming.repo.trim().slice(0, 120);
  }
  if (typeof incoming.section === 'string' && incoming.section.trim()) {
    out.section = incoming.section.trim().slice(0, 40);
  }
  if (typeof incoming.videoId === 'string' && /^[a-zA-Z0-9_-]{6,20}$/.test(incoming.videoId.trim())) {
    out.videoId = incoming.videoId.trim();
  }
  if (typeof incoming.positionSeconds === 'number' && Number.isFinite(incoming.positionSeconds) && incoming.positionSeconds >= 0) {
    out.positionSeconds = Math.min(86_400, Math.round(incoming.positionSeconds * 10) / 10);
  }
  if (typeof incoming.durationSeconds === 'number' && Number.isFinite(incoming.durationSeconds) && incoming.durationSeconds > 0) {
    out.durationSeconds = Math.min(86_400, Math.round(incoming.durationSeconds));
  }
  if (typeof incoming.isPlaying === 'boolean') {
    out.isPlaying = incoming.isPlaying;
  }
  if (typeof incoming.hasVideoElement === 'boolean') {
    out.hasVideoElement = incoming.hasVideoElement;
  }
  if (
    incoming.mediaState === 'playing' ||
    incoming.mediaState === 'paused' ||
    incoming.mediaState === 'ended' ||
    incoming.mediaState === 'none'
  ) {
    out.mediaState = incoming.mediaState;
  }
  if (typeof incoming.playbackRate === 'number' && Number.isFinite(incoming.playbackRate) && incoming.playbackRate >= 0.25 && incoming.playbackRate <= 4) {
    out.playbackRate = incoming.playbackRate;
  }
  if (typeof incoming.thumbnailUrl === 'string' && /^https:\/\//i.test(incoming.thumbnailUrl.trim())) {
    out.thumbnailUrl = incoming.thumbnailUrl.trim().slice(0, 300);
  }
  return out;
}

function isExcludedDomain(host: string): boolean {
  if (EXCLUDED_DOMAINS.has(host)) return true;
  if (EXCLUDED_DOMAIN_PATTERNS.some((re) => re.test(host))) return true;
  // Also exclude netbanking / login subdomains
  if (/^(netbanking|banking|upi|payments)\./i.test(host)) return true;
  return false;
}

function inferIitmActivity(pathname: string, title: string, hasVideo: boolean): {
  activityType: BrowserActivityContextMeta['activityType'];
  label: string;
} {
  const hay = `${pathname} ${title}`.toLowerCase();
  if (hasVideo || /\blecture|video|recitation\b/.test(hay)) {
    return { activityType: 'lecture', label: 'Lecture' };
  }
  if (/\bgraded\s*assignment|\bga\b|ga-\d+|assignment/.test(hay)) {
    return { activityType: 'assignment', label: hay.includes('practice') ? 'Practice Assignment' : 'Graded Assignment' };
  }
  if (/\bquiz|mock\b/.test(hay)) {
    return { activityType: 'quiz', label: 'Quiz' };
  }
  if (/\bdiscourse|forum\b/.test(hay)) {
    return { activityType: 'page', label: 'Discourse Forum' };
  }
  return { activityType: 'page', label: 'Course Page' };
}

function inferGitHubMeta(pathname: string): { repo: string | null; section: string | null } {
  const parts = pathname.split('/').filter(Boolean);
  const reserved = new Set([
    'settings',
    'notifications',
    'explore',
    'topics',
    'trending',
    'marketplace',
    'pulls',
    'issues',
    'search',
    'stars',
    'new',
    'login',
    'signup',
    'orgs',
    'dashboard',
  ]);
  if (parts.length < 2 || reserved.has(parts[0].toLowerCase())) {
    return { repo: null, section: null };
  }
  const repo = `${parts[0]}/${parts[1]}`.slice(0, 120);
  const seg = (parts[2] ?? '').toLowerCase();
  let section: string | null = 'Code';
  if (seg === 'pull' || seg === 'pulls') section = 'Pull Requests';
  else if (seg === 'issues') section = 'Issues';
  else if (seg === 'actions') section = 'Actions';
  else if (seg === 'commits' || seg === 'commit') section = 'Commits';
  else if (seg === 'discussions') section = 'Discussions';
  else if (seg === 'blob' || seg === 'tree') section = 'Code';
  return { repo, section };
}

export function classifyBrowserSite(params: {
  url: string;
  title?: string | null;
  contextMeta?: Partial<BrowserActivityContextMeta> | null;
}): SiteClassificationResult {
  const rawUrl = (params.url ?? '').trim();
  const rawTitle = (params.title ?? '').trim().slice(0, 200);
  const meta = sanitizeMeta(params.contextMeta);

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      excluded: true,
      excludeReason: 'INVALID_URL',
      domain: '',
      sourceBucket: 'other',
      classification: 'other',
      pageKey: 'invalid',
      sanitizedUrl: null,
      safeTitle: rawTitle,
      contextMeta: {},
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      excluded: true,
      excludeReason: 'NON_HTTP',
      domain: parsed.protocol,
      sourceBucket: 'other',
      classification: 'other',
      pageKey: 'non-http',
      sanitizedUrl: null,
      safeTitle: rawTitle,
      contextMeta: {},
    };
  }

  const host = stripWww(parsed.hostname);
  if (isExcludedDomain(host)) {
    return {
      excluded: true,
      excludeReason: 'EXCLUDED_DOMAIN',
      domain: host,
      sourceBucket: 'other',
      classification: 'other',
      pageKey: `excluded:${host}`,
      sanitizedUrl: null,
      safeTitle: '',
      contextMeta: {},
    };
  }

  // Local dev server -> docs_research / study
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
    return {
      excluded: false,
      domain: 'localhost',
      sourceBucket: 'docs_research',
      classification: 'study',
      pageKey: 'domain:localhost',
      sanitizedUrl: null,
      safeTitle: rawTitle || 'Dev Localhost',
      contextMeta: { activityType: 'page', section: 'Dev Localhost' },
    };
  }

  const sanitizedUrl = sanitizeBrowserUrl(parsed);
  const pathname = parsed.pathname;

  // 1. IITM BS Degree Portal (*.onlinedegree.iitm.ac.in, study.iitm.ac.in)
  if (
    matchesDomainOrSub(host, 'onlinedegree.iitm.ac.in') ||
    matchesDomainOrSub(host, 'study.iitm.ac.in')
  ) {
    const info = inferIitmActivity(pathname, rawTitle, Boolean(meta.videoId));
    const segments = pathname.split('/').filter(Boolean).slice(0, 3).join('/');
    const keyBase = segments ? `iitm:${segments}` : `iitm:${host}`;
    return {
      excluded: false,
      domain: host,
      sourceBucket: 'iitm',
      classification: 'study',
      pageKey: shortenKey(meta.videoId ? `iitm:vid:${meta.videoId}` : keyBase),
      sanitizedUrl,
      safeTitle: rawTitle || `IITM BS • ${info.label}`,
      contextMeta: {
        ...meta,
        activityType: info.activityType,
        section: meta.section || info.label,
        ...(meta.videoId && !meta.thumbnailUrl
          ? { thumbnailUrl: `https://i.ytimg.com/vi/${encodeURIComponent(meta.videoId)}/hqdefault.jpg` }
          : {}),
      },
    };
  }

  // 2. LeetCode
  if (matchesDomainOrSub(host, 'leetcode.com')) {
    const probMatch = pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?/i);
    const contestMatch = pathname.match(/^\/contest\/([a-z0-9-]+)/i);
    if (probMatch) {
      const slug = probMatch[1].toLowerCase();
      const subSeg = (probMatch[2] || '').toLowerCase();
      const sectionFromPath =
        subSeg === 'editorial'
          ? 'Editorial'
          : subSeg === 'solutions' || subSeg === 'solution'
            ? 'Solutions'
            : subSeg === 'submissions'
              ? 'Submissions'
              : subSeg === 'description'
                ? 'Description'
                : subSeg === 'discuss'
                  ? 'Discuss'
                  : null;
      const fallbackTitle = slug
        .split('-')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
      const cleanedTitle = rawTitle.replace(/\s*-\s*LeetCode$/i, '').trim() || fallbackTitle;
      return {
        excluded: false,
        domain: 'leetcode.com',
        sourceBucket: 'leetcode',
        classification: 'study',
        pageKey: shortenKey(`leetcode:${slug}`),
        sanitizedUrl: `https://leetcode.com/problems/${slug}/`,
        safeTitle: cleanedTitle,
        contextMeta: {
          ...meta,
          activityType: 'problem',
          section: meta.section || sectionFromPath || meta.difficulty || 'Description',
        },
      };
    }
    if (contestMatch) {
      const slug = contestMatch[1].toLowerCase();
      return {
        excluded: false,
        domain: 'leetcode.com',
        sourceBucket: 'leetcode',
        classification: 'study',
        pageKey: shortenKey(`leetcode:contest:${slug}`),
        sanitizedUrl: `https://leetcode.com/contest/${slug}/`,
        safeTitle: rawTitle.replace(/\s*-\s*LeetCode$/i, '').trim() || `Contest ${slug}`,
        contextMeta: { ...meta, activityType: 'quiz', section: 'Contest' },
      };
    }
    return {
      excluded: false,
      domain: 'leetcode.com',
      sourceBucket: 'leetcode',
      classification: 'study',
      pageKey: 'domain:leetcode.com',
      sanitizedUrl,
      safeTitle: rawTitle.replace(/\s*-\s*LeetCode$/i, '').trim() || 'LeetCode',
      contextMeta: { activityType: 'page', section: 'Practice' },
    };
  }

  // 3. GitHub
  if (matchesDomainOrSub(host, 'github.com')) {
    const gh = inferGitHubMeta(pathname);
    return {
      excluded: false,
      domain: 'github.com',
      sourceBucket: 'github',
      classification: 'study',
      pageKey: shortenKey(gh.repo ? `github:${gh.repo}` : 'domain:github.com'),
      sanitizedUrl: gh.repo ? `https://github.com/${gh.repo}` : sanitizedUrl,
      safeTitle: gh.repo ? `${gh.repo}${gh.section ? ` • ${gh.section}` : ''}` : (rawTitle || 'GitHub'),
      contextMeta: {
        ...meta,
        activityType: 'repo',
        repo: gh.repo,
        section: meta.section || gh.section || 'Code',
      },
    };
  }

  // 4. ChatGPT (NEVER store chat prompts or conversation content)
  if (matchesDomainOrSub(host, 'chatgpt.com') || matchesDomainOrSub(host, 'chat.openai.com')) {
    return {
      excluded: false,
      domain: 'chatgpt.com',
      sourceBucket: 'chatgpt',
      classification: 'study',
      pageKey: 'domain:chatgpt.com',
      sanitizedUrl: 'https://chatgpt.com',
      safeTitle: 'Working on ChatGPT',
      contextMeta: { activityType: 'page', section: 'AI Assistant' },
    };
  }

  // 5. Gemini (NEVER store chat prompts or conversation content)
  if (matchesDomainOrSub(host, 'gemini.google.com')) {
    return {
      excluded: false,
      domain: 'gemini.google.com',
      sourceBucket: 'gemini',
      classification: 'study',
      pageKey: 'domain:gemini.google.com',
      sanitizedUrl: 'https://gemini.google.com',
      safeTitle: 'Working on Gemini',
      contextMeta: { activityType: 'page', section: 'AI Assistant' },
    };
  }

  // 6. Other Coding Judges
  for (const d of CODING_OTHER_DOMAINS) {
    if (matchesDomainOrSub(host, d)) {
      return {
        excluded: false,
        domain: d,
        sourceBucket: 'coding_other',
        classification: 'study',
        pageKey: `domain:${d}`,
        sanitizedUrl,
        safeTitle: rawTitle || d,
        contextMeta: { activityType: 'problem', section: 'Coding Practice' },
      };
    }
  }

  // 7. Other AI / Cloud / ML Tools
  for (const d of OTHER_AI_DOMAINS) {
    if (matchesDomainOrSub(host, d)) {
      return {
        excluded: false,
        domain: d,
        sourceBucket: 'other_ai',
        classification: 'study',
        pageKey: `domain:${d}`,
        sanitizedUrl: `https://${d}`,
        safeTitle:
          d === 'claude.ai'
            ? 'Claude'
            : d === 'perplexity.ai'
              ? 'Perplexity'
              : d === 'notebooklm.google.com'
                ? 'NotebookLM'
                : d === 'grok.com' || d === 'x.ai'
                  ? 'Grok'
                  : (rawTitle || d),
        contextMeta: { activityType: 'page', section: 'AI / Cloud' },
      };
    }
  }

  // 8. Docs & Research
  for (const d of DOCS_RESEARCH_DOMAINS) {
    if (matchesDomainOrSub(host, d)) {
      return {
        excluded: false,
        domain: d,
        sourceBucket: 'docs_research',
        classification: 'study',
        pageKey: `domain:${d}`,
        sanitizedUrl,
        safeTitle: rawTitle || d,
        contextMeta: { activityType: 'page', section: 'Docs & Research' },
      };
    }
  }

  // Medium: study only when title clearly matches tech/study keywords
  if (matchesDomainOrSub(host, 'medium.com')) {
    const titleLower = rawTitle.toLowerCase();
    const isTech = TECH_STUDY_KEYWORDS.some((kw) =>
      kw.length <= 3 ? new RegExp(`\\b${kw}\\b`, 'i').test(titleLower) : titleLower.includes(kw)
    );
    return {
      excluded: false,
      domain: 'medium.com',
      sourceBucket: isTech ? 'docs_research' : 'other',
      classification: isTech ? 'study' : 'other',
      pageKey: 'domain:medium.com',
      sanitizedUrl,
      safeTitle: rawTitle || 'Medium',
      contextMeta: { activityType: 'page', section: isTech ? 'Tech Article' : 'Article' },
    };
  }

  // 9. Communication Apps (strictly ZERO message previews or contacts!)
  if (matchesDomainOrSub(host, 'whatsapp.com')) {
    return {
      excluded: false,
      domain: 'web.whatsapp.com',
      sourceBucket: 'distraction',
      classification: 'distraction',
      pageKey: 'domain:web.whatsapp.com',
      sanitizedUrl: 'https://web.whatsapp.com',
      safeTitle: 'WhatsApp Web',
      contextMeta: { activityType: 'page', section: 'Messaging' },
    };
  }
  if (matchesDomainOrSub(host, 'telegram.org')) {
    return {
      excluded: false,
      domain: 'web.telegram.org',
      sourceBucket: 'distraction',
      classification: 'distraction',
      pageKey: 'domain:web.telegram.org',
      sanitizedUrl: 'https://web.telegram.org',
      safeTitle: 'Telegram Web',
      contextMeta: { activityType: 'page', section: 'Messaging' },
    };
  }
  if (matchesDomainOrSub(host, 'discord.com')) {
    return {
      excluded: false,
      domain: 'discord.com',
      sourceBucket: 'distraction',
      classification: 'distraction',
      pageKey: 'domain:discord.com',
      sanitizedUrl: 'https://discord.com',
      safeTitle: 'Discord',
      contextMeta: { activityType: 'page', section: 'Messaging' },
    };
  }

  // 10. Distraction Domains (Social, Streaming, Sports, Shopping)
  for (const d of DISTRACTION_DOMAINS) {
    if (matchesDomainOrSub(host, d)) {
      return {
        excluded: false,
        domain: d,
        sourceBucket: 'distraction',
        classification: 'distraction',
        pageKey: `domain:${d}`,
        sanitizedUrl: `https://${d}`,
        safeTitle: rawTitle || d,
        contextMeta: { activityType: 'page', section: 'Distraction' },
      };
    }
  }

  // 10. Everything else -> honestly logged as 'other' (excluded from official Study Hours)
  return {
    excluded: false,
    domain: host,
    sourceBucket: 'other',
    classification: 'other',
    pageKey: shortenKey(`domain:${host}`),
    sanitizedUrl,
    safeTitle: rawTitle || host,
    contextMeta: { activityType: 'page', section: 'Browsing' },
  };
}
