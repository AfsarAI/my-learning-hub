export interface YTPlayerInstance {
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlaybackRate?: () => number;
  getPlayerState?: () => number;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
  destroy?: () => void;
}

export interface YTPlayerEvent {
  target: YTPlayerInstance;
  data?: number;
}

export interface YTNamespace {
  Player: new (
    elementOrId: HTMLElement | string,
    options: {
      events?: {
        onReady?: (event: YTPlayerEvent) => void;
        onStateChange?: (event: YTPlayerEvent) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    UNSTARTED?: number;
    ENDED?: number;
    PLAYING?: number;
    PAUSED?: number;
    BUFFERING?: number;
    CUED?: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let cachedPromise: Promise<YTNamespace | null> | null = null;

/**
 * Loads the official YouTube IFrame Player API (`https://www.youtube.com/iframe_api`)
 * at most once with a clean timeout/error fallback so offline or blocked-script
 * environments fall back seamlessly to the standard embed iframe.
 */
export function loadYouTubeIframeApi(timeoutMs = 5000): Promise<YTNamespace | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (cachedPromise) return cachedPromise;

  cachedPromise = new Promise<YTNamespace | null>((resolve) => {
    let settled = false;
    const finish = (yt: YTNamespace | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(yt);
    };

    const timer = window.setTimeout(() => {
      finish(window.YT && typeof window.YT.Player === 'function' ? window.YT : null);
    }, timeoutMs);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prevReady?.();
      } catch {
        // Ignore prior callback error
      }
      finish(window.YT && typeof window.YT.Player === 'function' ? window.YT : null);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => finish(null);
      document.head.appendChild(script);
    }
  });

  return cachedPromise;
}
