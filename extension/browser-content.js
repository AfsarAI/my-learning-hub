(() => {
  'use strict';

  // Strictly metadata-only helper for IITM BS Portal, LeetCode, and GitHub.
  // NEVER inspects ChatGPT/Gemini DOM, keystrokes, code editors, or private forms.
  const host = location.hostname.toLowerCase();
  let lastMetaKey = '';

  function sendMeta(meta) {
    const key = JSON.stringify(meta);
    if (key === lastMetaKey) return;
    lastMetaKey = key;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'BROWSER_CONTEXT_META',
          url: location.href,
          title: document.title,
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
    const probMatch = location.pathname.match(/^\/problems\/([a-z0-9-]+)/i);
    if (!probMatch) {
      sendMeta({ activityType: 'page', section: 'Practice' });
      return;
    }

    // Look only for the small difficulty badge text ("Easy" | "Medium" | "Hard")
    let difficulty = null;
    const diffCandidates = document.querySelectorAll(
      'div[class*="text-difficulty"], div[class*="text-olive"], div[class*="text-yellow"], div[class*="text-pink"], span[class*="text-difficulty"]'
    );
    for (const el of diffCandidates) {
      const txt = (el.textContent || '').trim();
      if (txt === 'Easy' || txt === 'Medium' || txt === 'Hard') {
        difficulty = txt;
        break;
      }
    }

    sendMeta({
      activityType: 'problem',
      difficulty,
      section: difficulty || 'Problem',
    });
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

  runExtractor();
  window.setTimeout(runExtractor, 1800);

  let lastHref = location.href;
  window.setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      window.setTimeout(runExtractor, 1000);
    }
  }, 1500);
})();
