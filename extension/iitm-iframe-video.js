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

  function sendState(isPlayingOverride) {
    const v = boundVideo;
    const isPlaying =
      typeof isPlayingOverride === 'boolean'
        ? isPlayingOverride
        : Boolean(v && !v.paused && !v.ended);
    const pos = v && Number.isFinite(v.currentTime) ? Math.max(0, Math.round(v.currentTime * 10) / 10) : 0;
    const dur = v && Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration) : null;
    const rate = v && Number.isFinite(v.playbackRate) ? v.playbackRate : 1;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'IITM_IFRAME_VIDEO_STATE',
          payload: {
            videoId,
            positionSeconds: pos,
            durationSeconds: dur,
            isPlaying,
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

    const onPlay = () => sendState(true);
    const onPause = () => sendState(false);
    const onEnded = () => sendState(false);
    const onSeeked = () => sendState(!v.paused && !v.ended);
    const onRate = () => sendState(!v.paused && !v.ended);

    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onEnded);
    v.addEventListener('seeked', onSeeked);
    v.addEventListener('ratechange', onRate);

    cleanup = () => {
      v.removeEventListener('play', onPlay);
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
  window.setInterval(() => {
    check();
    if (boundVideo && !boundVideo.paused && !boundVideo.ended) {
      sendState(true);
    }
  }, 15_000);
  window.addEventListener('pagehide', () => sendState(false));
})();
