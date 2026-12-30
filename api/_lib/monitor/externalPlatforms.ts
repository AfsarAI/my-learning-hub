import { getClientTodayKey, shiftDateKey } from './validation.js';

const EXTERNAL_TIMEOUT_MS = 8_500;
const REALISTIC_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface LeetCodeTopicStat {
  tagName: string;
  solved: number;
  tier: 'Fundamental' | 'Intermediate' | 'Advanced';
}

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
  totalSubmissions: number;
  beats: {
    easy: number | null;
    medium: number | null;
    hard: number | null;
  };
  contest: {
    rating: number;
    globalRanking: number | null;
    attendedContestsCount: number;
    topPercentage: number | null;
  } | null;
  topicBreakdown: LeetCodeTopicStat[];
  solvedToday: boolean;
  submissionsToday: number;
  submissionsPastYear: number;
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
  activeToday: boolean;
  eventsToday: number;
  hasContributionGraph: boolean;
  totalContributionsYear: number | null;
  currentStreak: number | null;
  longestStreak: number | null;
  contributionCalendar: Record<string, number>;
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
    forks: number;
    updatedAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    type: string;
    repo: string;
    summary: string;
    detail: string | null;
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

function toLocalDateKeyFromMs(ms: number, tzOffsetMinutes: number): string {
  const safeOffset = Math.max(-840, Math.min(840, Math.round(tzOffsetMinutes)));
  return new Date(ms - safeOffset * 60_000).toISOString().slice(0, 10);
}

function computeCalendarMetrics(
  calendarRaw: Record<string, number>,
  tzOffsetMinutes: number
): {
  compactCalendar: Record<string, number>;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  solvedToday: boolean;
  submissionsToday: number;
  submissionsPastYear: number;
} {
  const dayCounts = new Map<string, number>();
  let submissionsPastYear = 0;

  for (const [tsStr, countRaw] of Object.entries(calendarRaw)) {
    const ts = Number(tsStr);
    const count = Number(countRaw);
    if (!Number.isFinite(ts) || !Number.isFinite(count) || count <= 0) continue;
    submissionsPastYear += count;
    // LeetCode buckets submissionCalendar timestamps at UTC midnight of that day
    const key = new Date(ts * 1000).toISOString().slice(0, 10);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + count);
  }

  const todayLocalKey = getClientTodayKey(tzOffsetMinutes);
  const cutoffKey = shiftDateKey(todayLocalKey, -167); // 24 weeks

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

  const yesterdayLocalKey = shiftDateKey(todayLocalKey, -1);
  const utcTodayKey = new Date().toISOString().slice(0, 10);
  const submissionsToday =
    dayCounts.get(todayLocalKey) ??
    (utcTodayKey !== todayLocalKey ? (dayCounts.get(utcTodayKey) ?? 0) : 0);

  let current = 0;
  let cursorKey: string | null = dayCounts.has(todayLocalKey)
    ? todayLocalKey
    : dayCounts.has(yesterdayLocalKey)
      ? yesterdayLocalKey
      : null;

  let guard = 0;
  while (cursorKey && guard < 4000) {
    if (!dayCounts.has(cursorKey)) break;
    current += 1;
    cursorKey = shiftDateKey(cursorKey, -1);
    guard += 1;
  }

  return {
    compactCalendar,
    activeDays: dayCounts.size,
    currentStreak: current,
    longestStreak: Math.max(longest, current),
    solvedToday: submissionsToday > 0,
    submissionsToday,
    submissionsPastYear,
  };
}

function computeStreakFromDateMap(
  dateCounts: Map<string, number>,
  todayLocalKey: string
): { currentStreak: number; longestStreak: number } {
  const sortedDates = Array.from(dateCounts.keys())
    .filter((k) => (dateCounts.get(k) ?? 0) > 0)
    .sort();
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

  const yesterdayLocalKey = shiftDateKey(todayLocalKey, -1);
  let current = 0;
  let cursorKey: string | null =
    (dateCounts.get(todayLocalKey) ?? 0) > 0
      ? todayLocalKey
      : (dateCounts.get(yesterdayLocalKey) ?? 0) > 0
        ? yesterdayLocalKey
        : null;

  let guard = 0;
  while (cursorKey && guard < 400) {
    if ((dateCounts.get(cursorKey) ?? 0) <= 0) break;
    current += 1;
    cursorKey = shiftDateKey(cursorKey, -1);
    guard += 1;
  }
  return { currentStreak: current, longestStreak: Math.max(longest, current) };
}

async function leetCodeGraphQL<T>(
  username: string,
  query: string
): Promise<T> {
  const res = await fetchWithTimeout('https://leetcode.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: 'https://leetcode.com',
      Referer: `https://leetcode.com/u/${encodeURIComponent(username)}/`,
      'User-Agent': REALISTIC_UA,
    },
    body: JSON.stringify({
      query,
      variables: { username },
    }),
  });

  if (!res.ok) {
    throw new Error(`LeetCode returned HTTP ${res.status}`);
  }

  const json = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
  if (!json.data && json.errors?.length) {
    throw new Error(json.errors[0]?.message || 'LeetCode GraphQL error.');
  }
  return (json.data ?? {}) as T;
}

export async function fetchLeetCodeStats(
  username: string,
  tzOffsetMinutes = -330
): Promise<LeetCodeStatsPayload> {
  const coreQuery = `
    query coreProfile($username: String!) {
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
          totalSubmissionNum {
            difficulty
            count
            submissions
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

  const enrichedQuery = `
    query enrichedProfile($username: String!) {
      matchedUser(username: $username) {
        problemsSolvedBeatsStats {
          difficulty
          percentage
        }
        tagProblemCounts {
          advanced { tagName problemsSolved }
          intermediate { tagName problemsSolved }
          fundamental { tagName problemsSolved }
        }
        userCalendar {
          streak
          totalActiveDays
        }
      }
      userContestRanking(username: $username) {
        attendedContestsCount
        rating
        globalRanking
        topPercentage
      }
    }
  `;

  const [coreResult, enrichedResult] = await Promise.allSettled([
    leetCodeGraphQL<{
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
          totalSubmissionNum?: Array<{ difficulty?: string; count?: number; submissions?: number }>;
        };
        submissionCalendar?: string;
      } | null;
      recentAcSubmissionList?: Array<{
        title?: string;
        titleSlug?: string;
        timestamp?: string | number;
        lang?: string;
      }>;
    }>(username, coreQuery),
    leetCodeGraphQL<{
      matchedUser?: {
        problemsSolvedBeatsStats?: Array<{ difficulty?: string; percentage?: number | null }>;
        tagProblemCounts?: {
          advanced?: Array<{ tagName?: string; problemsSolved?: number }>;
          intermediate?: Array<{ tagName?: string; problemsSolved?: number }>;
          fundamental?: Array<{ tagName?: string; problemsSolved?: number }>;
        };
        userCalendar?: {
          streak?: number;
          totalActiveDays?: number;
        } | null;
      } | null;
      userContestRanking?: {
        attendedContestsCount?: number;
        rating?: number;
        globalRanking?: number;
        topPercentage?: number;
      } | null;
    }>(username, enrichedQuery),
  ]);

  if (coreResult.status === 'rejected') {
    throw coreResult.reason instanceof Error
      ? coreResult.reason
      : new Error('Unable to reach LeetCode.');
  }

  const coreData = coreResult.value;
  const matched = coreData.matchedUser;
  if (!matched) {
    throw new Error(
      `Couldn't find LeetCode user "${username}" — verify the username in Study Monitor settings.`
    );
  }

  const acMap = new Map<string, number>();
  for (const row of matched.submitStatsGlobal?.acSubmissionNum ?? []) {
    if (typeof row.difficulty === 'string' && typeof row.count === 'number') {
      acMap.set(row.difficulty.toLowerCase(), row.count);
    }
  }

  let totalSubmissions = 0;
  const allTotalSub = (matched.submitStatsGlobal?.totalSubmissionNum ?? []).find(
    (r) => typeof r.difficulty === 'string' && r.difficulty.toLowerCase() === 'all'
  );
  if (allTotalSub && typeof allTotalSub.submissions === 'number') {
    totalSubmissions = allTotalSub.submissions;
  }

  const totalMap = new Map<string, number>();
  for (const row of coreData.allQuestionsCount ?? []) {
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

  const calMetrics = computeCalendarMetrics(parsedCalendar, tzOffsetMinutes);

  // Enriched optional stats (gracefully degraded if unavailable)
  const enriched = enrichedResult.status === 'fulfilled' ? enrichedResult.value : null;

  const beatsMap = new Map<string, number | null>();
  for (const b of enriched?.matchedUser?.problemsSolvedBeatsStats ?? []) {
    if (typeof b.difficulty === 'string' && typeof b.percentage === 'number' && Number.isFinite(b.percentage)) {
      beatsMap.set(b.difficulty.toLowerCase(), Math.round(b.percentage * 10) / 10);
    }
  }

  const topicMap = new Map<string, LeetCodeTopicStat>();
  const addTopics = (
    list: Array<{ tagName?: string; problemsSolved?: number }> | undefined,
    tier: LeetCodeTopicStat['tier']
  ) => {
    for (const item of list ?? []) {
      if (typeof item.tagName !== 'string' || typeof item.problemsSolved !== 'number' || item.problemsSolved <= 0) {
        continue;
      }
      const existing = topicMap.get(item.tagName);
      if (!existing || item.problemsSolved > existing.solved) {
        topicMap.set(item.tagName, { tagName: item.tagName, solved: item.problemsSolved, tier });
      }
    }
  };
  addTopics(enriched?.matchedUser?.tagProblemCounts?.fundamental, 'Fundamental');
  addTopics(enriched?.matchedUser?.tagProblemCounts?.intermediate, 'Intermediate');
  addTopics(enriched?.matchedUser?.tagProblemCounts?.advanced, 'Advanced');

  const topicBreakdown = Array.from(topicMap.values())
    .sort((a, b) => b.solved - a.solved)
    .slice(0, 12);

  const rawContest = enriched?.userContestRanking;
  const contest =
    rawContest && typeof rawContest.rating === 'number' && rawContest.rating > 0
      ? {
          rating: Math.round(rawContest.rating),
          globalRanking:
            typeof rawContest.globalRanking === 'number' && rawContest.globalRanking > 0
              ? rawContest.globalRanking
              : null,
          attendedContestsCount:
            typeof rawContest.attendedContestsCount === 'number'
              ? rawContest.attendedContestsCount
              : 0,
          topPercentage:
            typeof rawContest.topPercentage === 'number' && Number.isFinite(rawContest.topPercentage)
              ? Math.round(rawContest.topPercentage * 10) / 10
              : null,
        }
      : null;

  const recentSubmissions = (coreData.recentAcSubmissionList ?? [])
    .filter(
      (item): item is { title: string; titleSlug: string; timestamp: string | number; lang?: string } =>
        typeof item.title === 'string' && typeof item.titleSlug === 'string'
    )
    .slice(0, 15)
    .map((item) => ({
      title: item.title,
      titleSlug: item.titleSlug,
      timestamp: Number(item.timestamp) || 0,
      lang: typeof item.lang === 'string' ? item.lang : 'code',
    }));

  const calendarStreak = enriched?.matchedUser?.userCalendar?.streak ?? 0;
  const calendarTotalActive = enriched?.matchedUser?.userCalendar?.totalActiveDays ?? 0;
  const rankingVal = matched.profile?.ranking;

  // Also detect if latest accepted submission falls on student's local today
  const todayLocalKey = getClientTodayKey(tzOffsetMinutes);
  const recentTodayCount = recentSubmissions.filter(
    (s) => s.timestamp > 0 && toLocalDateKeyFromMs(s.timestamp * 1000, tzOffsetMinutes) === todayLocalKey
  ).length;
  const finalSubmissionsToday = Math.max(calMetrics.submissionsToday, recentTodayCount);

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
    totalSubmissions: Math.max(totalSubmissions, calMetrics.submissionsPastYear),
    beats: {
      easy: beatsMap.get('easy') ?? null,
      medium: beatsMap.get('medium') ?? null,
      hard: beatsMap.get('hard') ?? null,
    },
    contest,
    topicBreakdown,
    solvedToday: finalSubmissionsToday > 0,
    submissionsToday: finalSubmissionsToday,
    submissionsPastYear: calMetrics.submissionsPastYear,
    activeDays: Math.max(calMetrics.activeDays, calendarTotalActive),
    currentStreak: calMetrics.currentStreak,
    longestStreak: Math.max(calMetrics.longestStreak, calendarStreak),
    submissionCalendar: calMetrics.compactCalendar,
    recentSubmissions,
  };
}

function summarizeGitHubEvent(event: {
  type?: string;
  payload?: {
    size?: number;
    action?: string;
    ref_type?: string;
    commits?: Array<{ message?: string }>;
  };
}): { summary: string; detail: string | null } {
  const type = event.type ?? 'Event';
  if (type === 'PushEvent') {
    const commits = Array.isArray(event.payload?.commits) ? event.payload.commits : [];
    const count =
      typeof event.payload?.size === 'number' && event.payload.size > 0
        ? event.payload.size
        : commits.length > 0
          ? commits.length
          : 1;
    const firstMsg = commits[0]?.message?.split('\n')[0]?.trim() || null;
    return {
      summary: `Pushed ${count} commit${count === 1 ? '' : 's'}`,
      detail: firstMsg ? firstMsg.slice(0, 100) : null,
    };
  }
  if (type === 'PullRequestEvent') {
    return {
      summary: `${event.payload?.action ? `${event.payload.action} a ` : 'Updated a '}PR`,
      detail: null,
    };
  }
  if (type === 'IssuesEvent') {
    return {
      summary: `${event.payload?.action ? `${event.payload.action} an ` : 'Updated an '}issue`,
      detail: null,
    };
  }
  if (type === 'CreateEvent') {
    return {
      summary: `Created ${event.payload?.ref_type || 'branch'}`,
      detail: null,
    };
  }
  if (type === 'PublicEvent') return { summary: 'Made repository public', detail: null };
  if (type === 'WatchEvent') return { summary: 'Starred repository', detail: null };
  if (type === 'ForkEvent') return { summary: 'Forked repository', detail: null };
  if (type === 'ReleaseEvent') return { summary: 'Published release', detail: null };
  return { summary: type.replace(/Event$/, ''), detail: null };
}

async function fetchGitHubContributionGraph(
  username: string,
  ghToken: string,
  tzOffsetMinutes: number
): Promise<{
  totalContributionsYear: number;
  calendar: Record<string, number>;
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
} | null> {
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      }
    }
  `;

  try {
    const res = await fetchWithTimeout('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ghToken}`,
        'User-Agent': 'MyLearningHub-Monitor',
      },
      body: JSON.stringify({ query, variables: { login: username } }),
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      data?: {
        user?: {
          contributionsCollection?: {
            contributionCalendar?: {
              totalContributions?: number;
              weeks?: Array<{
                contributionDays?: Array<{ date?: string; contributionCount?: number }>;
              }>;
            };
          };
        };
      };
    };

    const cal = json.data?.user?.contributionsCollection?.contributionCalendar;
    if (!cal) return null;

    const todayLocalKey = getClientTodayKey(tzOffsetMinutes);
    const cutoffKey = shiftDateKey(todayLocalKey, -167);
    const allDays = new Map<string, number>();
    const compact: Record<string, number> = {};

    for (const week of cal.weeks ?? []) {
      for (const day of week.contributionDays ?? []) {
        if (typeof day.date !== 'string' || typeof day.contributionCount !== 'number') continue;
        allDays.set(day.date, day.contributionCount);
        if (day.date >= cutoffKey && day.contributionCount > 0) {
          compact[day.date] = day.contributionCount;
        }
      }
    }

    const streaks = computeStreakFromDateMap(allDays, todayLocalKey);
    return {
      totalContributionsYear:
        typeof cal.totalContributions === 'number' ? cal.totalContributions : 0,
      calendar: compact,
      currentStreak: streaks.currentStreak,
      longestStreak: streaks.longestStreak,
      activeToday: (allDays.get(todayLocalKey) ?? 0) > 0,
    };
  } catch {
    return null;
  }
}

export async function fetchGitHubStats(
  username: string,
  tzOffsetMinutes = -330
): Promise<GitHubStatsPayload> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MyLearningHub-Monitor',
  };
  const ghToken = process.env.GITHUB_TOKEN?.trim();
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`;
  }

  const encoded = encodeURIComponent(username);
  const [userRes, reposRes, eventsRes, graphData] = await Promise.all([
    fetchWithTimeout(`https://api.github.com/users/${encoded}`, { headers }),
    fetchWithTimeout(
      `https://api.github.com/users/${encoded}/repos?sort=updated&per_page=15`,
      { headers }
    ),
    fetchWithTimeout(`https://api.github.com/users/${encoded}/events/public?per_page=50`, {
      headers,
    }),
    ghToken
      ? fetchGitHubContributionGraph(username, ghToken, tzOffsetMinutes)
      : Promise.resolve(null),
  ]);

  if (userRes.status === 404) {
    throw new Error(
      `Couldn't find GitHub user "${username}" — verify the username in Study Monitor settings.`
    );
  }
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
        forks_count?: number;
        updated_at?: string;
        fork?: boolean;
      }>)
    : [];

  const eventsJson = eventsRes.ok
    ? ((await eventsRes.json()) as Array<{
        id?: string;
        type?: string;
        repo?: { name?: string };
        payload?: {
          size?: number;
          action?: string;
          ref_type?: string;
          commits?: Array<{ message?: string }>;
        };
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
      forks: typeof r.forks_count === 'number' ? r.forks_count : 0,
      updatedAt: r.updated_at || new Date().toISOString(),
    }));

  const todayLocalKey = getClientTodayKey(tzOffsetMinutes);
  const safeEvents = Array.isArray(eventsJson) ? eventsJson : [];
  let eventsToday = 0;

  const recentActivity = safeEvents
    .filter((e) => typeof e.type === 'string' && typeof e.repo?.name === 'string')
    .map((e, idx) => {
      const createdAt = e.created_at || new Date().toISOString();
      const createdMs = Date.parse(createdAt);
      if (!Number.isNaN(createdMs) && toLocalDateKeyFromMs(createdMs, tzOffsetMinutes) === todayLocalKey) {
        eventsToday += 1;
      }
      const { summary, detail } = summarizeGitHubEvent(e);
      return {
        id: e.id || `${e.type}-${idx}`,
        type: e.type!,
        repo: e.repo!.name!,
        summary,
        detail,
        createdAt,
      };
    })
    .slice(0, 12);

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
    activeToday: Boolean(graphData?.activeToday || eventsToday > 0),
    eventsToday,
    hasContributionGraph: Boolean(graphData),
    totalContributionsYear: graphData?.totalContributionsYear ?? null,
    currentStreak: graphData?.currentStreak ?? null,
    longestStreak: graphData?.longestStreak ?? null,
    contributionCalendar: graphData?.calendar ?? {},
    topLanguages,
    recentRepos,
    recentActivity,
  };
}
