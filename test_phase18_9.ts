import assert from 'node:assert/strict';
import fs from 'node:fs';
import { evaluateViewerAccess } from './api/_lib/monitor/viewerAccess';
import type { MonitorViewResponse } from './src/services/monitorService';
import {
  computeUnifiedDashboardMetrics,
  formatStudyDurationExact,
} from './src/utils/dashboardMetrics';
import {
  buildAllDayTimeline,
  buildCombinedPresence,
  buildSourceBreakdownSummary,
  formatWatchDuration,
} from './src/utils/monitorTimeline';
import type { StreakStats } from './src/utils/streaks';

let passed = 0;
async function testAsync(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

const sampleProfile = {
  id: 'prof-afsar',
  handle: 'afsarai',
  user_sub: 'google-sub-12345',
  email: 'afsar@example.com',
  pin_enabled: true,
  pin_hash: 'hashed-pin',
  pin_version: 2,
};

async function main() {
  // 1. Owner Auth Bypass & Lock Security Tests
  await testAsync('Verified owner JWT (matching user_sub) bypasses passcode lock with no cookie', async () => {
    const res = await evaluateViewerAccess({
      profile: sampleProfile,
      googleUser: { sub: 'google-sub-12345', email: 'other@example.com' },
      cookieSession: null,
      isEmailInvited: async () => false,
    });
    assert.deepEqual(res, { authorized: true, isOwner: true, grantType: 'owner' });
  });

  await testAsync('Verified owner JWT (case-insensitive email) bypasses passcode lock with no cookie', async () => {
    const res = await evaluateViewerAccess({
      profile: sampleProfile,
      googleUser: { sub: 'different-sub', email: 'Afsar@Example.COM' },
      cookieSession: null,
      isEmailInvited: async () => false,
    });
    assert.deepEqual(res, { authorized: true, isOwner: true, grantType: 'owner' });
  });

  await testAsync('Anonymous visitor and non-invited Google user are still LOCKED (401)', async () => {
    const anon = await evaluateViewerAccess({
      profile: sampleProfile,
      googleUser: null,
      cookieSession: null,
      isEmailInvited: async () => false,
    });
    assert.deepEqual(anon, { authorized: false, isOwner: false, grantType: null });

    const stranger = await evaluateViewerAccess({
      profile: sampleProfile,
      googleUser: { sub: 'stranger-sub', email: 'stranger@example.com' },
      cookieSession: null,
      isEmailInvited: async () => false,
    });
    assert.deepEqual(stranger, { authorized: false, isOwner: false, grantType: null });
  });

  await testAsync('Owner 60-day HttpOnly cookie keeps /dashboard unlocked even when 1h Google token expired', async () => {
    const res = await evaluateViewerAccess({
      profile: sampleProfile,
      googleUser: null,
      cookieSession: {
        profileId: 'prof-afsar',
        grantType: 'email',
        viewerEmail: 'afsar@example.com',
      },
      isEmailInvited: async () => false,
    });
    assert.deepEqual(res, { authorized: true, isOwner: true, grantType: 'owner' });
  });

  await testAsync('PIN cookie validates pinVersion cleanly and rejects stale pinVersion', async () => {
    const valid = await evaluateViewerAccess({
      profile: sampleProfile,
      googleUser: null,
      cookieSession: { profileId: 'prof-afsar', grantType: 'pin', pinVersion: 2 },
      isEmailInvited: async () => false,
    });
    assert.deepEqual(valid, { authorized: true, isOwner: false, grantType: 'pin' });

    const stale = await evaluateViewerAccess({
      profile: sampleProfile,
      googleUser: null,
      cookieSession: { profileId: 'prof-afsar', grantType: 'pin', pinVersion: 1 },
      isEmailInvited: async () => false,
    });
    assert.deepEqual(stale, { authorized: false, isOwner: false, grantType: null });
  });

  // 2. Realistic @afsarai Hydration (5h 42m / 10h = 57%)
  const localStats: StreakStats = {
    currentStreak: 2,
    longestStreak: 3,
    totalStudyMinutes: 168, // 2.8 hrs Hub local
    studiedTodayMinutes: 5,
    activeDays: 4,
    totalCompleted: 2,
  };

  const realisticReport = {
    serverNow: '2026-12-30T12:00:00.000Z',
    access: { isOwner: true, grantType: 'owner' },
    profile: {
      handle: 'afsarai',
      displayName: 'Mohd Afsar',
      avatarUrl: null,
      bio: "I'm Mohd Afsar",
      dailyGoalMinutes: 600,
      shareLectureTitles: true,
      liveStatus: 'online',
      currentlyWatching: null,
      visibleSessions: [],
      backgroundMedia: [],
      mobileState: {
        status: 'screen_off',
        screenOn: false,
        batteryPercent: 67,
        isCharging: true,
      },
      lastActiveAt: '2026-12-30T11:59:00.000Z',
      lastSeenAt: '2026-12-30T11:59:00.000Z',
      leetcodeUsername: 'afsar_ai_',
      githubUsername: 'afsarai',
      codolioUsername: 'afsarai',
    },
    window: { range: 'today', startDate: '2026-12-30', endDate: '2026-12-30', todayKey: '2026-12-30' },
    kpis: {
      totalMinutes: 342,
      totalSeconds: 20_520, // 300 + 20100 + 120
      todayMinutes: 342,
      todaySeconds: 20_520,
      dailyGoalMinutes: 600,
      goalTargetMinutes: 600,
      goalPercent: 57,
      lecturesWatched: 4,
      lecturesCompleted: 2,
      currentStreak: 2,
      longestStreak: 3,
      todayStudyBreakdown: {
        hubSeconds: 300,
        laptopStudySeconds: 20_100,
        mobileStudySeconds: 120,
        totalStudySeconds: 20_520,
      },
      sourceBreakdown: {
        hubSeconds: 300,
        iitmSeconds: 6_540,
        leetcodeSeconds: 92,
        githubSeconds: 0,
        chatgptSeconds: 0,
        geminiSeconds: 11_017,
        otherAiSeconds: 0,
        codingOtherSeconds: 0,
        docsResearchSeconds: 0,
        desktopIdeSeconds: 2_272,
        desktopDevSeconds: 0,
        desktopDocsSeconds: 0,
        desktopOtherSeconds: 0,
        mobileStudySeconds: 120,
        mobileOtherSeconds: 0,
        ytStudySeconds: 179,
        ytEntertainmentSeconds: 0,
        ytShortsSeconds: 0,
        distractionSeconds: 0,
        otherSeconds: 0,
        totalStudySeconds: 20_520,
        totalTrackedSeconds: 20_520,
      },
      windowTotals: {
        hubSeconds: 10_080,
        laptopStudySeconds: 20_100,
        mobileStudySeconds: 120,
        totalStudySeconds: 30_300,
      },
    },
    subjectBreakdown: [{ subject: 'Education', minutes: 3, lectures: 2, completed: 0 }],
    dailyTrend: [
      {
        date: '2026-12-30',
        minutes: 342,
        hubMinutes: 5,
        laptopMinutes: 335,
        mobileMinutes: 2,
        lectures: 4,
        completed: 2,
      },
    ],
    heatmap: { '2026-12-30': { minutes: 342, lectures: 4, completed: 2 } },
    lectureLogs: [
      {
        id: 'hub-1',
        studyDate: '2026-12-30',
        videoId: 'abc123',
        title: 'AI & ML Lecture 1',
        channelName: 'IITM',
        subjectName: 'AI & ML',
        playlistTitle: null,
        thumbnailUrl: null,
        minutesWatched: 5,
        secondsWatched: 300,
        durationSeconds: 1800,
        completed: true,
        startedAt: '2026-12-30T09:00:00.000Z',
        lastWatchedAt: '2026-12-30T09:30:00.000Z',
      },
    ],
    browserActivity: {
      extConnected: true,
      extLastConnectedAt: '2026-12-30T11:59:00.000Z',
      retentionDays: 30,
      summary: { totalSeconds: 20_100, studySeconds: 20_100, distractionSeconds: 0, shortsSeconds: 0, otherSeconds: 0, totalItems: 1, studyItems: 1, distractionItems: 0, shortsCount: 0, otherItems: 0 },
      topSites: [],
      dailyBreakdown: [],
      logs: [
        {
          id: 'lap-1',
          studyDate: '2026-12-30',
          sourceKind: 'browser',
          sourceBucket: 'iitm',
          classification: 'study',
          domain: 'seek.onlinedegree.iitm.ac.in',
          title: 'IITM DBMS Week 4',
          channelOrMeta: 'Chrome',
          thumbnailUrl: null,
          url: 'https://seek.onlinedegree.iitm.ac.in',
          isShort: false,
          contextBadge: 'Lecture',
          secondsWatched: 6_540,
          minutesWatched: 109,
          durationSeconds: null,
          lastWatchedAt: '2026-12-30T11:00:00.000Z',
        },
        {
          id: 'dup-mobile-should-skip',
          studyDate: '2026-12-30',
          sourceKind: 'mobile',
          sourceBucket: 'mobile_study',
          classification: 'study',
          domain: 'youtube.com',
          title: 'Mobile dup',
          channelOrMeta: 'Android',
          thumbnailUrl: null,
          url: null,
          isShort: false,
          contextBadge: null,
          secondsWatched: 120,
          minutesWatched: 2,
          durationSeconds: null,
          lastWatchedAt: '2026-12-30T10:00:00.000Z',
        },
      ],
    },
    mobileActivity: {
      connected: true,
      lastConnectedAt: '2026-12-30T11:59:00.000Z',
      retentionDays: 30,
      summary: { totalScreenSeconds: 150, studySeconds: 120, distractionSeconds: 30, callsSeconds: 0, incognitoAlerts: 1, shortsCount: 0, totalItems: 2 },
      topApps: [],
      dailyBreakdown: [],
      logs: [
        {
          id: 'mob-1',
          studyDate: '2026-12-30',
          packageName: 'com.google.android.youtube',
          appName: 'YouTube',
          category: 'Education',
          classification: 'study',
          sourceBucket: 'mobile_study',
          secondsWatched: 120,
          minutesWatched: 2,
          incognitoOpen: false,
          isShort: false,
          isCall: false,
          lastWatchedAt: '2026-12-30T11:30:00.000Z',
          title: 'Graph Algorithms Short Lecture',
        },
        {
          id: 'mob-2',
          studyDate: '2026-12-30',
          packageName: 'com.brave.browser',
          appName: 'Brave (Incognito)',
          category: 'Browser',
          classification: 'other',
          sourceBucket: 'mobile_other',
          secondsWatched: 29,
          minutesWatched: 0,
          incognitoOpen: true,
          isShort: false,
          isCall: false,
          lastWatchedAt: '2026-12-30T11:35:00.000Z',
        },
      ],
    },
    quizLogs: [],
    coding: { hasCoding: true, codolioUsername: 'afsarai', leetcodeUsername: 'afsar_ai_', githubUsername: 'afsarai', leetcode: null, github: null },
  } as unknown as MonitorViewResponse;

  await testAsync('Realistic @afsarai dashboard metrics hydrate 5h 42m / 10h (57%) and source equation matches', () => {
    const m = computeUnifiedDashboardMetrics({
      localActivityLog: { '2026-12-30': { opened: 2, completed: 1, studyMinutes: 5 } },
      localStats,
      monitorReport: realisticReport,
      todayKey: '2026-12-30',
    });
    assert.equal(m.todayTotalSeconds, 20_520);
    assert.equal(formatStudyDurationExact(m.todayTotalSeconds, m.todayTotalMinutes), '5h 42m');
    assert.equal(m.dailyGoalMinutes, 600);
    assert.equal(m.dailyGoalPercent, 57);

    const sb = buildSourceBreakdownSummary(realisticReport.kpis.sourceBreakdown!);
    assert.equal(formatWatchDuration(sb.totalStudySecs), '5h 42m');
    assert.equal(formatWatchDuration(sb.hubSecs), '5m');
    assert.equal(formatWatchDuration(sb.laptopStudySecs), '5h 35m');
    assert.equal(formatWatchDuration(sb.mobileStudySecs), '2m');
    assert.equal(sb.hubSecs + sb.laptopStudySecs + sb.mobileStudySecs, sb.totalStudySecs);
  });

  await testAsync('All-Day Activity Timeline merges Hub + Laptop + Mobile chronologically without duplicates', () => {
    const entries = buildAllDayTimeline(realisticReport);
    assert.equal(entries.length, 4); // hub-1, lap-1, mob-1, mob-2 (dup mobile skipped!)
    assert.equal(entries[0].id, 'mobile:mob-2');
    assert.equal(entries[0].isIncognito, true);
    assert.equal(entries[0].url, null); // Incognito URL MUST stay null!
    assert.equal(entries[1].id, 'mobile:mob-1');
    assert.equal(entries[2].id, 'laptop:lap-1');
    assert.equal(entries[3].id, 'hub:hub-1');

    const presence = buildCombinedPresence({
      liveStatus: realisticReport.profile.liveStatus,
      mobileState: realisticReport.profile.mobileState,
    });
    assert.equal(presence.tone, 'online');
    assert.equal(presence.text, 'Online • Laptop active • Mobile idle');
  });

  await testAsync('Fallback works cleanly when monitorReport is null (new user without monitor setup)', () => {
    const m = computeUnifiedDashboardMetrics({
      localActivityLog: { '2026-12-30': { opened: 1, completed: 0, studyMinutes: 5 } },
      localStats,
      monitorReport: null,
      todayKey: '2026-12-30',
    });
    assert.equal(m.hasMonitorData, false);
    assert.equal(m.todayTotalMinutes, 5);
    assert.equal(m.dailyGoalMinutes, 120);
    assert.equal(m.totalStudyMinutes, 168);
  });

  await testAsync('UserDashboardPage and PublicMonitorProfilePage share MonitorReportBody and use cachedHandle', () => {
    const dash = fs.readFileSync('src/pages/UserDashboardPage.tsx', 'utf8');
    const pub = fs.readFileSync('src/pages/PublicMonitorProfilePage.tsx', 'utf8');
    assert.ok(dash.includes('MonitorReportBody'), 'Dashboard must use MonitorReportBody');
    assert.ok(pub.includes('MonitorReportBody'), 'Public profile must use MonitorReportBody');
    assert.ok(dash.includes('cachedHandle'), 'Dashboard must fall back to cachedHandle when token expired');
    assert.ok(!dash.includes('if (!token) return;'), 'Dashboard must NOT abort monitor fetch when token is null (cookie fallback!)');
    assert.ok(dash.includes('dashboard-monitor-error'), 'Dashboard must show non-silent error/unlock banner');
  });

  console.log(`\nALL ${passed} PHASE 18.9 TESTS PASSED.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
