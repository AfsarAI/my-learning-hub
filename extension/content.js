(() => {
  'use strict';

  const HUB_BASE_DEFAULT = 'https://my-learning-hub-steel.vercel.app';
  const FLUSH_INTERVAL_MS = 15_000;
  const URL_CHECK_INTERVAL_MS = 1_000;
  const SEEK_THRESHOLD_SEC = 4;

  let activeVideoId = null;
  let activeIsShort = false;
  let activeUrl = null;
  let activeTitle = '';
  let activeChannel = '';
  let sessionStartedAt = null;
  let boundVideoEl = null;
  let listenersCleanup = null;
  let accumulatedSec = 0;
  let lastTickMs = null;
  let lastExpectedPos = null;
  let lastObservedTime = null;
  let lastTimeAdvanceMs = 0;
  let isBufferingOrStalled = false;
  let lastUrlSeen = location.href;
  let seekDebounceTimer = null;

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseRoute(href) {
    try {
      const u = new URL(href);
      if (u.hostname !== 'www.youtube.com' && u.hostname !== 'youtube.com') return null;
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v');
        if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
          return {
            videoId: v,
            isShort: false,
            url: `https://www.youtube.com/watch?v=${v}`,
          };
        }
      }
      const shortsMatch = u.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,20})/);
      if (shortsMatch) {
        return {
          videoId: shortsMatch[1],
          isShort: true,
          url: `https://www.youtube.com/shorts/${shortsMatch[1]}`,
        };
      }
    } catch {
      // Ignore invalid URLs
    }
    return null;
  }

  function cleanTitle(raw) {
    if (!raw) return '';
    return raw
      .replace(/^\(\d+\)\s*/, '')
      .replace(/\s*-\s*YouTube$/i, '')
      .trim()
      .slice(0, 240);
  }

  function extractMetadata(isShort) {
    let title = '';
    let channel = '';

    if (isShort) {
      const activeReel = document.querySelector('ytd-reel-video-renderer[is-active]');
      if (activeReel) {
        const tEl =
          activeReel.querySelector('yt-shorts-video-title-view-model h2') ||
          activeReel.querySelector('h2.title') ||
          activeReel.querySelector('#overlay h2');
        title = cleanTitle(tEl?.textContent || '');
        const cEl =
          activeReel.querySelector('ytd-channel-name a') ||
          activeReel.querySelector('#channel-name a');
        channel = (cEl?.textContent || '').trim().slice(0, 120);
      }
    } else {
      const tEl =
        document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ||
        document.querySelector('ytd-watch-metadata h1') ||
        document.querySelector('h1.title');
      title = cleanTitle(tEl?.textContent || '');
      const cEl =
        document.querySelector('ytd-watch-metadata ytd-channel-name a') ||
        document.querySelector('#owner #channel-name a') ||
        document.querySelector('ytd-video-owner-renderer ytd-channel-name a');
      channel = (cEl?.textContent || '').trim().slice(0, 120);
    }

    if (!title) {
      title = cleanTitle(document.title) || (isShort ? 'YouTube Short' : 'YouTube Video');
    }

    return { title, channel };
  }

  function findActiveVideoElement(isShort) {
    if (isShort) {
      const activeReelVideo = document.querySelector('ytd-reel-video-renderer[is-active] video');
      if (activeReelVideo) return activeReelVideo;
    }
    const candidates = Array.from(document.querySelectorAll('video'));
    if (candidates.length === 0) return null;
    const playing = candidates.find((v) => !v.paused && !v.ended && v.readyState >= 2);
    if (playing) return playing;
    const main = document.querySelector('#movie_player video, ytd-player video');
    return main || candidates[0];
  }

  function isVideoActivelyAdvancing(v, nowMs) {
    if (!v || v.paused || v.ended || v.readyState < 2 || isBufferingOrStalled) {
      return false;
    }
    const cur = Number.isFinite(v.currentTime) ? v.currentTime : 0;
    if (lastObservedTime === null) {
      lastObservedTime = cur;
      lastTimeAdvanceMs = nowMs;
      return false;
    }
    if (cur > lastObservedTime + 0.04) {
      lastObservedTime = cur;
      lastTimeAdvanceMs = nowMs;
      return true;
    }
    if (cur < lastObservedTime - 0.5) {
      // User scrubbed backward: re-baseline without counting a jump
      lastObservedTime = cur;
      lastTimeAdvanceMs = nowMs;
      return false;
    }
    // Brief grace only for < 1.5s jitter between 1s ticks
    return nowMs - lastTimeAdvanceMs <= 1_500;
  }

  function accumulateActiveTime() {
    if (lastTickMs === null) return;
    const now = Date.now();
    const isActivelyPlaying =
      document.visibilityState === 'visible' && isVideoActivelyAdvancing(boundVideoEl, now);
    if (isActivelyPlaying) {
      const dtSec = Math.max(0, Math.min(15, (now - lastTickMs) / 1000));
      accumulatedSec = Math.min(45, accumulatedSec + dtSec);
    }
    lastTickMs = now;
  }

  function sendToBackground(payload) {
    try {
      chrome.runtime.sendMessage({ type: 'EXT_HEARTBEAT', payload }, () => {
        // Silence unchecked lastError if service worker wakes or page unloads
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore invalidated extension context after reload/update
    }
  }

  function flushHeartbeat(statusOverride, opts = {}) {
    if (!activeVideoId) return;
    accumulateActiveTime();

    const meta = extractMetadata(activeIsShort);
    if (meta.title) activeTitle = meta.title;
    if (meta.channel) activeChannel = meta.channel;

    const secondsDelta = Math.min(45, Math.round(accumulatedSec));
    if (!opts.keepDelta) {
      accumulatedSec = Math.max(0, accumulatedSec - secondsDelta);
    }

    const pos =
      boundVideoEl && Number.isFinite(boundVideoEl.currentTime)
        ? Math.max(0, Math.round(boundVideoEl.currentTime * 10) / 10)
        : 0;
    const dur =
      boundVideoEl && Number.isFinite(boundVideoEl.duration) && boundVideoEl.duration > 0
        ? Math.round(boundVideoEl.duration)
        : null;
    const rate =
      boundVideoEl && Number.isFinite(boundVideoEl.playbackRate)
        ? boundVideoEl.playbackRate
        : 1;
    const isPlaying =
      statusOverride === 'watching' ||
      (!statusOverride &&
        Boolean(boundVideoEl && !boundVideoEl.paused && !boundVideoEl.ended && boundVideoEl.readyState >= 2 && !isBufferingOrStalled));
    const liveStatus = statusOverride || (isPlaying ? 'watching' : 'paused');

    lastExpectedPos = pos;

    // On transition to paused/offline, flush strictly verified pre-pause playing time separately
    // so the paused heartbeat ALWAYS carries secondsDelta: 0 & isPlaying: false!
    if (liveStatus !== 'watching' && secondsDelta > 0) {
      sendToBackground({
        liveStatus: 'watching',
        flushOnly: true,
        videoId: activeVideoId,
        title: activeTitle || (activeIsShort ? 'YouTube Short' : 'YouTube Video'),
        channelName: activeChannel || null,
        url: activeUrl,
        isShort: activeIsShort,
        positionSeconds: pos,
        durationSeconds: dur,
        isPlaying: true,
        mediaState: 'playing',
        hasVideoElement: true,
        playbackRate: rate,
        secondsDelta,
        studyDate: getLocalDateKey(),
        tzOffset: new Date().getTimezoneOffset(),
        sessionStartedAt: sessionStartedAt || new Date().toISOString(),
      });
    }

    sendToBackground({
      liveStatus,
      videoId: activeVideoId,
      title: activeTitle || (activeIsShort ? 'YouTube Short' : 'YouTube Video'),
      channelName: activeChannel || null,
      url: activeUrl,
      isShort: activeIsShort,
      positionSeconds: pos,
      durationSeconds: dur,
      isPlaying: liveStatus === 'watching',
      mediaState: liveStatus === 'watching' ? 'playing' : 'paused',
      hasVideoElement: true,
      playbackRate: rate,
      secondsDelta: liveStatus === 'watching' ? secondsDelta : 0,
      studyDate: getLocalDateKey(),
      tzOffset: new Date().getTimezoneOffset(),
      sessionStartedAt: sessionStartedAt || new Date().toISOString(),
      ...(opts.ifVideoIdMatches ? { ifVideoIdMatches: true } : {}),
    });
  }

  function clearVideoBindings() {
    if (listenersCleanup) {
      listenersCleanup();
      listenersCleanup = null;
    }
    boundVideoEl = null;
    lastTickMs = null;
    lastExpectedPos = null;
    lastObservedTime = null;
    lastTimeAdvanceMs = 0;
    isBufferingOrStalled = false;
  }

  function bindVideoElement(videoEl) {
    if (!videoEl || videoEl === boundVideoEl) return;
    clearVideoBindings();
    boundVideoEl = videoEl;
    lastTickMs = Date.now();
    const initCur = Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
    lastExpectedPos = initCur;
    lastObservedTime = initCur;
    lastTimeAdvanceMs = Date.now();
    isBufferingOrStalled = false;

    const onPlay = () => {
      isBufferingOrStalled = false;
      lastTickMs = Date.now();
      lastObservedTime = Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
      lastTimeAdvanceMs = Date.now();
      flushHeartbeat('watching');
    };
    const onPlaying = () => {
      isBufferingOrStalled = false;
      lastTickMs = Date.now();
    };
    const onWaiting = () => {
      isBufferingOrStalled = true;
    };
    const onPause = () => {
      isBufferingOrStalled = false;
      flushHeartbeat('paused');
    };
    const onEnded = () => {
      isBufferingOrStalled = false;
      flushHeartbeat('paused');
    };
    const onRateChange = () => {
      flushHeartbeat(videoEl.paused || videoEl.ended ? 'paused' : 'watching');
    };
    const onSeeked = () => {
      const cur = Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
      lastObservedTime = cur;
      lastTimeAdvanceMs = Date.now();
      if (lastExpectedPos !== null && Math.abs(cur - lastExpectedPos) <= SEEK_THRESHOLD_SEC) {
        return;
      }
      if (seekDebounceTimer) window.clearTimeout(seekDebounceTimer);
      seekDebounceTimer = window.setTimeout(() => {
        flushHeartbeat(videoEl.paused || videoEl.ended ? 'paused' : 'watching');
      }, 600);
    };

    videoEl.addEventListener('play', onPlay);
    videoEl.addEventListener('playing', onPlaying);
    videoEl.addEventListener('waiting', onWaiting);
    videoEl.addEventListener('stalled', onWaiting);
    videoEl.addEventListener('pause', onPause);
    videoEl.addEventListener('ended', onEnded);
    videoEl.addEventListener('ratechange', onRateChange);
    videoEl.addEventListener('seeked', onSeeked);

    listenersCleanup = () => {
      videoEl.removeEventListener('play', onPlay);
      videoEl.removeEventListener('playing', onPlaying);
      videoEl.removeEventListener('waiting', onWaiting);
      videoEl.removeEventListener('stalled', onWaiting);
      videoEl.removeEventListener('pause', onPause);
      videoEl.removeEventListener('ended', onEnded);
      videoEl.removeEventListener('ratechange', onRateChange);
      videoEl.removeEventListener('seeked', onSeeked);
      if (seekDebounceTimer) {
        window.clearTimeout(seekDebounceTimer);
        seekDebounceTimer = null;
      }
    };
  }

  function injectOpenInHubButton(videoId, isShort) {
    const existing = document.getElementById('mlh-open-btn');
    if (isShort || !videoId) {
      if (existing) existing.remove();
      return;
    }

    const targetHref = `${HUB_BASE_DEFAULT}/watch/external-video/${encodeURIComponent(videoId)}`;
    if (existing) {
      existing.setAttribute('href', targetHref);
      return;
    }

    const host =
      document.querySelector('ytd-watch-metadata #top-level-buttons-computed') ||
      document.querySelector('#actions #top-level-buttons-computed') ||
      document.querySelector('ytd-watch-metadata #actions-inner');
    if (!host) return;

    const btn = document.createElement('a');
    btn.id = 'mlh-open-btn';
    btn.href = targetHref;
    btn.target = '_blank';
    btn.rel = 'noopener noreferrer';
    btn.textContent = 'Open in My Learning Hub';
    btn.title = 'Open this lecture in your distraction-free My Learning Hub player';
    btn.style.cssText = [
      'display:inline-flex',
      'align-items:center',
      'gap:6px',
      'margin-left:8px',
      'padding:0 14px',
      'height:36px',
      'border-radius:18px',
      'background:rgba(225,29,72,0.14)',
      'border:1px solid rgba(225,29,72,0.4)',
      'color:#fb7185',
      'font-size:12px',
      'font-weight:600',
      'font-family:Roboto,Arial,sans-serif',
      'text-decoration:none',
      'white-space:nowrap',
      'vertical-align:middle',
      'cursor:pointer',
    ].join(';');

    host.appendChild(btn);
  }

  function syncRoute() {
    const route = parseRoute(location.href);
    if (!route) {
      if (activeVideoId) {
        flushHeartbeat('offline', { ifVideoIdMatches: true });
      }
      activeVideoId = null;
      activeIsShort = false;
      activeUrl = null;
      activeTitle = '';
      activeChannel = '';
      sessionStartedAt = null;
      accumulatedSec = 0;
      clearVideoBindings();
      injectOpenInHubButton(null, true);
      return;
    }

    const switched = route.videoId !== activeVideoId || route.isShort !== activeIsShort;
    if (switched) {
      if (activeVideoId) {
        flushHeartbeat('offline', { ifVideoIdMatches: true });
      }
      activeVideoId = route.videoId;
      activeIsShort = route.isShort;
      activeUrl = route.url;
      const meta = extractMetadata(route.isShort);
      activeTitle = meta.title;
      activeChannel = meta.channel;
      sessionStartedAt = new Date().toISOString();
      accumulatedSec = 0;
      clearVideoBindings();

      // Bind video element & send initial heartbeat slightly after SPA metadata settles
      window.setTimeout(() => {
        if (activeVideoId !== route.videoId) return;
        const vEl = findActiveVideoElement(route.isShort);
        if (vEl) bindVideoElement(vEl);
        injectOpenInHubButton(route.videoId, route.isShort);
        const status = vEl && !vEl.paused && !vEl.ended ? 'watching' : 'paused';
        flushHeartbeat(status);
      }, 900);
    } else {
      const vEl = findActiveVideoElement(route.isShort);
      if (vEl && vEl !== boundVideoEl) {
        bindVideoElement(vEl);
      }
      injectOpenInHubButton(route.videoId, route.isShort);
    }
  }

  // Lightweight SPA navigation detection (no full-document MutationObserver!)
  window.addEventListener('yt-navigate-finish', () => {
    lastUrlSeen = location.href;
    syncRoute();
  });
  window.addEventListener('popstate', () => {
    lastUrlSeen = location.href;
    syncRoute();
  });
  window.addEventListener('pagehide', () => {
    if (activeVideoId) {
      flushHeartbeat('offline', { ifVideoIdMatches: true });
    }
  });
  document.addEventListener('visibilitychange', () => {
    accumulateActiveTime();
    if (document.visibilityState === 'visible' && activeVideoId) {
      lastTickMs = Date.now();
    }
  });

  // 1-second lightweight URL/binding check + active-time accumulator
  window.setInterval(() => {
    if (location.href !== lastUrlSeen) {
      lastUrlSeen = location.href;
      syncRoute();
      return;
    }
    if (!activeVideoId) return;
    accumulateActiveTime();
    if (!boundVideoEl || !document.contains(boundVideoEl)) {
      const vEl = findActiveVideoElement(activeIsShort);
      if (vEl) bindVideoElement(vEl);
    }
    if (!activeIsShort && !document.getElementById('mlh-open-btn')) {
      injectOpenInHubButton(activeVideoId, false);
    }
  }, URL_CHECK_INTERVAL_MS);

  // 20-second periodic watch-time flush while playing
  window.setInterval(() => {
    if (!activeVideoId) return;
    if (boundVideoEl && !boundVideoEl.paused && !boundVideoEl.ended && document.visibilityState === 'visible') {
      flushHeartbeat('watching');
    }
  }, FLUSH_INTERVAL_MS);

  // Initial check
  syncRoute();
})();
