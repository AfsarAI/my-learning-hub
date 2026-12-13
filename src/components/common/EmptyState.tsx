import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div
      className="surface-card flex flex-col items-center justify-center rounded-xl px-6 py-14 text-center"
      style={{ borderStyle: 'dashed' }}
    >
      <div
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-lg font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h3>
      <p className="mt-2 max-w-lg text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
        {description}
      </p>
      {action && <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">{action}</div>}
    </div>
  );
}
