import { AlertCircle, ExternalLink } from 'lucide-react';
import {
  getVideoThumbnailUrl,
  getYouTubePlaylistEmbedUrl,
  getYouTubePlaylistUrl,
  getYouTubeVideoEmbedUrl,
  getYouTubeVideoUrl,
} from '../../utils/youtubeUrlParser';

interface YouTubePlayerProps {
  type: 'video' | 'playlist';
  externalId: string;
  title: string;
  autoplay?: boolean;
  externalOpenUrl?: string;
  ambientMode?: boolean;
  ambientThumbnailUrl?: string;
}

export function YouTubePlayer({
  type,
  externalId,
  title,
  autoplay = false,
  externalOpenUrl,
  ambientMode = false,
  ambientThumbnailUrl,
}: YouTubePlayerProps) {
  if (!externalId) {
    return (
      <div className="surface-card flex aspect-video w-full flex-col items-center justify-center rounded-xl p-6 text-center">
        <AlertCircle className="h-8 w-8 text-amber-500 mb-2" />
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          Invalid media identifier
        </p>
        <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
          This resource does not have a valid YouTube ID.
        </p>
      </div>
    );
  }

  const embedSrc =
    type === 'video'
      ? getYouTubeVideoEmbedUrl(externalId, autoplay)
      : getYouTubePlaylistEmbedUrl(externalId, autoplay);

  const watchUrl =
    externalOpenUrl ||
    (type === 'video' ? getYouTubeVideoUrl(externalId) : getYouTubePlaylistUrl(externalId));

  const glowThumb =
    ambientThumbnailUrl || (type === 'video' ? getVideoThumbnailUrl(externalId, 'hqdefault') : '');

  return (
    <div className="space-y-2.5">
      <div className="relative isolate">
        {/* Toggleable YouTube-inspired Ambient Cinema Light Bleed */}
        {ambientMode && glowThumb && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 sm:-inset-10 z-0 opacity-45 dark:opacity-65 transition-opacity duration-700"
            style={{
              WebkitMaskImage: 'radial-gradient(ellipse 75% 75% at 50% 50%, black 35%, transparent 78%)',
              maskImage: 'radial-gradient(ellipse 75% 75% at 50% 50%, black 35%, transparent 78%)',
            }}
          >
            <img
              src={glowThumb}
              alt=""
              className="h-full w-full scale-105 object-cover blur-[52px] saturate-150"
            />
          </div>
        )}

        <div
          className="relative z-10 aspect-video w-full overflow-hidden rounded-2xl border bg-black shadow-2xl"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <iframe
            key={`${type}-${externalId}-${autoplay}`}
            src={embedSrc}
            title={title}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>
          Distraction-free embed — if blocked by the uploader, use Open on YouTube.
        </span>
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium hover:underline"
          style={{ color: 'var(--text-secondary)' }}
        >
          Open on YouTube
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
