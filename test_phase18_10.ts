import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { MonitorViewResponse } from './src/services/monitorService';
import {
  computeUnifiedDashboardMetrics,
  formatStudyDurationExact,
  reconcileLaptopSummary,
  reconcileMobileSummary,
  resolveDashboardViewModel,
} from './src/utils/dashboardMetrics';
import {
  buildAllDayTimeline,
  buildCombinedPresence,
  buildSourceBreakdownSummary,
  formatWatchDuration,
} from './src/utils/monitorTimeline';
import type { StreakStats } from './src/utils/streaks';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

const localStats: StreakStats = {
  currentStreak: 2,
  longestStreak: 3,
  totalStudyMinutes: 168,
  studiedTodayMinutes: 5,
  activeDays: 4,
  totalCompleted: 2,
};

// Realistic 2026-12-30 snapshot matching read-only Supabase audit:
// Hub 308s (5m), Laptop Study 21651s (6h 1m), Mobile Study 179s (3m)
// Laptop Non-Study 1500s (25m = 612 distraction + 201 yt_ent + 0 shorts + 687 other/desktop_other)
// Total Laptop Active = 21651 + 1500 = 23151s (6h 26m)
const realisticReport = {
  serverNow: '2026-12-30T14:35:00.000Z',
  access: { isOwner: true, grantType: 'owner' },
  profile: {
    handle: 'afsarai',
    displayName: 'Mohd Afsar',
    avatarUrl: null,
    bio: null,
    dailyGoalMinutes: 600,
    shareLectureTitles: true,
    liveStatus: 'online',
    currentlyWatching: null,
    visibleSessions: [],
    backgroundMedia: [],
    mobileState: {
      status: 'screen_off',
      screenOn: false,
      appName: 'Screen locked',
    },
    lastActiveAt: '2026-12-30T14:34:42.756Z',
    lastSeenAt: '2026-12-30T14:35:20.131Z',
    leetcodeUsername: 'afsar_ai_',
    githubUsername: 'afsarai',
    codolioUsername: 'afsarai',
  },
  window: { range: 'today', startDate: '2026-12-30', endDate: '2026-12-30', todayKey: '2026-12-30' },
  kpis: {
    totalMinutes: 369,
    totalSeconds: 22_138, // 308 + 21651 + 179
    todayMinutes: 369,
    todaySeconds: 22_138,
    dailyGoalMinutes: 600,
    goalTargetMinutes: 600,
    goalPercent: 62,
    lecturesWatched: 4,
    lecturesCompleted: 0,
    currentStreak: 2,
    longestStreak: 3,
    studyBreakdown: {
      hubSeconds: 308,
      laptopStudySeconds: 21_651,
      mobileStudySeconds: 179,
      youtubeStudySeconds: 200,
      totalStudySeconds: 22_138,
    },
    todayStudyBreakdown: {
      hubSeconds: 308,
      laptopStudySeconds: 21_651,
      mobileStudySeconds: 179,
      totalStudySeconds: 22_138,
    },
    sourceBreakdown: {
      hubSeconds: 308,
      iitmSeconds: 6_913,
      leetcodeSeconds: 92,
      githubSeconds: 0,
      chatgptSeconds: 60,
      geminiSeconds: 11_885,
      otherAiSeconds: 0,
      codingOtherSeconds: 0,
      docsResearchSeconds: 0,
      desktopIdeSeconds: 2_480,
      desktopDevSeconds: 0,
      desktopDocsSeconds: 21,
      desktopOtherSeconds: 280,
      mobileStudySeconds: 179,
      mobileOtherSeconds: 5_240,
      ytStudySeconds: 200,
      ytEntertainmentSeconds: 201,
      ytShortsSeconds: 0,
      distractionSeconds: 612,
      otherSeconds: 687, // 407 other + 280 desktop_other
      totalStudySeconds: 22_138,
      totalTrackedSeconds: 28_878,
    },
    windowTotals: {
      hubSeconds: 10_080,
      laptopStudySeconds: 21_651,
      mobileStudySeconds: 179,
      totalStudySeconds: 31_910,
    },
  },
  subjectBreakdown: [{ subject: 'Education', minutes: 3, lectures: 2, completed: 0 }],
  dailyTrend: [
    {
      date: '2026-12-30',
      minutes: 369,
      hubMinutes: 5,
      laptopMinutes: 361,
      mobileMinutes: 3,
      lectures: 4,
      completed: 0,
    },
  ],
  heatmap: { '2026-12-30': { minutes: 369, lectures: 4, completed: 0 } },
  lectureLogs: [],
  browserActivity: {
    extConnected: true,
    extLastConnectedAt: '2026-12-30T14:35:15.837Z',
    retentionDays: 30,
    summary: {
      totalSeconds: 23_151,
      studySeconds: 21_651,
      distractionSeconds: 813, // 612 distraction + 201 yt_ent
      shortsSeconds: 0,
      otherSeconds: 687, // 407 other + 280 desktop_other
      totalItems: 39,
      studyItems: 24,
      distractionItems: 2,
      shortsCount: 2,
      otherItems: 11,
    },
    topSites: [],
    dailyBreakdown: [],
    logs: [],
  },
  mobileActivity: {
    connected: true,
    lastConnectedAt: '2026-12-30T14:34:19.965Z',
    retentionDays: 30,
    summary: {
      totalScreenSeconds: 5_419, // 179 + 5240
      studySeconds: 179,
      distractionSeconds: 2_068,
      callsSeconds: 43,
      incognitoAlerts: 2,
      shortsCount: 2,
      totalItems: 36,
    },
    topApps: [],
    dailyBreakdown: [],
    logs: [],
  },
  quizLogs: [],
  coding: {
    hasCoding: true,
    codolioUsername: 'afsarai',
    leetcodeUsername: 'afsar_ai_',
    githubUsername: 'afsarai',
    leetcode: null,
    github: null,
  },
} as unknown as MonitorViewResponse;

// 1. Non-allowlisted, Guest & no-profile gating
test('Non-allowlisted user gets pure Drive-only view model with zero monitor fetch', () => {
  const vm = resolveDashboardViewModel({
    authMode: 'authenticated',
    isMonitorAllowed: false,
    monitorHandle: null,
    monitorLoading: false,
    monitorError: null,
    monitorReport: realisticReport, // Even if a stale object existed, gating blocks it
  });
  assert.equal(vm.isMonitorEligible, false);
  assert.equal(vm.tabsVisible, false);
  assert.equal(vm.shouldFetchMonitor, false);
  assert.equal(vm.showHeaderMonitorLinks, false);
  assert.equal(vm.showDeviceGoalSubtitle, false);
  assert.equal(vm.showHubOnlyKpis, true);
  assert.equal(vm.driveSectionsAlwaysMounted, true);
  assert.equal(vm.monitorSlotState, 'hidden');

  const m = computeUnifiedDashboardMetrics({
    localActivityLog: { '2026-12-30': { opened: 2, completed: 1, studyMinutes: 5 } },
    localStats,
    monitorReport: null,
    todayKey: '2026-12-30',
  });
  assert.equal(m.hasMonitorData, false);
  assert.equal(m.todayTotalMinutes, 5);
  assert.equal(m.series14d.every((p) => p.laptopMinutes === 0 && p.mobileMinutes === 0), true);
  assert.equal(m.series14d[m.series14d.length - 1].studyMinutes, 5);
});

test('Guest user and allowlisted user without monitor profile stay strictly Drive-only', () => {
  const guestVm = resolveDashboardViewModel({
    authMode: 'guest',
    isMonitorAllowed: true,
    monitorHandle: 'afsarai',
    monitorLoading: false,
    monitorError: null,
    monitorReport: null,
  });
  assert.equal(guestVm.shouldFetchMonitor, false);
  assert.equal(guestVm.tabsVisible, false);
  assert.equal(guestVm.showHubOnlyKpis, true);

  const noProfileVm = resolveDashboardViewModel({
    authMode: 'authenticated',
    isMonitorAllowed: true,
    monitorHandle: null,
    monitorLoading: false,
    monitorError: null,
    monitorReport: null,
  });
  assert.equal(noProfileVm.shouldFetchMonitor, false);
  assert.equal(noProfileVm.tabsVisible, false);
  assert.equal(noProfileVm.showHubOnlyKpis, true);
});

// 2. Allowlisted user reconciliation & zero layout-swap flicker
test('Allowlisted user gets combined totals with exact Study Report <-> Laptop <-> Mobile reconciliation', () => {
  const vm = resolveDashboardViewModel({
    authMode: 'authenticated',
    isMonitorAllowed: true,
    monitorHandle: 'afsarai',
    monitorLoading: false,
    monitorError: null,
    monitorReport: realisticReport,
  });
  assert.equal(vm.isMonitorEligible, true);
  assert.equal(vm.tabsVisible, true);
  assert.equal(vm.shouldFetchMonitor, true);
  assert.equal(vm.showHeaderMonitorLinks, true);
  assert.equal(vm.showDeviceGoalSubtitle, true);
  assert.equal(vm.showHubOnlyKpis, false);
  assert.equal(vm.monitorSlotState, 'ready');

  const m = computeUnifiedDashboardMetrics({
    localActivityLog: { '2026-12-30': { opened: 2, completed: 1, studyMinutes: 5 } },
    localStats,
    monitorReport: realisticReport,
    todayKey: '2026-12-30',
  });
  assert.equal(m.todayHubSeconds, 308);
  assert.equal(m.todayLaptopSeconds, 21_651);
  assert.equal(m.todayMobileSeconds, 179);
  assert.equal(m.todayTotalSeconds, 22_138);
  assert.equal(formatStudyDurationExact(m.todayTotalSeconds), '6h 9m');

  const sb = buildSourceBreakdownSummary(realisticReport.kpis.sourceBreakdown!);
  const lapRec = reconcileLaptopSummary(realisticReport.browserActivity!.summary);
  const mobRec = reconcileMobileSummary(realisticReport.mobileActivity!.summary);

  // Exact Study Report <-> Laptop tab reconciliation
  assert.equal(sb.laptopStudySecs, realisticReport.kpis.studyBreakdown!.laptopStudySeconds);
  assert.equal(sb.laptopStudySecs, lapRec.studySeconds);
  assert.equal(sb.laptopNonStudySecs, lapRec.nonStudySeconds);
  assert.equal(lapRec.studySeconds + lapRec.nonStudySeconds, lapRec.totalActiveSeconds);
  assert.equal(lapRec.totalActiveSeconds, realisticReport.browserActivity!.summary.totalSeconds);
  assert.equal(formatWatchDuration(lapRec.nonStudySeconds), '25m');

  // Exact Study Report <-> Mobile tab reconciliation
  assert.equal(sb.mobileStudySecs, mobRec.studySeconds);
  assert.equal(mobRec.studySeconds + mobRec.nonStudySeconds, mobRec.totalActiveSeconds);
  assert.equal(mobRec.totalActiveSeconds, realisticReport.mobileActivity!.summary.totalScreenSeconds);

  // Zero-duplicate All-Day timeline still merges cleanly
  assert.deepEqual(buildAllDayTimeline(realisticReport), []);
});

test('Drive sections remain mounted across loading, error, and ready monitor states (no layout swap)', () => {
  for (const state of [
    { monitorLoading: true, monitorError: null, monitorReport: null, expected: 'loading' },
    { monitorLoading: false, monitorError: 'LOCKED', monitorReport: null, expected: 'error' },
    { monitorLoading: false, monitorError: null, monitorReport: realisticReport, expected: 'ready' },
  ] as const) {
    const vm = resolveDashboardViewModel({
      authMode: 'authenticated',
      isMonitorAllowed: true,
      monitorHandle: 'afsarai',
      monitorLoading: state.monitorLoading,
      monitorError: state.monitorError,
      monitorReport: state.monitorReport,
    });
    assert.equal(vm.monitorSlotState, state.expected);
    assert.equal(vm.driveSectionsAlwaysMounted, true);
  }
});

// 3. Presence contradiction fix ("Laptop active" vs "IDLE")
test('buildCombinedPresence no longer says "Laptop active" when liveStatus is online with no active laptop session', () => {
  const idlePresence = buildCombinedPresence({
    liveStatus: 'online',
    visibleSessions: [],
    currentlyWatching: null,
    mobileState: { status: 'screen_off', screenOn: false, appName: 'Screen locked' },
  });
  assert.equal(idlePresence.tone, 'away');
  assert.equal(idlePresence.text, 'Online • Laptop idle • Mobile idle');

  const activePresence = buildCombinedPresence({
    liveStatus: 'watching',
    visibleSessions: [
      {
        source: 'browser',
        videoId: '',
        title: 'IITM Portal',
        positionSeconds: 0,
        isPlaying: true,
        playbackRate: 1,
        sessionStartedAt: '2026-12-30T14:30:00.000Z',
        startedAt: '2026-12-30T14:30:00.000Z',
      },
    ],
    mobileState: { status: 'screen_off', screenOn: false },
  });
  assert.equal(activePresence.tone, 'online');
  assert.equal(activePresence.text, 'Online • Laptop active • Mobile idle');
});

// 4. Architectural separation & security static checks
test('UserDashboardPage removes live device strip/realtime, restores smooth AreaChart, and gates strictly on isMonitorAllowed', () => {
  const dash = fs.readFileSync('src/pages/UserDashboardPage.tsx', 'utf8');
  const dashMon = fs.readFileSync('src/components/dashboard/DashboardMonitorSection.tsx', 'utf8');
  const pub = fs.readFileSync('src/pages/PublicMonitorProfilePage.tsx', 'utf8');
  const authLib = fs.readFileSync('api/_lib/monitor/auth.ts', 'utf8');

  // Removed from /dashboard
  assert.ok(!dash.includes('UnifiedMultiDeviceLiveStrip'), '/dashboard must NOT render UnifiedMultiDeviceLiveStrip');
  assert.ok(!dash.includes('subscribeMonitorRealtime'), '/dashboard must NOT open Supabase Realtime WebSocket');
  assert.ok(!dash.includes('fetchMonitorLive'), '/dashboard must NOT poll action=live');
  assert.ok(!dash.includes('MonitorReportBody'), '/dashboard must NOT copy/paste MonitorReportBody');
  assert.ok(!dash.includes('Online • Laptop active'), '/dashboard must NOT render live presence pill');

  // Restored smooth AreaChart + stable Drive sections
  assert.ok(dash.includes('dashboard-14d-area-chart'), '/dashboard must render smooth AreaChart for 14-day activity');
  assert.ok(dash.includes('dashboard-drive-sections'), '/dashboard must keep Drive sections stably mounted');
  assert.ok(dash.includes('isMonitorAllowed'), '/dashboard must gate strictly on isMonitorAllowed');
  assert.ok(dashMon.includes('dashboard-daily-trend-area'), 'DashboardMonitorSection must render smooth AreaChart for Daily Study Trend');
  const monitorTl = fs.readFileSync('src/utils/monitorTimeline.ts', 'utf8');
  assert.ok(monitorTl.includes('Hub (Google Drive)'), 'buildSourceBreakdownSummary must label Hub (Google Drive)');
  assert.ok(dashMon.includes('Hub (Drive)') && dashMon.includes('Supabase'), 'DashboardMonitorSection must preserve clear Drive vs Supabase attribution');
  assert.ok(!dashMon.includes('UnifiedMultiDeviceLiveStrip'), 'DashboardMonitorSection must NOT include live device strip');

  // Public /u/:handle keeps working unchanged
  assert.ok(pub.includes('MonitorReportBody'), 'Public /u/:handle keeps MonitorReportBody');
  assert.ok(pub.includes('LiveWatchingCard'), 'Public /u/:handle keeps LiveWatchingCard');

  // Allowlist env var check & zero hardcoded personal email
  assert.ok(authLib.includes('process.env.MONITOR_ALLOWED_EMAILS'), 'Allowlist must read MONITOR_ALLOWED_EMAILS env var');
  for (const file of [
    'src/pages/UserDashboardPage.tsx',
    'src/components/dashboard/DashboardMonitorSection.tsx',
    'src/pages/PublicMonitorProfilePage.tsx',
    'src/context/MonitorContext.tsx',
    'src/utils/dashboardMetrics.ts',
    'src/utils/monitorTimeline.ts',
    'api/config.ts',
    'api/monitor.ts',
    'api/_lib/monitor/auth.ts',
  ]) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!content.toLowerCase().includes('mohammadafsar786921@gmail.com'), `Hardcoded personal email found in ${file}`);
  }
});

console.log(`\nALL ${passed} PHASE 18.10 TESTS PASSED.`);
