(() => {
  'use strict';

  // Strictly metadata-only helper for IITM BS Portal, LeetCode, GitHub, and LMS <video> state.
  // NEVER inspects ChatGPT/Gemini DOM, keystrokes, code editors, or private forms.
  const host = location.hostname.toLowerCase();
  let lastMetaKey = '';
  let lastUserActivityMs = Date.now();
  let lastMediaSentSig = '';
  let lastVideoCheckTimeMap = new WeakMap();
  const boundVideos = new WeakSet();

  const markActivity = () => {
    lastUserActivityMs = Date.now();
  };
  for (const evtName of ['mousemove', 'keydown', 'scroll', 'pointerdown', 'wheel']) {
    window.addEventListener(evtName, markActivity, { passive: true, capture: true });
  }

  function inspectPageMedia() {
    const videos = Array.from(document.querySelectorAll('video'));
    const hasVideoElement = videos.length > 0;
    const now = Date.now();
    let isPlaying = false;

    for (const v of videos) {
      if (!boundVideos.has(v)) {
        boundVideos.add(v);
        v.addEventListener('play', () => pushMediaState(true));
        v.addEventListener('playing', () => pushMediaState(true));
        v.addEventListener('pause', () => pushMediaState(true));
        v.addEventListener('ended', () => pushMediaState(true));
        v.addEventListener('waiting', () => pushMediaState(true));
        v.addEventListener('stalled', () => pushMediaState(true));
      }
      if (!v.paused && !v.ended && v.readyState >= 2) {
        const cur = Number.isFinite(v.currentTime) ? v.currentTime : 0;
        const prev = lastVideoCheckTimeMap.get(v);
        if (prev && cur > prev.time + 0.04) {
          isPlaying = true;
        } else if (prev && now - prev.at <= 1_500 && cur >= prev.time) {
          isPlaying = prev.advancing;
        }
        lastVideoCheckTimeMap.set(v, { time: cur, at: now, advancing: !prev || cur > prev.time + 0.04 || (now - prev.at <= 1_500 && prev.advancing) });
      } else {
        lastVideoCheckTimeMap.set(v, { time: Number.isFinite(v.currentTime) ? v.currentTime : 0, at: now, advancing: false });
      }
    }

    const userIdleSec = Math.max(0, Math.round((now - lastUserActivityMs) / 1000));
    const mediaState = hasVideoElement ? (isPlaying ? 'playing' : 'paused') : 'none';
    return { hasVideoElement, isPlaying, mediaState, userIdleSec, lastActivityAtMs: lastUserActivityMs };
  }

  function pushMediaState(force = false) {
    const info = inspectPageMedia();
    const isIdle = !info.hasVideoElement && info.userIdleSec >= 120;
    const sig = `${info.hasVideoElement ? 1 : 0}:${info.isPlaying ? 1 : 0}:${info.mediaState}:${isIdle ? 1 : 0}`;
    if (!force && sig === lastMediaSentSig) return;
    lastMediaSentSig = sig;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'BROWSER_MEDIA_STATE',
          url: location.href,
          payload: info,
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      // Ignore invalidated extension context after reload
    }
  }

  function sendMeta(meta, titleOverride) {
    const title = (titleOverride || document.title || '').trim().slice(0, 200);
    const key = JSON.stringify({ meta, title, href: location.href });
    if (key === lastMetaKey) return;
    lastMetaKey = key;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'BROWSER_CONTEXT_META',
          url: location.href,
          title,
          contextMeta: meta,
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      // Ignore invalidated extension context after reload
    }
  }

  function titleCaseSlug(slug) {
    return slug
      .split('-')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  function extractIitmMeta() {
    const hay = `${location.pathname} ${document.title}`.toLowerCase();
    let activityType = 'page';
    let section = 'Course Page';

    const hasYtEmbed = Boolean(
      document.querySelector('iframe[src*="youtube.com/embed/"], iframe[src*="youtube-nocookie.com/embed/"]')
    );
    if (hasYtEmbed || /\blecture|video|recitation\b/.test(hay)) {
      activityType = 'lecture';
      section = 'Lecture';
    } else if (/\bgraded\s*assignment|\bga-\d+|assignment\b/.test(hay)) {
      activityType = 'assignment';
      section = hay.includes('practice') ? 'Practice Assignment' : 'Graded Assignment';
    } else if (/\bquiz|mock\b/.test(hay)) {
      activityType = 'quiz';
      section = 'Quiz';
    } else if (host.includes('discourse')) {
      section = 'Discourse Forum';
    }

    const headingEl =
      document.querySelector('h1, .course-title, .gcb-course-title, [data-testid="course-title"]') ||
      document.querySelector('h2');
    const courseName = (headingEl?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120) || null;

    sendMeta({ activityType, section, courseName });
  }

  function extractLeetCodeMeta() {
    const probMatch = location.pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?/i);
    if (!probMatch) {
      const contestMatch = location.pathname.match(/^\/contest\/([a-z0-9-]+)/i);
      if (contestMatch) {
        sendMeta({ activityType: 'quiz', section: 'Contest' });
        return;
      }
      sendMeta({ activityType: 'page', section: 'Practice' });
      return;
    }

    const slug = probMatch[1].toLowerCase();
    const subSeg = (probMatch[2] || '').toLowerCase();
    let section = 'Description';
    if (subSeg === 'editorial') section = 'Editorial';
    else if (subSeg === 'solutions' || subSeg === 'solution') section = 'Solutions';
    else if (subSeg === 'submissions') section = 'Submissions';
    else if (subSeg === 'discuss') section = 'Discuss';
    else if (subSeg === 'testcase') section = 'Testcase';

    // Extract clean problem title (e.g., "2053. Kth Distinct String in an Array")
    let title = '';
    const titleEl =
      document.querySelector(`a[href^="/problems/${slug}"]`) ||
      document.querySelector('[data-cy="question-title"]') ||
      document.querySelector('div.text-title-large a, div.text-title-large');
    if (titleEl) {
      title = (titleEl.textContent || '').trim().replace(/\s+/g, ' ');
    }
    if (!title || title.length < 2) {
      title = (document.title || '').replace(/\s*-\s*LeetCode$/i, '').trim() || titleCaseSlug(slug);
    }

    // Resilient difficulty detection across LeetCode DOM variants
    let difficulty = null;
    const diffCandidates = document.querySelectorAll(
      'div[class*="text-difficulty"], span[class*="text-difficulty"], div[class*="text-olive"], div[class*="text-yellow"], div[class*="text-pink"], div[class*="rounded-full"], span[class*="rounded-full"]'
    );
    for (const el of diffCandidates) {
      if (el.children.length > 0) continue;
      const txt = (el.textContent || '').trim();
      if (txt === 'Easy' || txt === 'Medium' || txt === 'Hard') {
        difficulty = txt;
        break;
      }
    }

    sendMeta(
      {
        activityType: 'problem',
        difficulty,
        section,
      },
      title
    );
  }

  function extractGitHubMeta() {
    const parts = location.pathname.split('/').filter(Boolean);
    const reserved = new Set([
      'settings', 'notifications', 'explore', 'topics', 'trending',
      'marketplace', 'pulls', 'issues', 'search', 'stars', 'new',
      'login', 'signup', 'orgs', 'dashboard',
    ]);
    if (parts.length < 2 || reserved.has(parts[0].toLowerCase())) {
      sendMeta({ activityType: 'page', section: 'GitHub' });
      return;
    }
    const repo = `${parts[0]}/${parts[1]}`.slice(0, 120);
    const seg = (parts[2] || '').toLowerCase();
    let section = 'Code';
    if (seg === 'pull' || seg === 'pulls') section = 'Pull Requests';
    else if (seg === 'issues') section = 'Issues';
    else if (seg === 'actions') section = 'Actions';
    else if (seg === 'commits' || seg === 'commit') section = 'Commits';
    else if (seg === 'discussions') section = 'Discussions';

    sendMeta({ activityType: 'repo', repo, section });
  }

  function runExtractor() {
    if (host.endsWith('onlinedegree.iitm.ac.in') || host.endsWith('study.iitm.ac.in')) {
      extractIitmMeta();
    } else if (host.endsWith('leetcode.com')) {
      extractLeetCodeMeta();
    } else if (host.endsWith('github.com')) {
      extractGitHubMeta();
    }
  }

  function onRouteChange() {
    window.setTimeout(runExtractor, 350);
    window.setTimeout(runExtractor, 1400);
  }

  // Hook SPA History API so switching problems inside LeetCode updates immediately!
  try {
    const origPush = history.pushState;
    const origReplace = history.replaceState;
    history.pushState = function (...args) {
      const ret = origPush.apply(this, args);
      onRouteChange();
      return ret;
    };
    history.replaceState = function (...args) {
      const ret = origReplace.apply(this, args);
      onRouteChange();
      return ret;
    };
  } catch {
    // Ignore read-only history edge cases
  }
  window.addEventListener('popstate', onRouteChange);

  runExtractor();
  pushMediaState(true);
  window.setTimeout(runExtractor, 1500);
  window.setTimeout(() => pushMediaState(true), 1200);

  let lastHref = location.href;
  window.setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      onRouteChange();
      pushMediaState(true);
      return;
    }
    pushMediaState(false);
  }, 1000);
})();
