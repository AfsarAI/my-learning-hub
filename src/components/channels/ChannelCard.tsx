import { ArrowRight, ExternalLink, Pencil, Radio, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useLearning } from '../../context/LearningContext';
import type { Category, Channel } from '../../types';
import { getCategoryAccent } from '../../utils/categoryAccents';
import { formatCompactCount, formatSubscriberCount } from '../../utils/format';
import { TiltSurface } from '../common/TiltSurface';

interface ChannelCardProps {
  channel: Channel;
  category?: Category;
  onEdit?: (channel: Channel) => void;
  onDelete?: (channel: Channel) => void;
}

export function ChannelCard({ channel, category, onEdit, onDelete }: ChannelCardProps) {
  const { resolvedApi, syncChannelById } = useLearning();
  const [syncing, setSyncing] = useState(false);

  const accent = getCategoryAccent(category?.accent, category?.id, category?.order ?? 0);
  const needsSync = !channel.channelId || !channel.avatarUrl || !channel.uploadsPlaylistId;

  const statsParts = [
    channel.subscriberCount !== undefined ? formatSubscriberCount(channel.subscriberCount) : null,
    channel.videoCount !== undefined ? `${formatCompactCount(channel.videoCount)} videos` : null,
  ].filter(Boolean);

  const handleSync = async () => {
    if (!resolvedApi.available) {
      toast.info('Add a YouTube Data API v3 key in Settings to sync channel info.');
      return;
    }
    setSyncing(true);
    try {
      await syncChannelById(channel.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to sync channel metadata');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <TiltSurface className="rounded-2xl">
      <div className="surface-card-hover group flex h-full flex-col overflow-hidden rounded-2xl">
        {/* Banner Strip */}
        <Link to={`/channel/${channel.id}`} className="relative block h-20 w-full overflow-hidden">
          {channel.bannerUrl ? (
            <img
              src={channel.bannerUrl}
              alt={`${channel.name} banner`}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div
              className="h-full w-full"
              style={{
                background: `radial-gradient(circle at 20% 25%, ${accent.hex}33, transparent 58%), linear-gradient(135deg, ${accent.hex}1f 0%, var(--bg-elevated) 100%)`,
              }}
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(180deg, transparent 25%, rgba(9, 9, 11, 0.55) 100%)',
            }}
          />

          {category && (
            <span
              className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-md"
              style={{
                backgroundColor: 'rgba(9, 9, 11, 0.72)',
                color: '#fafafa',
                border: '1px solid rgba(255,255,255,0.14)',
              }}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${accent.dotColor}`} />
              {category.name}
            </span>
          )}
        </Link>

        {/* Body */}
        <div className="flex flex-1 flex-col justify-between px-4 pb-4">
          <div>
            {/* Overlapping Avatar */}
            <div className="-mt-7 mb-2.5 flex items-end justify-between gap-2">
              <Link
                to={`/channel/${channel.id}`}
                className="relative block h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 shadow-md transition-transform duration-200 group-hover:scale-105"
                style={{
                  borderColor: 'var(--bg-surface)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                {channel.avatarUrl ? (
                  <img
                    src={channel.avatarUrl}
                    alt={channel.name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Radio className="h-5 w-5 text-rose-500" />
                  </div>
                )}
              </Link>

              {needsSync && resolvedApi.available && (
                <button
                  type="button"
                  onClick={() => void handleSync()}
                  disabled={syncing}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-500 transition-colors hover:bg-amber-500/20 cursor-pointer disabled:opacity-60"
                  title="Sync avatar, banner, and subscriber stats from YouTube"
                >
                  <RefreshCw className={`h-2.5 w-2.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing...' : 'Sync Info'}
                </button>
              )}
            </div>

            <Link to={`/channel/${channel.id}`} className="block">
              <h3
                className="truncate text-base font-bold tracking-tight transition-colors group-hover:text-rose-500"
                style={{ color: 'var(--text-primary)' }}
              >
                {channel.name}
              </h3>
            </Link>

            {(channel.handle || statsParts.length > 0) && (
              <p className="mt-0.5 truncate text-[13px]" style={{ color: 'var(--text-muted)' }}>
                {[channel.handle, ...statsParts].filter(Boolean).join(' • ')}
              </p>
            )}

            {channel.description && (
              <p className="mt-2 line-clamp-2 text-[13px] sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {channel.description}
              </p>
            )}
          </div>

          <div
            className="mt-4 flex items-center justify-between gap-2 pt-3 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Link
              to={`/channel/${channel.id}`}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
            >
              Open Channel
              <ArrowRight className="h-3 w-3" />
            </Link>

            <div className="flex items-center gap-0.5">
              {resolvedApi.available && !needsSync && (
                <button
                  type="button"
                  onClick={() => void handleSync()}
                  disabled={syncing}
                  title="Refresh channel metadata"
                  aria-label={`Sync ${channel.name}`}
                  className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-emerald-500' : ''}`} />
                </button>
              )}
              <a
                href={channel.channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open on YouTube"
                aria-label={`Open ${channel.name} on YouTube`}
                className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: 'var(--text-muted)' }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(channel)}
                  title="Edit channel"
                  aria-label={`Edit ${channel.name}`}
                  className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(channel)}
                  title="Remove channel"
                  aria-label={`Remove ${channel.name}`}
                  className="rounded-lg p-1.5 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </TiltSurface>
  );
}
