(() => {
  'use strict';

  // Strictly dormant everywhere except YouTube embeds inside IITM BS Portal!
  const ref = (document.referrer || '').toLowerCase();
  if (!ref.includes('onlinedegree.iitm.ac.in') && !ref.includes('study.iitm.ac.in')) {
    return;
  }

  const embedMatch = location.pathname.match(/^\/embed\/([a-zA-Z0-9_-]{6,20})/);
  const videoId = embedMatch ? embedMatch[1] : null;
  if (!videoId) return;

  let boundVideo = null;
  let cleanup = null;
  let lastTime = null;
  let lastAdvanceMs = 0;
  let lastSentPlaying = null;
  let lastSentTickMs = 0;
  let isBuffering = false;

  function sendState(isPlayingOverride) {
    const v = boundVideo;
    const isPlaying =
      typeof isPlayingOverride === 'boolean'
        ? isPlayingOverride
        : Boolean(v && !v.paused && !v.ended && v.readyState >= 2 && !isBuffering);
    const pos = v && Number.isFinite(v.currentTime) ? Math.max(0, Math.round(v.currentTime * 10) / 10) : 0;
    const dur = v && Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration) : null;
    const rate = v && Number.isFinite(v.playbackRate) ? v.playbackRate : 1;
    lastSentPlaying = isPlaying;
    lastSentTickMs = Date.now();

    try {
      chrome.runtime.sendMessage(
        {
          type: 'IITM_IFRAME_VIDEO_STATE',
          payload: {
            videoId,
            positionSeconds: pos,
            durationSeconds: dur,
            isPlaying,
            hasVideoElement: true,
            mediaState: isPlaying ? 'playing' : 'paused',
            playbackRate: rate,
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          },
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      // Ignore invalidated extension context
    }
  }

  function bindVideo(v) {
    if (!v || v === boundVideo) return;
    if (cleanup) cleanup();
    boundVideo = v;
    lastTime = Number.isFinite(v.currentTime) ? v.currentTime : 0;
    lastAdvanceMs = Date.now();
    isBuffering = false;

    const onPlay = () => {
      isBuffering = false;
      lastTime = Number.isFinite(v.currentTime) ? v.currentTime : 0;
      lastAdvanceMs = Date.now();
      sendState(true);
    };
    const onPlaying = () => {
      isBuffering = false;
      sendState(true);
    };
    const onWaiting = () => {
      isBuffering = true;
      sendState(false);
    };
    const onPause = () => {
      isBuffering = false;
      sendState(false);
    };
    const onEnded = () => {
      isBuffering = false;
      sendState(false);
    };
    const onSeeked = () => {
      lastTime = Number.isFinite(v.currentTime) ? v.currentTime : 0;
      lastAdvanceMs = Date.now();
      sendState(!v.paused && !v.ended && v.readyState >= 2 && !isBuffering);
    };
    const onRate = () => sendState(!v.paused && !v.ended && v.readyState >= 2 && !isBuffering);

    v.addEventListener('play', onPlay);
    v.addEventListener('playing', onPlaying);
    v.addEventListener('waiting', onWaiting);
    v.addEventListener('stalled', onWaiting);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onEnded);
    v.addEventListener('seeked', onSeeked);
    v.addEventListener('ratechange', onRate);

    cleanup = () => {
      v.removeEventListener('play', onPlay);
      v.removeEventListener('playing', onPlaying);
      v.removeEventListener('waiting', onWaiting);
      v.removeEventListener('stalled', onWaiting);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('seeked', onSeeked);
      v.removeEventListener('ratechange', onRate);
    };
  }

  function check() {
    const v = document.querySelector('video');
    if (v) bindVideo(v);
  }

  check();
  // Send initial paused state so backend immediately marks IITM lecture PAUSED (0s) until Play!
  if (boundVideo && !boundVideo.paused && !boundVideo.ended) {
    sendState(true);
  } else {
    sendState(false);
  }
  window.setInterval(() => {
    check();
    if (!boundVideo) return;
    const now = Date.now();
    const cur = Number.isFinite(boundVideo.currentTime) ? boundVideo.currentTime : 0;
    const advancing =
      !boundVideo.paused &&
      !boundVideo.ended &&
      boundVideo.readyState >= 2 &&
      !isBuffering &&
      (lastTime === null || cur > lastTime + 0.04 || now - lastAdvanceMs <= 1_500);
    if (lastTime === null || cur > lastTime + 0.04 || cur < lastTime - 0.5) {
      lastTime = cur;
      lastAdvanceMs = now;
    }
    if (lastSentPlaying !== advancing || (advancing && now - lastSentTickMs >= 12_000)) {
      sendState(advancing);
    }
  }, 1_000);
  window.addEventListener('pagehide', () => sendState(false));
})();
