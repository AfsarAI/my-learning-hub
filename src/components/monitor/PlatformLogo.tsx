import { useEffect, useState } from 'react';
import { Globe, FileText, Terminal, Monitor, Phone, Smartphone, Home } from 'lucide-react';

export interface PlatformLogoProps {
  sourceBucket?: string | null;
  domain?: string | null;
  source?: string | null;
  appKey?: string | null;
  size?: 'sm' | 'md' | 'hero';
  difficulty?: 'Easy' | 'Medium' | 'Hard' | null;
  label?: string | null;
}

const SAFE_DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/i;
const ANDROID_PKG_RE = /^(com|org|net|in|io|app|me|co|edu|gov)\.[a-z0-9_]+\.[a-z0-9_.]+$/i;

export function isAndroidPackageName(value?: string | null): boolean {
  if (!value) return false;
  return ANDROID_PKG_RE.test(value.trim());
}

function extractSafeBareDomain(domain?: string | null): string | null {
  if (!domain) return null;
  const trimmed = domain.toLowerCase().trim();
  if (isAndroidPackageName(trimmed)) return null;
  const cleaned = trimmed
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^www\./, '')
    .replace(/^m\./, '');
  if (!SAFE_DOMAIN_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Pure deterministic brand matcher shared by UI and unit tests.
 * Always checks explicit brand tokens across domain, appKey, label, sourceBucket,
 * and source BEFORE falling back to a web favicon — never returns a web favicon
 * for Android reverse-DNS package names like `com.google.android.youtube`.
 */
export function resolvePlatformBrandKey(input: {
  sourceBucket?: string | null;
  domain?: string | null;
  source?: string | null;
  appKey?: string | null;
  label?: string | null;
}): string {
  const key = (input.sourceBucket || '').toLowerCase().trim();
  const dom = (input.domain || input.appKey || '').toLowerCase().trim();
  const lbl = (input.label || '').toLowerCase().trim();
  const src = (input.source || '').toLowerCase().trim();
  const hay = `${dom} ${lbl} ${key}`;

  if (key === 'leetcode' || hay.includes('leetcode')) return 'leetcode';
  if (key === 'gemini' || dom.includes('gemini.google') || lbl === 'gemini') return 'gemini';
  if (key === 'chatgpt' || hay.includes('chatgpt') || hay.includes('openai')) return 'chatgpt';
  if (key === 'github' || dom.includes('github.com') || dom.includes('github.android') || lbl === 'github') return 'github';
  if (key === 'iitm' || hay.includes('iitm.ac.in') || lbl.includes('iitm')) return 'iitm';
  if (dom.includes('claude.ai') || lbl === 'claude') return 'claude';
  if (hay.includes('perplexity')) return 'perplexity';
  if (dom.includes('youtube.music') || lbl === 'yt music' || lbl === 'youtube music') return 'youtube_music';
  if (
    key.startsWith('yt_') ||
    src === 'youtube_com' ||
    dom.includes('youtube') ||
    dom.includes('youtu.be') ||
    lbl === 'youtube' ||
    lbl === 'youtube short'
  ) {
    return 'youtube';
  }
  if (key === 'hub' || src === 'learning_hub' || lbl.includes('learning hub')) return 'hub';
  if (hay.includes('codeforces')) return 'codeforces';
  if (hay.includes('hackerrank')) return 'hackerrank';
  if (hay.includes('codolio')) return 'codolio';
  if (hay.includes('antigravity') || dom.includes('agy')) return 'antigravity';
  if (dom.includes('vscode') || dom === 'code') return 'vscode';
  if (dom.includes('intellij') || dom.includes('pycharm') || dom.includes('webstorm')) return 'jetbrains';
  if (key === 'desktop_dev' || dom.includes('terminal') || dom.includes('alacritty') || dom.includes('kitty')) return 'terminal';
  if (hay.includes('obsidian')) return 'obsidian';
  if (key === 'desktop_docs' || dom.includes('pdf') || dom.includes('evince') || dom.includes('papers')) return 'pdf';
  if (hay.includes('whatsapp')) return 'whatsapp';
  if (hay.includes('telegram')) return 'telegram';
  if (hay.includes('discord')) return 'discord';
  if (hay.includes('instagram')) return 'instagram';
  if (dom === 'x.com' || hay.includes('twitter')) return 'x';
  if (hay.includes('reddit')) return 'reddit';
  if (hay.includes('netflix')) return 'netflix';
  if (hay.includes('spotify')) return 'spotify';
  if (dom.includes('brave') || lbl === 'brave' || lbl === 'brave mobile') return 'brave';
  if (dom.includes('chrome') || lbl === 'chrome' || lbl === 'chrome mobile') return 'chrome';
  if (dom.includes('firefox') || lbl === 'firefox') return 'firefox';
  if (dom.includes('emmx') || dom === 'edge' || lbl === 'edge') return 'edge';
  if (dom.includes('dialer') || dom.includes('telecom') || dom.includes('incallui') || key === 'call' || dom === 'phone') return 'phone';
  if (dom.includes('meetings') || dom.includes('meet.google') || lbl === 'google meet') return 'meet';
  if (lbl === 'home screen' || dom.includes('launcher')) return 'home_screen';
  if (key === 'desktop_other' || src === 'desktop') return 'desktop_other';
  if ((key === 'mobile_other' || key === 'mobile_study' || src === 'mobile') && !extractSafeBareDomain(input.domain)) {
    return key === 'mobile_study' ? 'mobile_study' : 'mobile_other';
  }
  return extractSafeBareDomain(input.domain) ? 'favicon' : 'generic';
}

function getHeroBorder(difficulty?: 'Easy' | 'Medium' | 'Hard' | null, defaultColor?: string): string {
  if (difficulty === 'Easy') return 'border-emerald-500/45 shadow-[0_0_24px_-8px_rgba(16,185,129,0.5)]';
  if (difficulty === 'Medium') return 'border-amber-500/45 shadow-[0_0_24px_-8px_rgba(245,158,11,0.5)]';
  if (difficulty === 'Hard') return 'border-rose-500/45 shadow-[0_0_24px_-8px_rgba(244,63,94,0.5)]';
  return defaultColor || 'border-white/10';
}

export function PlatformLogo({
  sourceBucket,
  domain,
  source,
  appKey,
  size = 'sm',
  difficulty,
  label,
}: PlatformLogoProps) {
  const [faviconFailed, setFaviconFailed] = useState(false);

  const brand = resolvePlatformBrandKey({ sourceBucket, domain, source, appKey, label });
  const dom = (domain || appKey || '').toLowerCase();
  const isHero = size === 'hero';
  const iconCls = isHero ? 'h-10 w-10' : size === 'md' ? 'h-6 w-6' : 'h-5 w-5';

  useEffect(() => {
    setFaviconFailed(false);
  }, [dom]);

  let bgClass = 'bg-zinc-900 border-zinc-800';
  let tileLabel = label || '';
  let mark: React.ReactNode = null;

  if (brand === 'leetcode') {
    bgClass = `bg-[#18181b] ${getHeroBorder(difficulty, 'border-amber-500/35')}`;
    tileLabel = tileLabel || 'LeetCode';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <path
          fill="#FFA116"
          d="M13.483 0a1.374 1.374 0 0 0-.961.438L7.116 6.226l-3.854 4.126a5.266 5.266 0 0 0-1.209 2.104 5.35 5.35 0 0 0-.125.513 5.527 5.527 0 0 0 .062 2.362 5.83 5.83 0 0 0 .349 1.017 5.938 5.938 0 0 0 1.271 1.818l4.277 4.193.039.038c2.248 2.165 5.852 2.133 8.063-.074l2.396-2.392c.54-.54.54-1.414.003-1.955a1.378 1.378 0 0 0-1.951-.003l-2.396 2.392a3.021 3.021 0 0 1-4.205.038l-.02-.019-4.276-4.193c-.652-.64-.972-1.469-.948-2.263a2.68 2.68 0 0 1 .066-.523 2.545 2.545 0 0 1 .619-1.164L9.13 8.114c1.058-1.134 3.204-1.27 4.43-.278l3.501 2.831c.593.48 1.461.387 1.94-.207a1.384 1.384 0 0 0-.207-1.943l-3.5-2.831c-.8-.647-1.766-1.045-2.774-1.202l2.015-2.158A1.384 1.384 0 0 0 13.483 0z"
        />
        <path
          fill="#E5E7EB"
          d="M10.619 12.142a1.28 1.28 0 0 0-1.28 1.28c0 .706.573 1.28 1.28 1.28h9.72a1.28 1.28 0 0 0 0-2.56h-9.72z"
        />
      </svg>
    );
  } else if (brand === 'gemini') {
    bgClass = 'bg-gradient-to-br from-[#0f172a] via-[#172554] to-[#1e1b4b] border-sky-500/35';
    tileLabel = tileLabel || 'Gemini';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <defs>
          <linearGradient id="mlhGeminiGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="50%" stopColor="#A78BFA" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <path
          fill="url(#mlhGeminiGrad)"
          d="M12 2C12.35 7.45 16.55 11.65 22 12C16.55 12.35 12.35 16.55 12 22C11.65 16.55 7.45 12.35 2 12C7.45 11.65 11.65 7.45 12 2Z"
        />
      </svg>
    );
  } else if (brand === 'chatgpt') {
    bgClass = 'bg-gradient-to-br from-[#062623] to-[#0f172a] border-teal-500/35';
    tileLabel = tileLabel || 'ChatGPT';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="none" stroke="#2DD4BF" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" opacity="0.25" />
        <path d="M12 6.5a3.5 3.5 0 0 1 3.03 1.75l2.15 3.72" />
        <path d="M16.75 9.25a3.5 3.5 0 0 1 0 3.5l-2.15 3.72" />
        <path d="M15.03 15.75A3.5 3.5 0 0 1 12 17.5H7.7" />
        <path d="M12 17.5a3.5 3.5 0 0 1-3.03-1.75L6.82 12.03" />
        <path d="M7.25 14.75a3.5 3.5 0 0 1 0-3.5L9.4 7.53" />
        <path d="M8.97 8.25A3.5 3.5 0 0 1 12 6.5h4.3" />
      </svg>
    );
  } else if (brand === 'github') {
    bgClass = 'bg-[#0d1117] border-zinc-700/80';
    tileLabel = tileLabel || 'GitHub';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="#F4F4F5" aria-hidden="true">
        <path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1 .11-.78.42-1.3.76-1.6-2.66-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .5Z" />
      </svg>
    );
  } else if (brand === 'iitm') {
    bgClass = 'bg-gradient-to-br from-[#3b0a12] to-[#1e1b4b] border-amber-400/35';
    tileLabel = tileLabel || 'IITM BS';
    mark = (
      <div className="flex flex-col items-center justify-center leading-none">
        <span className={`${isHero ? 'text-xl' : 'text-[10px]'} font-black tracking-tight text-amber-300`}>
          IITM
        </span>
        {isHero && <span className="mt-1 text-[9px] font-bold tracking-widest text-indigo-200 uppercase">BS Degree</span>}
      </div>
    );
  } else if (brand === 'claude') {
    bgClass = 'bg-[#251812] border-orange-400/35';
    tileLabel = tileLabel || 'Claude';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="none" stroke="#F59E0B" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
        <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />
      </svg>
    );
  } else if (brand === 'perplexity') {
    bgClass = 'bg-[#0b1f24] border-cyan-500/35';
    tileLabel = tileLabel || 'Perplexity';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="none" stroke="#22D3EE" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v18M4 8l8 4 8-4M4 16l8-4 8 4M6 4l6 4 6-4" />
      </svg>
    );
  } else if (brand === 'youtube_music') {
    bgClass = 'bg-[#21070b] border-red-500/45';
    tileLabel = tileLabel || 'YT Music';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#FF0033" />
        <circle cx="12" cy="12" r="5.6" fill="none" stroke="#FFFFFF" strokeWidth="1.4" />
        <path d="M10.5 9.2l4.5 2.8-4.5 2.8V9.2Z" fill="#FFFFFF" />
      </svg>
    );
  } else if (brand === 'youtube') {
    bgClass = 'bg-[#1a0b0e] border-red-500/45';
    tileLabel = tileLabel || 'YouTube';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="4" fill="#EF4444" />
        <path d="M10 9l5.5 3L10 15V9Z" fill="#FFFFFF" />
      </svg>
    );
  } else if (brand === 'brave') {
    bgClass = 'bg-[#261207] border-orange-500/45';
    tileLabel = tileLabel || 'Brave';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <path fill="#FB542B" d="M12 2.5 5 5l-1 5.5 3.5 7.5L12 21.5l4.5-3.5L20 10.5 19 5l-7-2.5Z" />
        <path fill="#FFFFFF" d="M12 7.2 8.7 9.5l.8 4.2L12 16.5l2.5-2.8.8-4.2L12 7.2Z" opacity="0.92" />
      </svg>
    );
  } else if (brand === 'chrome') {
    bgClass = 'bg-[#101826] border-sky-400/40';
    tileLabel = tileLabel || 'Chrome';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#4285F4" />
        <path d="M12 2.5a9.5 9.5 0 0 1 8.23 4.75H12a4.75 4.75 0 0 0-4.11 2.38L4.2 5.2A9.47 9.47 0 0 1 12 2.5Z" fill="#EA4335" />
        <path d="M12 21.5a9.5 9.5 0 0 1-8.23-14.25l4.12 7.13A4.75 4.75 0 0 0 12 16.75h.01l-2.05 4.54c.66.14 1.34.21 2.04.21Z" fill="#34A853" />
        <path d="M20.23 7.25A9.5 9.5 0 0 1 12 21.5l-2.04-4.75H12a4.75 4.75 0 0 0 4.11-7.12l4.12-2.38Z" fill="#FBBC05" />
        <circle cx="12" cy="12" r="4.1" fill="#FFFFFF" />
        <circle cx="12" cy="12" r="3.1" fill="#4285F4" />
      </svg>
    );
  } else if (brand === 'firefox') {
    bgClass = 'bg-[#261108] border-orange-500/45';
    tileLabel = tileLabel || 'Firefox';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#FF7139" />
        <circle cx="12.5" cy="12.5" r="5" fill="#4A21A8" />
        <path d="M17.5 8.5c-1.5 2-3.5 1-4.5 2.5a3.5 3.5 0 0 0 3.5 5.5 6 6 0 0 0 1-8Z" fill="#FFCC00" opacity="0.85" />
      </svg>
    );
  } else if (brand === 'edge') {
    bgClass = 'bg-[#081d2b] border-cyan-500/40';
    tileLabel = tileLabel || 'Edge';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#0078D4" />
        <path d="M16 14.5a5 5 0 1 1-4-8c3.2 0 6.5 2 6.5 5.5H13" fill="none" stroke="#6FE3C8" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  } else if (brand === 'hub') {
    bgClass = 'bg-[#20090f] border-rose-500/40';
    tileLabel = tileLabel || 'Learning Hub';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" fill="#E11D48" />
        <path d="M10 8.5l6 3.5-6 3.5V8.5Z" fill="#FFFFFF" />
      </svg>
    );
  } else if (brand === 'codeforces') {
    bgClass = 'bg-[#141722] border-sky-500/35';
    tileLabel = tileLabel || 'Codeforces';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <rect x="4" y="10" width="4" height="10" rx="1" fill="#FACC15" />
        <rect x="10" y="5" width="4" height="15" rx="1" fill="#3B82F6" />
        <rect x="16" y="12" width="4" height="8" rx="1" fill="#EF4444" />
      </svg>
    );
  } else if (brand === 'hackerrank') {
    bgClass = 'bg-[#081f14] border-emerald-500/35';
    tileLabel = tileLabel || 'HackerRank';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="#00EA64" opacity="0.2" stroke="#00EA64" strokeWidth="1.6" />
        <path d="M9 8v8M15 8v8M9 12h6" stroke="#00EA64" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  } else if (brand === 'codolio') {
    bgClass = 'bg-[#1f1607] border-amber-500/35';
    tileLabel = tileLabel || 'Codolio';
    mark = (
      <span className={`${isHero ? 'text-xl' : 'text-xs'} font-black text-amber-400 font-mono`}>
        &lt;/&gt;
      </span>
    );
  } else if (brand === 'antigravity') {
    bgClass = 'bg-gradient-to-br from-[#0c1a2e] to-[#1e1b4b] border-blue-500/40';
    tileLabel = tileLabel || 'AntiGravity';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="none" stroke="#60A5FA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3l8 16h-4.2L12 11.2 8.2 19H4L12 3Z" />
        <circle cx="12" cy="17" r="1.5" fill="#A78BFA" stroke="none" />
      </svg>
    );
  } else if (brand === 'vscode') {
    bgClass = 'bg-[#0a1929] border-sky-500/40';
    tileLabel = tileLabel || 'VS Code';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="none" stroke="#38BDF8" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 4l4 2v12l-4 2-9-8 9-8Z" />
        <path d="M4 9l5 3-5 3V9Z" />
      </svg>
    );
  } else if (brand === 'jetbrains') {
    bgClass = 'bg-[#1a1426] border-violet-500/40';
    tileLabel = tileLabel || 'JetBrains';
    mark = (
      <span className={`${isHero ? 'text-lg' : 'text-[10px]'} font-black text-white font-mono`}>
        {dom.includes('pycharm') ? 'PC' : 'IJ'}
      </span>
    );
  } else if (brand === 'terminal') {
    bgClass = 'bg-[#0c1220] border-sky-500/35';
    tileLabel = tileLabel || 'Terminal';
    mark = <Terminal className={`${iconCls} text-sky-400`} />;
  } else if (brand === 'obsidian') {
    bgClass = 'bg-[#1a1129] border-purple-500/40';
    tileLabel = tileLabel || 'Obsidian';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <polygon points="12,2 19,8 16,22 7,19 5,9" fill="#8B5CF6" />
        <polygon points="12,2 19,8 12,13" fill="#C4B5FD" opacity="0.65" />
      </svg>
    );
  } else if (brand === 'pdf') {
    bgClass = 'bg-[#1c1026] border-violet-500/35';
    tileLabel = tileLabel || 'PDF Viewer';
    mark = <FileText className={`${iconCls} text-violet-400`} />;
  } else if (brand === 'whatsapp') {
    bgClass = 'bg-[#072917] border-emerald-500/45';
    tileLabel = tileLabel || 'WhatsApp';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <path
          fill="#25D366"
          d="M12.04 2a9.94 9.94 0 0 0-8.49 15.14L2 22l5-1.48A9.94 9.94 0 1 0 12.04 2Zm5.78 14.08c-.24.68-1.42 1.3-1.97 1.38-.51.08-1.15.11-1.85-.12a16.8 16.8 0 0 1-1.69-.62c-2.97-1.28-4.9-4.29-5.05-4.49-.15-.2-1.2-1.6-1.2-3.05 0-1.46.76-2.17 1.03-2.46.27-.29.59-.37.78-.37h.57c.18 0 .42-.07.66.5.24.59.83 2.02.9 2.17.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.03 1.12 1 2.06 1.31 2.36 1.46.29.15.46.12.63-.07.17-.2.73-.85.93-1.14.2-.29.39-.24.66-.15.27.1 1.71.81 2 .95.29.15.49.22.56.34.07.12.07.71-.17 1.39Z"
        />
      </svg>
    );
  } else if (brand === 'telegram') {
    bgClass = 'bg-[#0a1f2e] border-sky-400/40';
    tileLabel = tileLabel || 'Telegram';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <path
          fill="#26A5E4"
          d="M21.9 4.7 18.7 19.8c-.24 1.07-.87 1.33-1.76.83l-4.88-3.6-2.35 2.26c-.26.26-.48.48-.98.48l.35-4.96 9.03-8.16c.39-.35-.09-.54-.61-.2L6.34 13.48l-4.81-1.5c-1.05-.33-1.07-1.05.22-1.55L20.56 3.2c.87-.32 1.63.2 1.34 1.5Z"
        />
      </svg>
    );
  } else if (brand === 'discord') {
    bgClass = 'bg-[#17192e] border-indigo-400/40';
    tileLabel = tileLabel || 'Discord';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <path
          fill="#5865F2"
          d="M20.32 4.37A19.8 19.8 0 0 0 15.44 2.86a.07.07 0 0 0-.08.04c-.21.38-.44.87-.61 1.25a18.3 18.3 0 0 0-5.49 0 12.6 12.6 0 0 0-.62-1.25.08.08 0 0 0-.08-.04A19.7 19.7 0 0 0 3.68 4.37a.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.05 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-2a.08.08 0 0 0-.04-.1 13.1 13.1 0 0 1-1.87-.9.08.08 0 0 1-.01-.12c.13-.1.25-.2.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01c.12.1.24.2.37.29a.08.08 0 0 1 0 .13c-.6.35-1.22.64-1.87.9a.08.08 0 0 0-.04.1c.36.7.77 1.37 1.22 2a.08.08 0 0 0 .09.03 19.8 19.8 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z"
        />
      </svg>
    );
  } else if (brand === 'instagram') {
    bgClass = 'bg-gradient-to-br from-[#2d0b2d] via-[#3a1222] to-[#3b200c] border-pink-500/40';
    tileLabel = tileLabel || 'Instagram';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="none" stroke="#F472B6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="#F472B6" stroke="none" />
      </svg>
    );
  } else if (brand === 'x') {
    bgClass = 'bg-black border-zinc-700/80';
    tileLabel = tileLabel || 'X';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} fill="#FFFFFF" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117Z" />
      </svg>
    );
  } else if (brand === 'reddit') {
    bgClass = 'bg-[#2a120a] border-orange-500/40';
    tileLabel = tileLabel || 'Reddit';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#FF4500" />
        <circle cx="9.2" cy="12.2" r="1.4" fill="#FFFFFF" />
        <circle cx="14.8" cy="12.2" r="1.4" fill="#FFFFFF" />
        <path d="M9 15.8c1 .9 5 .9 6 0" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" fill="none" />
        <circle cx="17.2" cy="7.2" r="1.3" fill="#FFFFFF" />
      </svg>
    );
  } else if (brand === 'netflix') {
    bgClass = 'bg-[#1a0507] border-red-600/45';
    tileLabel = tileLabel || 'Netflix';
    mark = (
      <span className={`${isHero ? 'text-3xl' : 'text-lg'} font-black text-red-600 tracking-tighter`}>
        N
      </span>
    );
  } else if (brand === 'spotify') {
    bgClass = 'bg-[#081f12] border-emerald-500/40';
    tileLabel = tileLabel || 'Spotify';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#1DB954" />
        <path d="M7.5 9.5c3.5-1 7-.7 9.8.8M8 12.6c2.8-.8 5.7-.5 8 .7M8.8 15.5c2.2-.6 4.4-.4 6.2.5" stroke="#081f12" strokeWidth="1.7" strokeLinecap="round" fill="none" />
      </svg>
    );
  } else if (brand === 'phone') {
    bgClass = 'bg-[#07261a] border-emerald-500/45';
    tileLabel = tileLabel || 'Phone Call';
    mark = <Phone className={`${iconCls} text-emerald-400`} />;
  } else if (brand === 'meet') {
    bgClass = 'bg-[#091f24] border-teal-500/40';
    tileLabel = tileLabel || 'Google Meet';
    mark = (
      <svg viewBox="0 0 24 24" className={iconCls} aria-hidden="true">
        <rect x="3" y="6" width="13" height="12" rx="2.5" fill="#00AC47" />
        <path d="M16 10l5-3v10l-5-3Z" fill="#00832D" />
      </svg>
    );
  } else if (brand === 'home_screen') {
    bgClass = 'bg-zinc-900 border-zinc-700/70';
    tileLabel = tileLabel || 'Home Screen';
    mark = <Home className={`${iconCls} text-zinc-400`} />;
  } else if (brand === 'desktop_other') {
    bgClass = 'bg-zinc-900 border-zinc-700/70';
    tileLabel = tileLabel || 'Desktop App';
    mark = <Monitor className={`${iconCls} text-zinc-300`} />;
  } else if (brand === 'mobile_study' || brand === 'mobile_other') {
    bgClass = brand === 'mobile_study' ? 'bg-[#0a1f1b] border-emerald-500/35' : 'bg-zinc-900 border-zinc-700/70';
    tileLabel = tileLabel || 'Mobile App';
    mark = <Smartphone className={`${iconCls} ${brand === 'mobile_study' ? 'text-emerald-400' : 'text-zinc-300'}`} />;
  } else {
    const bareDomain = extractSafeBareDomain(domain);
    if (bareDomain && !faviconFailed) {
      bgClass = 'bg-zinc-900/95 border-zinc-700/70';
      tileLabel = tileLabel || bareDomain;
      mark = (
        <img
          src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(bareDomain)}&sz=64`}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
          className={`${isHero ? 'h-9 w-9' : 'h-5 w-5'} rounded-md object-contain`}
        />
      );
    } else {
      bgClass = 'bg-zinc-900 border-zinc-700/70';
      tileLabel = tileLabel || (isAndroidPackageName(domain) ? 'Mobile App' : domain || 'Browser');
      mark = isAndroidPackageName(domain)
        ? <Smartphone className={`${iconCls} text-zinc-400`} />
        : <Globe className={`${iconCls} text-zinc-400`} />;
    }
  }

  if (isHero) {
    return (
      <div
        className={`relative flex h-28 w-full md:w-44 lg:w-48 shrink-0 flex-col items-center justify-center gap-2 rounded-xl border ${bgClass}`}
      >
        {mark}
        {tileLabel && (
          <span className="max-w-[150px] truncate text-[11px] font-semibold tracking-tight text-zinc-200/90">
            {tileLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex ${size === 'md' ? 'h-12 w-12 rounded-xl' : 'h-11 w-11 rounded-xl'} shrink-0 items-center justify-center border ${bgClass}`}
      aria-hidden="true"
    >
      {mark}
    </div>
  );
}
