import type { BrowserClassification, BrowserSourceBucket } from './types.js';

export interface MobileAppClassification {
  sourceBucket: BrowserSourceBucket; // 'mobile_study' | 'mobile_other'
  classification: BrowserClassification; // 'study' | 'distraction' | 'other'
  appCategory: string;
  safeLabel: string;
}

const STUDY_PACKAGES = new Map<string, { label: string; category: string }>([
  ['com.leetcode.android', { label: 'LeetCode', category: 'Coding' }],
  ['free.programming.programming', { label: 'Programming Hub', category: 'Coding' }],
  ['org.geeksforgeeks.app', { label: 'GeeksforGeeks', category: 'Coding' }],
  ['com.sololearn', { label: 'SoloLearn', category: 'Coding' }],
  ['com.ichi2.anki', { label: 'AnkiDroid', category: 'Flashcards' }],
  ['md.obsidian', { label: 'Obsidian', category: 'Notes' }],
  ['notion.id', { label: 'Notion', category: 'Notes' }],
  ['com.google.android.apps.docs', { label: 'Google Drive', category: 'Docs' }],
  ['com.google.android.apps.docs.editors.docs', { label: 'Google Docs', category: 'Docs' }],
  ['com.google.android.apps.docs.editors.sheets', { label: 'Google Sheets', category: 'Docs' }],
  ['com.google.android.apps.docs.editors.slides', { label: 'Google Slides', category: 'Docs' }],
  ['com.google.android.apps.classroom', { label: 'Google Classroom', category: 'Education' }],
  ['org.coursera.android', { label: 'Coursera', category: 'Courses' }],
  ['org.edx.mobile', { label: 'edX', category: 'Courses' }],
  ['com.udemy.android', { label: 'Udemy', category: 'Courses' }],
  ['org.khanacademy.android', { label: 'Khan Academy', category: 'Courses' }],
  ['com.amazon.kindle', { label: 'Kindle', category: 'Reading' }],
  ['com.adobe.reader', { label: 'Adobe Acrobat', category: 'PDF Reader' }],
  ['com.microsoft.office.word', { label: 'Word', category: 'Docs' }],
  ['com.microsoft.office.powerpoint', { label: 'PowerPoint', category: 'Docs' }],
  ['com.microsoft.office.onenote', { label: 'OneNote', category: 'Notes' }],
  ['com.github.android', { label: 'GitHub', category: 'Dev' }],
  ['org.wikipedia', { label: 'Wikipedia', category: 'Reference' }],
  ['com.google.android.apps.nbu.files', { label: 'Files', category: 'Reference' }],
]);

const DISTRACTION_PACKAGES = new Map<string, { label: string; category: string }>([
  ['com.instagram.android', { label: 'Instagram', category: 'Social' }],
  ['com.instagram.barcelona', { label: 'Threads', category: 'Social' }],
  ['com.facebook.katana', { label: 'Facebook', category: 'Social' }],
  ['com.facebook.orca', { label: 'Messenger', category: 'Messaging' }],
  ['com.snapchat.android', { label: 'Snapchat', category: 'Social' }],
  ['com.twitter.android', { label: 'X (Twitter)', category: 'Social' }],
  ['com.reddit.frontpage', { label: 'Reddit', category: 'Social' }],
  ['com.google.android.youtube', { label: 'YouTube', category: 'Video' }],
  ['com.google.android.apps.youtube.music', { label: 'YT Music', category: 'Music' }],
  ['com.netflix.mediaclient', { label: 'Netflix', category: 'Streaming' }],
  ['com.amazon.avod.thirdpartyclient', { label: 'Prime Video', category: 'Streaming' }],
  ['in.startv.hotstar', { label: 'JioHotstar', category: 'Streaming' }],
  ['com.jio.media.ondemand', { label: 'JioCinema', category: 'Streaming' }],
  ['com.spotify.music', { label: 'Spotify', category: 'Music' }],
  ['tv.twitch.android.app', { label: 'Twitch', category: 'Streaming' }],
  ['com.whatsapp', { label: 'WhatsApp', category: 'Messaging' }],
  ['com.whatsapp.w4b', { label: 'WhatsApp Business', category: 'Messaging' }],
  ['org.telegram.messenger', { label: 'Telegram', category: 'Messaging' }],
  ['com.discord', { label: 'Discord', category: 'Messaging' }],
  ['com.pubg.imobile', { label: 'BGMI', category: 'Gaming' }],
  ['com.dts.freefireth', { label: 'Free Fire', category: 'Gaming' }],
  ['com.activision.callofduty.shooter', { label: 'COD Mobile', category: 'Gaming' }],
  ['com.supercell.clashroyale', { label: 'Clash Royale', category: 'Gaming' }],
  ['com.supercell.clashofclans', { label: 'Clash of Clans', category: 'Gaming' }],
  ['com.roblox.client', { label: 'Roblox', category: 'Gaming' }],
  ['com.mojang.minecraftpe', { label: 'Minecraft', category: 'Gaming' }],
  ['com.zhiliaoapp.musically', { label: 'TikTok', category: 'Social' }],
  ['com.pinterest', { label: 'Pinterest', category: 'Social' }],
]);

const STUDY_NAME_RE =
  /(leetcode|geeksforgeeks|anki|obsidian|notion|coursera|nptel|swayam|iitm|khan academy|kindle|acrobat|pdf|learning hub|github|google docs|classroom)/i;

const DISTRACTION_NAME_RE =
  /(instagram|facebook|threads|snapchat|twitter|reddit|youtube|netflix|hotstar|jiocinema|spotify|twitch|whatsapp|telegram|discord|bgmi|free fire|clash|roblox|minecraft|tiktok|pinterest)/i;

const SENSITIVE_MOBILE_PATTERNS = [
  /bitwarden/i,
  /1password/i,
  /lastpass/i,
  /keepass/i,
  /dashlane/i,
  /authenticator/i,
  /phonepe/i,
  /paytm/i,
  /paisa\.user/i,
  /google\.android\.apps\.nbu\.paisa/i,
  /bhim/i,
  /cred\.club/i,
  /onlinesbi|sbi\.lotus|yono/i,
  /hdfcbank|snapwork\.hdfc/i,
  /icicibank|imobile/i,
  /axis\.mobile|axisbank/i,
  /kotak/i,
  /razorpay/i,
  /paypal/i,
];

export function isSensitiveMobilePackage(packageName?: string | null): boolean {
  const pkg = (packageName ?? '').trim().toLowerCase();
  if (!pkg) return false;
  return SENSITIVE_MOBILE_PATTERNS.some((re) => re.test(pkg));
}

export function classifyMobileApp(params: {
  packageName?: string | null;
  appName?: string | null;
  category?: string | null;
}): MobileAppClassification {
  // Include Android package name for GPay/UPI/Banking checks above
  const pkg = (params.packageName ?? '').trim().toLowerCase().slice(0, 120);
  const name = (params.appName ?? '').trim().slice(0, 80);

  if (pkg.includes('my_learning_hub') || pkg.includes('mylearninghub')) {
    return {
      sourceBucket: 'mobile_study',
      classification: 'study',
      appCategory: 'Education',
      safeLabel: name || 'My Learning Hub',
    };
  }

  if (STUDY_PACKAGES.has(pkg)) {
    const info = STUDY_PACKAGES.get(pkg)!;
    return {
      sourceBucket: 'mobile_study',
      classification: 'study',
      appCategory: info.category,
      safeLabel: name || info.label,
    };
  }

  if (DISTRACTION_PACKAGES.has(pkg)) {
    const info = DISTRACTION_PACKAGES.get(pkg)!;
    return {
      sourceBucket: 'mobile_other',
      classification: 'distraction',
      appCategory: info.category,
      safeLabel: name || info.label,
    };
  }

  if (pkg.includes('dialer') || pkg.includes('telecom') || pkg.includes('incallui') || pkg === 'com.google.android.apps.meetings') {
    return {
      sourceBucket: 'mobile_other',
      classification: 'other',
      appCategory: 'Calls',
      safeLabel: name || (pkg.includes('meetings') ? 'Google Meet' : 'Phone Call'),
    };
  }

  if (pkg === 'com.android.chrome' || pkg === 'com.brave.browser' || pkg.includes('firefox') || pkg.includes('edge')) {
    return {
      sourceBucket: 'mobile_other',
      classification: 'other',
      appCategory: 'Browser',
      safeLabel: name || (pkg.includes('brave') ? 'Brave Mobile' : 'Chrome Mobile'),
    };
  }

  if (STUDY_NAME_RE.test(name) || STUDY_NAME_RE.test(pkg)) {
    return {
      sourceBucket: 'mobile_study',
      classification: 'study',
      appCategory: params.category?.trim().slice(0, 32) || 'Study',
      safeLabel: name || pkg || 'Study App',
    };
  }

  if (DISTRACTION_NAME_RE.test(name) || DISTRACTION_NAME_RE.test(pkg)) {
    return {
      sourceBucket: 'mobile_other',
      classification: 'distraction',
      appCategory: params.category?.trim().slice(0, 32) || 'Social / Media',
      safeLabel: name || pkg || 'App',
    };
  }

  return {
    sourceBucket: 'mobile_other',
    classification: 'other',
    appCategory: params.category?.trim().slice(0, 32) || 'App',
    safeLabel: name || pkg.split('.').pop() || 'Android App',
  };
}

export interface ParsedCallState {
  active: boolean;
  type: 'voice' | 'video' | 'incoming';
  app: 'phone' | 'whatsapp' | 'meet' | 'telegram' | 'other';
  label: string;
}

/**
 * Parses strictly call-state keywords without storing caller name, number, or message body!
 */
export function classifyCallState(params: {
  packageName?: string | null;
  textHint?: string | null;
  explicitType?: string | null;
  explicitApp?: string | null;
}): ParsedCallState | null {
  const pkg = (params.packageName ?? '').toLowerCase();
  const hint = (params.textHint ?? '').toLowerCase();

  let app: ParsedCallState['app'] = 'other';
  if (params.explicitApp === 'phone' || params.explicitApp === 'whatsapp' || params.explicitApp === 'meet' || params.explicitApp === 'telegram') {
    app = params.explicitApp;
  } else if (pkg.includes('whatsapp')) {
    app = 'whatsapp';
  } else if (pkg.includes('meetings')) {
    app = 'meet';
  } else if (pkg.includes('telegram')) {
    app = 'telegram';
  } else if (pkg.includes('dialer') || pkg.includes('telecom') || pkg.includes('incallui')) {
    app = 'phone';
  }

  let type: ParsedCallState['type'] = 'voice';
  if (params.explicitType === 'video' || params.explicitType === 'voice' || params.explicitType === 'incoming') {
    type = params.explicitType;
  } else if (/\bvideo\s*call\b/.test(hint)) {
    type = 'video';
  } else if (/\bincoming\b|\bringing\b/.test(hint)) {
    type = 'incoming';
  } else if (/\bvoice\s*call\b|\bongoing\s*call\b|\bcalling\b|\bcall\b/.test(hint)) {
    type = 'voice';
  } else if (app === 'phone') {
    type = 'voice';
  } else {
    return null;
  }

  const label =
    type === 'incoming'
      ? app === 'whatsapp'
        ? 'Incoming WhatsApp Call'
        : 'Incoming Call'
      : app === 'whatsapp'
        ? type === 'video'
          ? 'WhatsApp Video Call'
          : 'WhatsApp Voice Call'
        : app === 'meet'
          ? 'Google Meet Call'
          : app === 'telegram'
            ? type === 'video'
              ? 'Telegram Video Call'
              : 'Telegram Voice Call'
            : 'Phone Call';

  return { active: true, type, app, label };
}
