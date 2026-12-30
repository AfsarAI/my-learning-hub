import type {
  BrowserActivityContextMeta,
  BrowserClassification,
  BrowserSourceBucket,
} from './types.js';

export type DesktopAction = 'track' | 'keep_alive' | 'skip';

export interface DesktopClassificationResult {
  action: DesktopAction;
  reason?: string;
  appKey: string;
  appLabel: string;
  sourceBucket: BrowserSourceBucket;
  classification: BrowserClassification;
  pageKey: string;
  safeTitle: string;
  contextMeta: BrowserActivityContextMeta;
}

const PRIVACY_SKIP_PATTERNS = [
  /bitwarden/i,
  /keepass/i,
  /1password/i,
  /lastpass/i,
  /dashlane/i,
  /seahorse/i,
  /gnome-keyring/i,
  /polkit/i,
  /pinentry/i,
  /gcr-prompter/i,
  /screensaver/i,
  /lock\s*screen/i,
  /authenticate/i,
  /incognito/i,
  /inprivate/i,
  /private\s*browsing/i,
];

const BROWSER_CLASS_PATTERNS = [
  /\bbrave\b/i,
  /\bgoogle-chrome\b/i,
  /\bchromium\b/i,
  /\bfirefox\b/i,
  /\blibrewolf\b/i,
  /\bzen\b/i,
  /\bvivaldi\b/i,
  /\bmicrosoft-edge\b/i,
  /\bopera\b/i,
  /\bthorium\b/i,
];

const IDE_APPS: Array<{ re: RegExp; key: string; label: string }> = [
  { re: /antigravity|\bagy\b/i, key: 'antigravity', label: 'AntiGravity IDE' },
  { re: /cursor/i, key: 'cursor', label: 'Cursor IDE' },
  { re: /windsurf/i, key: 'windsurf', label: 'Windsurf IDE' },
  { re: /\bcode\b|vscode|visual studio code|codium/i, key: 'vscode', label: 'VS Code' },
  { re: /intellij|jetbrains-idea/i, key: 'intellij', label: 'IntelliJ IDEA' },
  { re: /pycharm/i, key: 'pycharm', label: 'PyCharm' },
  { re: /webstorm/i, key: 'webstorm', label: 'WebStorm' },
  { re: /clion/i, key: 'clion', label: 'CLion' },
  { re: /goland/i, key: 'goland', label: 'GoLand' },
  { re: /android[- ]?studio/i, key: 'android-studio', label: 'Android Studio' },
  { re: /sublime/i, key: 'sublime', label: 'Sublime Text' },
  { re: /\bzed\b/i, key: 'zed', label: 'Zed' },
  { re: /neovim|\bnvim\b/i, key: 'neovim', label: 'Neovim' },
  { re: /\bvim\b/i, key: 'vim', label: 'Vim' },
  { re: /emacs/i, key: 'emacs', label: 'Emacs' },
];

const DEV_APPS: Array<{ re: RegExp; key: string; label: string }> = [
  { re: /gnome-terminal|ptyxis|kgx/i, key: 'terminal', label: 'Terminal' },
  { re: /alacritty/i, key: 'alacritty', label: 'Alacritty' },
  { re: /kitty/i, key: 'kitty', label: 'Kitty' },
  { re: /tilix/i, key: 'tilix', label: 'Tilix' },
  { re: /konsole/i, key: 'konsole', label: 'Konsole' },
  { re: /terminator/i, key: 'terminator', label: 'Terminator' },
  { re: /wezterm/i, key: 'wezterm', label: 'WezTerm' },
  { re: /warp/i, key: 'warp', label: 'Warp Terminal' },
  { re: /xterm/i, key: 'xterm', label: 'Terminal' },
  { re: /postman/i, key: 'postman', label: 'Postman' },
  { re: /insomnia/i, key: 'insomnia', label: 'Insomnia' },
  { re: /dbeaver/i, key: 'dbeaver', label: 'DBeaver' },
  { re: /pgadmin/i, key: 'pgadmin', label: 'pgAdmin' },
  { re: /docker/i, key: 'docker', label: 'Docker Desktop' },
  { re: /wireshark/i, key: 'wireshark', label: 'Wireshark' },
  { re: /mongodb[- ]?compass/i, key: 'compass', label: 'MongoDB Compass' },
];

const DOC_APPS: Array<{ re: RegExp; key: string; label: string }> = [
  { re: /evince/i, key: 'pdf-viewer', label: 'PDF Viewer' },
  { re: /org\.gnome\.papers|\bpapers\b/i, key: 'pdf-viewer', label: 'PDF Viewer' },
  { re: /okular/i, key: 'okular', label: 'Okular' },
  { re: /zathura/i, key: 'zathura', label: 'Zathura' },
  { re: /obsidian/i, key: 'obsidian', label: 'Obsidian' },
  { re: /notion/i, key: 'notion', label: 'Notion' },
  { re: /logseq/i, key: 'logseq', label: 'Logseq' },
  { re: /libreoffice/i, key: 'libreoffice', label: 'LibreOffice' },
  { re: /xournal/i, key: 'xournalpp', label: 'Xournal++' },
  { re: /calibre/i, key: 'calibre', label: 'Calibre' },
  { re: /foliate/i, key: 'foliate', label: 'Foliate' },
  { re: /anki/i, key: 'anki', label: 'Anki' },
];

const OTHER_APPS: Array<{ re: RegExp; key: string; label: string }> = [
  { re: /nautilus/i, key: 'files', label: 'File Manager' },
  { re: /gnome-control-center/i, key: 'settings', label: 'Settings' },
  { re: /\bvlc\b/i, key: 'vlc', label: 'VLC Player' },
  { re: /\bmpv\b|celluloid|totem/i, key: 'media-player', label: 'Media Player' },
  { re: /spotify/i, key: 'spotify', label: 'Spotify' },
  { re: /discord/i, key: 'discord', label: 'Discord' },
  { re: /slack/i, key: 'slack', label: 'Slack' },
  { re: /telegram/i, key: 'telegram', label: 'Telegram' },
];

function slugify(raw: string, maxLen = 64): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen);
}

function stripHomePaths(title: string): string {
  return title
    .replace(/\/home\/[^/\s]+/g, '~')
    .replace(/\/Users\/[^/\s]+/g, '~')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractProjectHint(appKey: string, appLabel: string, cleanTitle: string): {
  title: string;
  projectName: string | null;
} {
  if (!cleanTitle) return { title: appLabel, projectName: null };

  // Strip common IDE/app suffixes: "file.ts — my-project — Visual Studio Code"
  const parts = cleanTitle
    .split(/\s+[—–-]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (
    appKey === 'vscode' ||
    appKey === 'antigravity' ||
    appKey === 'cursor' ||
    appKey === 'windsurf' ||
    appKey === 'intellij' ||
    appKey === 'pycharm'
  ) {
    const filtered = parts.filter(
      (p) =>
        !/^(visual studio code|code|antigravity|cursor|windsurf|intellij idea|pycharm|zed|●)/i.test(
          p
        )
    );
    const cleaned = filtered.map((p) => p.replace(/^[●*•]\s*/, '')).filter(Boolean);
    if (cleaned.length >= 2) {
      const file = cleaned[0].slice(0, 60);
      const project = cleaned[cleaned.length - 1].slice(0, 60);
      return { title: `${appLabel} — ${project} (${file})`, projectName: project };
    }
    if (cleaned.length === 1) {
      const item = cleaned[0].slice(0, 80);
      return { title: `${appLabel} — ${item}`, projectName: item };
    }
  }

  // Terminal: hide raw long command args; keep folder/session label
  if (appKey === 'terminal' || appKey === 'alacritty' || appKey === 'kitty' || appKey === 'tilix') {
    const colonParts = cleanTitle.split(':');
    const dirPart = colonParts.length >= 2 ? colonParts[colonParts.length - 1].trim() : cleanTitle;
    const shortDir = dirPart.split('/').filter(Boolean).slice(-2).join('/') || 'Shell';
    return { title: `${appLabel} — ${shortDir.slice(0, 60)}`, projectName: shortDir.slice(0, 60) };
  }

  // PDFs / Obsidian / Docs
  const shortTitle = cleanTitle.slice(0, 140);
  return {
    title: shortTitle.toLowerCase().includes(appLabel.toLowerCase())
      ? shortTitle
      : `${appLabel} — ${shortTitle}`,
    projectName: parts[0]?.slice(0, 60) || null,
  };
}

export function classifyDesktopApp(params: {
  appClass?: string | null;
  appName?: string | null;
  windowTitle?: string | null;
}): DesktopClassificationResult {
  const rawClass = (params.appClass ?? '').trim().slice(0, 120);
  const rawName = (params.appName ?? '').trim().slice(0, 120);
  const rawTitle = stripHomePaths((params.windowTitle ?? '').trim().slice(0, 200));
  const combined = `${rawClass} ${rawName}`.trim();
  const fullHay = `${combined} ${rawTitle}`.trim();

  // 1. Privacy skip list (password managers, sudo dialogs, lock screens, incognito)
  if (!combined || PRIVACY_SKIP_PATTERNS.some((re) => re.test(fullHay))) {
    return {
      action: 'skip',
      reason: 'PRIVACY_OR_SYSTEM',
      appKey: 'system',
      appLabel: 'System',
      sourceBucket: 'desktop_other',
      classification: 'other',
      pageKey: 'desktop:system',
      safeTitle: '',
      contextMeta: {},
    };
  }

  // 2. Browser focus -> send keep_alive ONLY (Browser Extension owns tab/URL/YouTube tracking!)
  if (BROWSER_CLASS_PATTERNS.some((re) => re.test(combined))) {
    return {
      action: 'keep_alive',
      reason: 'BROWSER_OWNED',
      appKey: 'browser',
      appLabel: 'Browser',
      sourceBucket: 'other',
      classification: 'other',
      pageKey: 'desktop:browser',
      safeTitle: '',
      contextMeta: {},
    };
  }

  const checkGroup = (
    list: Array<{ re: RegExp; key: string; label: string }>,
    bucket: BrowserSourceBucket,
    classification: BrowserClassification,
    section: string
  ): DesktopClassificationResult | null => {
    const match = list.find((item) => item.re.test(combined));
    if (!match) return null;
    const hint = extractProjectHint(match.key, match.label, rawTitle);
    const suffix = hint.projectName ? slugify(hint.projectName, 48) : 'active';
    return {
      action: 'track',
      appKey: match.key,
      appLabel: match.label,
      sourceBucket: bucket,
      classification,
      pageKey: `desktop:${match.key}:${suffix || 'active'}`,
      safeTitle: hint.title.slice(0, 180),
      contextMeta: {
        activityType: 'app',
        appName: match.label,
        appClass: rawClass || null,
        projectName: hint.projectName,
        section,
      },
    };
  };

  return (
    checkGroup(IDE_APPS, 'desktop_ide', 'study', 'IDE / Coding') ??
    checkGroup(DEV_APPS, 'desktop_dev', 'study', 'Dev Tool / Terminal') ??
    checkGroup(DOC_APPS, 'desktop_docs', 'study', 'Docs / PDFs / Notes') ??
    checkGroup(OTHER_APPS, 'desktop_other', 'other', 'Desktop App') ?? {
      action: 'track',
      appKey: slugify(rawClass || rawName || 'app', 32) || 'desktop-app',
      appLabel: (rawName || rawClass || 'Desktop App').slice(0, 48),
      sourceBucket: 'desktop_other',
      classification: 'other',
      pageKey: `desktop:${slugify(rawClass || rawName || 'app', 32) || 'app'}:active`,
      safeTitle: rawTitle ? `${rawName || rawClass} — ${rawTitle.slice(0, 100)}` : (rawName || rawClass || 'Desktop App'),
      contextMeta: {
        activityType: 'app',
        appName: (rawName || rawClass || 'Desktop App').slice(0, 48),
        appClass: rawClass || null,
        section: 'Desktop App',
      },
    }
  );
}
