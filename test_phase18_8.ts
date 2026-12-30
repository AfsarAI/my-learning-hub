import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  computeSafeStudySecondsDelta,
  MAX_HEARTBEAT_DELTA_SEC,
  shouldCreditBrowserStudyDelta,
} from './api/_lib/monitor/playIntegrity';
import { shouldScrubBrowserForIncognito } from './api/_lib/monitor/mobileVideoResolver';
import {
  computeUnifiedDashboardMetrics,
  formatStudyDurationExact,
} from './src/utils/dashboardMetrics';
import type { MonitorViewResponse } from './src/services/monitorService';
import type { StreakStats } from './src/utils/streaks';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

// ---------------------------------------------------------------------------
// 1. Chrome Android Incognito Markers (Static source verification + logic)
// ---------------------------------------------------------------------------
const notifKt = fs.readFileSync(
  'mobile-agent/app/src/main/java/com/mylearninghub/monitor/MlhNotificationListener.kt',
  'utf8'
);
const a11yKt = fs.readFileSync(
  'mobile-agent/app/src/main/java/com/mylearninghub/monitor/MlhAccessibilityService.kt',
  'utf8'
);
const fgsKt = fs.readFileSync(
  'mobile-agent/app/src/main/java/com/mylearninghub/monitor/MonitorForegroundService.kt',
  'utf8'
);
const a11yXml = fs.readFileSync(
  'mobile-agent/app/src/main/res/xml/accessibility_service_config.xml',
  'utf8'
);

const PRIVATE_NOTIF_MARKERS = [
  'incognito',
  'incognito_tabs',
  'private tab',
  'private tabs',
  'private browsing',
  'inprivate',
  'secret mode',
  'close all incognito',
  'close all private',
];

function matchPrivateNotification(n: {
  isOngoing: boolean;
  isGroupSummary?: boolean;
  title?: string;
  titleBig?: string;
  text?: string;
  bigText?: string;
  subText?: string;
  summaryText?: string;
  textLines?: string[];
  tickerText?: string;
  channelId?: string;
  actionTitles?: string[];
}): boolean {
  // Mirrors MlhNotificationListener.isPrivateBrowserNotification:
  // MUST NOT skip non-ongoing or FLAG_GROUP_SUMMARY notifications!
  const hay = [
    n.title,
    n.titleBig,
    n.text,
    n.bigText,
    n.subText,
    n.summaryText,
    ...(n.textLines ?? []),
    n.tickerText,
    n.channelId,
    ...(n.actionTitles ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return PRIVATE_NOTIF_MARKERS.some((m) => hay.includes(m));
}

function shouldEmitBrowserUrlAfterSettle(params: {
  elapsedSinceSwitchMs: number;
  settleWindowMs?: number;
  isIncognitoNow: boolean;
}): boolean {
  const settle = params.settleWindowMs ?? 700;
  if (params.isIncognitoNow) return false;
  if (params.elapsedSinceSwitchMs < settle) return false;
  return true;
}

test('Chrome notification listener inspects actions[].title, EXTRA_BIG_TEXT, EXTRA_SUB_TEXT & group summaries', () => {
  for (const required of [
    'Notification.EXTRA_TITLE_BIG',
    'Notification.EXTRA_BIG_TEXT',
    'Notification.EXTRA_SUB_TEXT',
    'Notification.EXTRA_SUMMARY_TEXT',
    'Notification.EXTRA_TEXT_LINES',
    'notif.tickerText',
    'notif.channelId',
    'notif.actions',
    'refreshBrowserIncognitoNotifications',
  ]) {
    assert.ok(notifKt.includes(required), `Missing ${required} in MlhNotificationListener.kt`);
  }
  assert.ok(!notifKt.includes('if (LiveSignalBus.isBrowserPkg(pkg) && isOngoing)'), 'Must not gate browser check on isOngoing');

  assert.equal(
    matchPrivateNotification({
      isOngoing: false,
      isGroupSummary: true,
      title: 'Chrome',
      actionTitles: ['Close all Incognito tabs'],
    }),
    true
  );
  assert.equal(
    matchPrivateNotification({
      isOngoing: false,
      bigText: 'Tap to close all Incognito tabs',
    }),
    true
  );
  assert.equal(
    matchPrivateNotification({
      isOngoing: true,
      subText: 'Incognito mode',
    }),
    true
  );
  assert.equal(
    matchPrivateNotification({
      isOngoing: false,
      title: 'Download complete',
      text: 'notes.pdf',
    }),
    false
  );
});

test('Chrome accessibility checks location_bar_status_icon, multi-window getWindows() & popup-only menu skip', () => {
  for (const required of [
    'incognito_indicator',
    'incognito_badge',
    'incognito_icon',
    'incognito_ntp_container',
    'location_bar_status_icon',
    'tab_switcher_button',
    'stateDescription',
    'tooltipText',
    'hintText',
    'isInsidePopupMenu',
    'hasVisibleNormalBrowserToolbar',
    'windows ?: emptyList()',
    'refreshBrowserIncognitoNotifications',
  ]) {
    assert.ok(a11yKt.includes(required), `Missing ${required} in MlhAccessibilityService.kt`);
  }
  assert.ok(a11yXml.includes('flagRetrieveInteractiveWindows'), 'Missing flagRetrieveInteractiveWindows in XML');
  assert.ok(a11yXml.includes('com.chrome.canary'), 'Missing com.chrome.canary in XML');
});

test('700ms browser settle window blocks Chrome URL race condition before Incognito notification arrives', () => {
  assert.ok(fgsKt.includes('BROWSER_URL_SETTLE_MS = 700L'), 'Missing 700ms settle constant in FGS');
  assert.equal(
    shouldEmitBrowserUrlAfterSettle({ elapsedSinceSwitchMs: 350, isIncognitoNow: false }),
    false
  );
  assert.equal(
    shouldEmitBrowserUrlAfterSettle({ elapsedSinceSwitchMs: 750, isIncognitoNow: true }),
    false
  );
  assert.equal(
    shouldEmitBrowserUrlAfterSettle({ elapsedSinceSwitchMs: 750, isIncognitoNow: false }),
    true
  );
});

test('Server shouldScrubBrowserForIncognito scrubs Chrome, Chrome Canary & Brave identically', () => {
  assert.equal(
    shouldScrubBrowserForIncognito('com.android.chrome', true, ['com.android.chrome'], false),
    true
  );
  assert.equal(
    shouldScrubBrowserForIncognito('com.chrome.canary', false, ['com.chrome.canary'], false),
    true
  );
  assert.equal(
    shouldScrubBrowserForIncognito('com.android.chrome', false, [], true),
    true
  );
  assert.equal(
    shouldScrubBrowserForIncognito('com.brave.browser', true, ['com.brave.browser'], false),
    true
  );
  // Chrome Incognito open MUST NOT falsely scrub Brave normal browsing
  assert.equal(
    shouldScrubBrowserForIncognito('com.brave.browser', true, ['com.android.chrome'], false),
    false
  );
});

// ---------------------------------------------------------------------------
// 2. Strict Play-Only Study Time Enforcement
// ---------------------------------------------------------------------------
test('Paused Hub / YouTube / IITM <video> / Mobile YouTube always credit 0 study seconds', () => {
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 20,
      liveStatus: 'paused',
      isVideoOrMedia: true,
      isPlaying: false,
      mediaState: 'paused',
    }),
    0
  );
  // Even if liveStatus mistakenly says watching, isPlaying=false MUST return 0!
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 15,
      liveStatus: 'watching',
      hasVideoElement: true,
      isPlaying: false,
      mediaState: 'paused',
    }),
    0
  );
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 15,
      liveStatus: 'watching',
      isVideoOrMedia: true,
      isPlaying: true,
      mediaState: 'ended',
    }),
    0
  );
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 30,
      liveStatus: 'watching',
      isIdle: true,
      isPlaying: true,
    }),
    0
  );
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 30,
      liveStatus: 'away',
      isPlaying: true,
    }),
    0
  );
});

test('Playing video credits real elapsed seconds, caps wake spikes at 45s & clamps double-counting', () => {
  const nowMs = Date.parse('2026-12-30T12:00:30.000Z');
  // Normal 15s heartbeat after 15s wall clock
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 15,
      liveStatus: 'watching',
      isVideoOrMedia: true,
      isPlaying: true,
      mediaState: 'playing',
      lastWatchedAt: '2026-12-30T12:00:15.000Z',
      nowMs,
    }),
    15
  );
  // Laptop lid close / sleep-wake spike > 45s clamped cleanly to 45s
  assert.equal(
    MAX_HEARTBEAT_DELTA_SEC,
    45
  );
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 900,
      liveStatus: 'watching',
      isVideoOrMedia: true,
      isPlaying: true,
      lastWatchedAt: '2026-12-30T11:45:00.000Z',
      nowMs,
    }),
    45
  );
  // Double-flush < 0.5s apart credits 0s
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 15,
      liveStatus: 'watching',
      isVideoOrMedia: true,
      isPlaying: true,
      lastWatchedAt: '2026-12-30T12:00:29.700Z',
      nowMs,
    }),
    0
  );
  // Concurrent flush claiming 25s inside 10s wall span clamped to ceil(10 * 1.15) = 12s
  assert.equal(
    computeSafeStudySecondsDelta({
      rawDelta: 25,
      liveStatus: 'watching',
      isVideoOrMedia: true,
      isPlaying: true,
      lastWatchedAt: '2026-12-30T12:00:20.000Z',
      nowMs,
    }),
    12
  );
});

test('Non-video reading/coding pages respect 120s idle cutoff while video pages require isPlaying', () => {
  assert.equal(
    shouldCreditBrowserStudyDelta({ hasVideoElement: false, isPlaying: false, userIdleSec: 119 }),
    true
  );
  assert.equal(
    shouldCreditBrowserStudyDelta({ hasVideoElement: false, isPlaying: false, userIdleSec: 120 }),
    false
  );
  assert.equal(
    shouldCreditBrowserStudyDelta({ hasVideoElement: true, isPlaying: false, userIdleSec: 0 }),
    false
  );
  assert.equal(
    shouldCreditBrowserStudyDelta({ hasVideoElement: true, isPlaying: true, userIdleSec: 300 }),
    true
  );
});

// ---------------------------------------------------------------------------
// 3. Dashboard Unified Cross-Device KPIs
// ---------------------------------------------------------------------------
test('computeUnifiedDashboardMetrics matches hub + laptop + mobile without double-counting', () => {
  const localStats: StreakStats = {
    currentStreak: 2,
    longestStreak: 4,
    totalStudyMinutes: 30,
    studiedTodayMinutes: 5,
    activeDays: 3,
    totalCompleted: 12,
  };
  const mockReport = {
    serverNow: '2026-12-30T12:00:00.000Z',
    profile: {
      handle: 'afsarai',
      displayName: 'Afsar',
      avatarUrl: null,
      bio: null,
      dailyGoalMinutes: 600,
      liveStatus: 'watching',
      currentlyWatching: null,
      visibleSessions: [],
      backgroundMedia: [],
      mobileState: null,
    },
    kpis: {
      todayMinutes: 329,
      todaySeconds: 19_717, // 300 + 19320 + 97 = 19717s (~5h 29m)
      todayStudyBreakdown: {
        hubSeconds: 300,
        laptopStudySeconds: 19_320,
        mobileStudySeconds: 97,
        totalStudySeconds: 19_717,
      },
      windowTotals: {
        hubSeconds: 1_800, // 30m (matches localStats -> NO double-count!)
        laptopStudySeconds: 21_600, // 360m (6.0h)
        mobileStudySeconds: 1_800, // 30m (0.5h)
      },
      dailyGoalMinutes: 600,
      currentStreak: 5,
      longestStreak: 9,
      rangeMinutes: 329,
      rangeSeconds: 19_717,
      rangeLectures: 10,
      rangeCompleted: 3,
    },
    heatmap: {
      '2026-12-30': { minutes: 329, lectures: 10, completed: 3 },
      '2026-12-29': { minutes: 12, lectures: 2, completed: 1 },
    },
    dailyTrend: [
      {
        date: '2026-12-30',
        minutes: 329,
        hubMinutes: 5,
        laptopMinutes: 322,
        mobileMinutes: 2,
        lectures: 10,
        completed: 3,
      },
    ],
  } as unknown as MonitorViewResponse;

  const m = computeUnifiedDashboardMetrics({
    localActivityLog: {
      '2026-12-30': { opened: 2, completed: 1, studyMinutes: 5 },
      '2026-12-29': { opened: 1, completed: 0, studyMinutes: 12 },
    },
    localStats: localStats,
    monitorReport: mockReport,
    todayKey: '2026-12-30',
  });

  assert.equal(m.todayHubSeconds, 300);
  assert.equal(m.todayLaptopSeconds, 19_320);
  assert.equal(m.todayMobileSeconds, 97);
  assert.equal(m.todayTotalSeconds, 300 + 19_320 + 97);
  assert.equal(m.todayTotalMinutes, 329);
  assert.equal(m.totalHubMinutes, 30);
  assert.equal(m.totalDevicesMinutes, 390);
  assert.equal(m.totalStudyMinutes, 420); // 30 + 360 + 30 (NOT 60 + 390!)
  assert.equal(m.mergedActivityLog['2026-12-30'].studyMinutes, 329);
  assert.equal(m.mergedActivityLog['2026-12-29'].studyMinutes, 12);
  assert.equal(m.currentStreak, 5);
  assert.equal(m.longestStreak, 9);
  assert.equal(m.dailyGoalPercent, Math.min(100, Math.round((329 / 600) * 100)));
  assert.equal(formatStudyDurationExact(97), '1m 37s');
  assert.equal(formatStudyDurationExact(19_717), '5h 29m');
});

console.log(`\nALL ${passed} PHASE 18.8 TESTS PASSED.`);
