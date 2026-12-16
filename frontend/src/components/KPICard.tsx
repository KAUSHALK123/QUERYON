import type { LucideIcon } from 'lucide-react';
import { GlassPanel } from './GlassPanel';

interface KPICardProps {
  label: string;
  value: string | number;
  subtitle?: string | null;
  icon?: LucideIcon;
  accent?: 'teal' | 'amber' | 'sage' | 'coral' | 'neutral';
}

const ACCENT_CLASSES: Record<NonNullable<KPICardProps['accent']>, string> = {
  teal: 'text-[var(--teal)] bg-[var(--teal)]/12',
  amber: 'text-[var(--amber)] bg-[var(--amber)]/15',
  sage: 'text-[var(--sage)] bg-[var(--sage)]/18',
  coral: 'text-[var(--coral)] bg-[var(--coral)]/15',
  neutral: 'text-[var(--text-secondary)] bg-[var(--text-primary)]/8',
};

export function KPICard({
  label,
  value,
  subtitle,
  icon: Icon,
  accent = 'neutral',
}: KPICardProps) {
  const formatted =
    typeof value === 'number' ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : value;

  return (
    <GlassPanel variant="solid" className="p-4 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
          {label}
        </span>
        {Icon && (
          <span className={`p-1.5 rounded-lg ${ACCENT_CLASSES[accent]}`}>
            <Icon className="w-4 h-4" strokeWidth={1.8} />
          </span>
        )}
      </div>
      <div>
        <div className="text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
          {formatted}
        </div>
        {subtitle && (
          <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">{subtitle}</p>
        )}
      </div>
    </GlassPanel>
  );
}
