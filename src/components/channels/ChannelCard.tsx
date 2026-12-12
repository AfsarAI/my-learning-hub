import { ExternalLink, Pencil, Radio, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Category, Channel } from '../../types';

interface ChannelCardProps {
  channel: Channel;
  category?: Category;
  onEdit?: (channel: Channel) => void;
  onDelete?: (channel: Channel) => void;
}

export function ChannelCard({ channel, category, onEdit, onDelete }: ChannelCardProps) {
  return (
    <div className="surface-card-hover flex flex-col justify-between rounded-xl p-4 hover:-translate-y-0.5">
      <div className="flex items-start gap-3">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <Radio className="h-4 w-4 text-rose-500" />
        </div>
        <div className="min-w-0 flex-1">
          {category && (
            <Link
              to={`/category/${category.id}`}
              className="text-[11px] font-medium hover:underline"
              style={{ color: 'var(--text-muted)' }}
            >
              {category.name}
            </Link>
          )}
          <h3 className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {channel.name}
          </h3>
          {channel.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {channel.description}
            </p>
          )}
        </div>
      </div>

      <div
        className="mt-4 flex items-center justify-between gap-2 pt-3 border-t"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <a
          href={channel.channelUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold"
        >
          Open Channel
          <ExternalLink className="h-3 w-3" />
        </a>

        <div className="flex items-center gap-1">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(channel)}
              title="Edit channel"
              aria-label={`Edit ${channel.name}`}
              className="rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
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
              className="rounded-md p-1.5 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
