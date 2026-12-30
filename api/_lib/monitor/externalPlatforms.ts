const EXTERNAL_TIMEOUT_MS = 8_000;

export interface LeetCodeStatsPayload {
  username: string;
  realName: string | null;
  avatarUrl: string | null;
  ranking: number | null;
  reputation: number;
  totalSolved: number;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  totalQuestions: number;
  easyTotal: number;
  mediumTotal: number;
  hardTotal: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  submissionCalendar: Record<string, number>;
  recentSubmissions: Array<{
    title: string;
    titleSlug: string;
    timestamp: number;
    lang: string;
  }>;
}

export interface GitHubStatsPayload {
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  profileUrl: string;
  publicRepos: number;
  followers: number;
  following: number;
  totalStars: number;
  topLanguages: Array<{
    name: string;
    count: number;
    percent: number;
  }>;
  recentRepos: Array<{
    name: string;
    fullName: string;
    htmlUrl: string;
    description: string | null;
    language: string | null;
    stars: number;
    updatedAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    type: string;
    repo: string;
    summary: string;
    createdAt: string;
  }>;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = EXTERNAL_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function computeCalendarMetrics(calendarRaw: Record<string, number>): {
  compactCalendar: Record<string, number>;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
} {
  const dayCounts = new Map<string, number>();
  for (const [tsStr, countRaw] of Object.entries(calendarRaw)) {
    const ts = Number(tsStr);
    const count = Number(countRaw);
    if (!Number.isFinite(ts) || !Number.isFinite(count) || count <= 0) continue;
    const key = new Date(ts * 1000).toISOString().slice(0, 10);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + count);
  }

  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 140);
  const cutoffKey = cutoff.toISOString().slice(0, 10);

  const compactCalendar: Record<string, number> = {};
  for (const [dateKey, count] of dayCounts.entries()) {
    if (dateKey >= cutoffKey) {
      compactCalendar[dateKey] = count;
    }
  }

  const sortedDates = Array.from(dayCounts.keys()).sort();
  let longest = 0;
  let run = 0;
  let prevMs: number | null = null;
  for (const dateKey of sortedDates) {
    const ms = Date.parse(`${dateKey}T00:00:00Z`);
    if (prevMs !== null && ms - prevMs === 86_400_000) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prevMs = ms;
  }

  const today = new Date();
  const todayKey = today.toISOString().slice(0, 10);
  const yesterday = new Date(today);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayKey = yesterday.toISOString().slice(0, 10);

  let current = 0;
  let cursor: Date | null = dayCounts.has(todayKey)
    ? new Date(`${todayKey}T00:00:00Z`)
    : dayCounts.has(yesterdayKey)
      ? new Date(`${yesterdayKey}T00:00:00Z`)
      : null;

  while (cursor) {
    const k = cursor.toISOString().slice(0, 10);
    if (!dayCounts.has(k)) break;
    current += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return {
    compactCalendar,
    activeDays: dayCounts.size,
    currentStreak: current,
    longestStreak: Math.max(longest, current),
  };
}

export async function fetchLeetCodeStats(username: string): Promise<LeetCodeStatsPayload> {
  const query = `
    query userStudyMonitor($username: String!) {
      allQuestionsCount {
        difficulty
        count
      }
      matchedUser(username: $username) {
        username
        profile {
          realName
          userAvatar
          ranking
          reputation
        }
        submitStatsGlobal {
          acSubmissionNum {
            difficulty
            count
          }
        }
        submissionCalendar
      }
      recentAcSubmissionList(username: $username, limit: 15) {
        title
        titleSlug
        timestamp
        lang
      }
    }
  `;

  const res = await fetchWithTimeout('https://leetcode.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Referer: `https://leetcode.com/u/${encodeURIComponent(username)}/`,
      'User-Agent': 'MyLearningHub-Monitor/1.0',
    },
    body: JSON.stringify({
      query,
      variables: { username },
    }),
  });

  if (!res.ok) {
    throw new Error(`LeetCode returned HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: {
      allQuestionsCount?: Array<{ difficulty?: string; count?: number }>;
      matchedUser?: {
        username?: string;
        profile?: {
          realName?: string;
          userAvatar?: string;
          ranking?: number;
          reputation?: number;
        };
        submitStatsGlobal?: {
          acSubmissionNum?: Array<{ difficulty?: string; count?: number }>;
        };
        submissionCalendar?: string;
      } | null;
      recentAcSubmissionList?: Array<{
        title?: string;
        titleSlug?: string;
        timestamp?: string | number;
        lang?: string;
      }>;
    };
  };

  const matched = json.data?.matchedUser;
  if (!matched) {
    throw new Error(`LeetCode user "${username}" not found.`);
  }

  const acMap = new Map<string, number>();
  for (const row of matched.submitStatsGlobal?.acSubmissionNum ?? []) {
    if (typeof row.difficulty === 'string' && typeof row.count === 'number') {
      acMap.set(row.difficulty.toLowerCase(), row.count);
    }
  }

  const totalMap = new Map<string, number>();
  for (const row of json.data?.allQuestionsCount ?? []) {
    if (typeof row.difficulty === 'string' && typeof row.count === 'number') {
      totalMap.set(row.difficulty.toLowerCase(), row.count);
    }
  }

  let parsedCalendar: Record<string, number> = {};
  if (typeof matched.submissionCalendar === 'string' && matched.submissionCalendar.trim()) {
    try {
      const candidate = JSON.parse(matched.submissionCalendar) as unknown;
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsedCalendar = candidate as Record<string, number>;
      }
    } catch {
      parsedCalendar = {};
    }
  }

  const calMetrics = computeCalendarMetrics(parsedCalendar);
  const recentSubmissions = (json.data?.recentAcSubmissionList ?? [])
    .filter(
      (item): item is { title: string; titleSlug: string; timestamp: string | number; lang?: string } =>
        typeof item.title === 'string' && typeof item.titleSlug === 'string'
    )
    .slice(0, 12)
    .map((item) => ({
      title: item.title,
      titleSlug: item.titleSlug,
      timestamp: Number(item.timestamp) || 0,
      lang: typeof item.lang === 'string' ? item.lang : 'code',
    }));

  const rankingVal = matched.profile?.ranking;

  return {
    username: matched.username || username,
    realName: matched.profile?.realName?.trim() || null,
    avatarUrl: matched.profile?.userAvatar?.trim() || null,
    ranking: typeof rankingVal === 'number' && rankingVal > 0 ? rankingVal : null,
    reputation: typeof matched.profile?.reputation === 'number' ? matched.profile.reputation : 0,
    totalSolved: acMap.get('all') ?? 0,
    easySolved: acMap.get('easy') ?? 0,
    mediumSolved: acMap.get('medium') ?? 0,
    hardSolved: acMap.get('hard') ?? 0,
    totalQuestions: totalMap.get('all') ?? 0,
    easyTotal: totalMap.get('easy') ?? 0,
    mediumTotal: totalMap.get('medium') ?? 0,
    hardTotal: totalMap.get('hard') ?? 0,
    activeDays: calMetrics.activeDays,
    currentStreak: calMetrics.currentStreak,
    longestStreak: calMetrics.longestStreak,
    submissionCalendar: calMetrics.compactCalendar,
    recentSubmissions,
  };
}

function summarizeGitHubEvent(event: {
  type?: string;
  payload?: { size?: number; action?: string; ref_type?: string; commits?: unknown[] };
}): string {
  const type = event.type ?? 'Event';
  if (type === 'PushEvent') {
    const count =
      typeof event.payload?.size === 'number'
        ? event.payload.size
        : Array.isArray(event.payload?.commits)
          ? event.payload.commits.length
          : 1;
    return `Pushed ${count} commit${count === 1 ? '' : 's'}`;
  }
  if (type === 'PullRequestEvent') {
    return `${event.payload?.action ? `${event.payload.action} a ` : 'Updated a '}pull request`;
  }
  if (type === 'IssuesEvent') {
    return `${event.payload?.action ? `${event.payload.action} an ` : 'Updated an '}issue`;
  }
  if (type === 'CreateEvent') {
    return `Created ${event.payload?.ref_type || 'repository'}`;
  }
  if (type === 'WatchEvent') return 'Starred repository';
  if (type === 'ForkEvent') return 'Forked repository';
  if (type === 'ReleaseEvent') return 'Published release';
  return type.replace(/Event$/, '');
}

export async function fetchGitHubStats(username: string): Promise<GitHubStatsPayload> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MyLearningHub-Monitor',
  };
  const ghToken = process.env.GITHUB_TOKEN?.trim();
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`;
  }

  const encoded = encodeURIComponent(username);
  const [userRes, reposRes, eventsRes] = await Promise.all([
    fetchWithTimeout(`https://api.github.com/users/${encoded}`, { headers }),
    fetchWithTimeout(
      `https://api.github.com/users/${encoded}/repos?sort=updated&per_page=8`,
      { headers }
    ),
    fetchWithTimeout(`https://api.github.com/users/${encoded}/events/public?per_page=30`, {
      headers,
    }),
  ]);

  if (!userRes.ok) {
    throw new Error(`GitHub returned HTTP ${userRes.status}`);
  }

  const userJson = (await userRes.json()) as {
    login?: string;
    name?: string | null;
    avatar_url?: string | null;
    bio?: string | null;
    html_url?: string;
    public_repos?: number;
    followers?: number;
    following?: number;
  };

  const reposJson = reposRes.ok
    ? ((await reposRes.json()) as Array<{
        name?: string;
        full_name?: string;
        html_url?: string;
        description?: string | null;
        language?: string | null;
        stargazers_count?: number;
        updated_at?: string;
        fork?: boolean;
      }>)
    : [];

  const eventsJson = eventsRes.ok
    ? ((await eventsRes.json()) as Array<{
        id?: string;
        type?: string;
        repo?: { name?: string };
        payload?: { size?: number; action?: string; ref_type?: string; commits?: unknown[] };
        created_at?: string;
      }>)
    : [];

  const safeRepos = Array.isArray(reposJson) ? reposJson : [];
  let totalStars = 0;
  const langCounts = new Map<string, number>();

  for (const repo of safeRepos) {
    totalStars += typeof repo.stargazers_count === 'number' ? repo.stargazers_count : 0;
    if (typeof repo.language === 'string' && repo.language.trim()) {
      const lang = repo.language.trim();
      langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
    }
  }

  const totalWithLang = Array.from(langCounts.values()).reduce((sum, n) => sum + n, 0) || 1;
  const topLanguages = Array.from(langCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({
      name,
      count,
      percent: Math.round((count / totalWithLang) * 100),
    }));

  const recentRepos = safeRepos
    .filter((r) => typeof r.name === 'string' && typeof r.html_url === 'string')
    .slice(0, 6)
    .map((r) => ({
      name: r.name!,
      fullName: r.full_name || `${username}/${r.name}`,
      htmlUrl: r.html_url!,
      description: r.description?.trim() || null,
      language: r.language?.trim() || null,
      stars: typeof r.stargazers_count === 'number' ? r.stargazers_count : 0,
      updatedAt: r.updated_at || new Date().toISOString(),
    }));

  const safeEvents = Array.isArray(eventsJson) ? eventsJson : [];
  const recentActivity = safeEvents
    .filter((e) => typeof e.type === 'string' && typeof e.repo?.name === 'string')
    .slice(0, 10)
    .map((e, idx) => ({
      id: e.id || `${e.type}-${idx}`,
      type: e.type!,
      repo: e.repo!.name!,
      summary: summarizeGitHubEvent(e),
      createdAt: e.created_at || new Date().toISOString(),
    }));

  return {
    username: userJson.login || username,
    name: userJson.name?.trim() || null,
    avatarUrl: userJson.avatar_url?.trim() || null,
    bio: userJson.bio?.trim() || null,
    profileUrl: userJson.html_url || `https://github.com/${encoded}`,
    publicRepos: typeof userJson.public_repos === 'number' ? userJson.public_repos : 0,
    followers: typeof userJson.followers === 'number' ? userJson.followers : 0,
    following: typeof userJson.following === 'number' ? userJson.following : 0,
    totalStars,
    topLanguages,
    recentRepos,
    recentActivity,
  };
}
