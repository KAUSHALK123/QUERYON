import { AlertCircle, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { GlassPanel } from './GlassPanel';

export function LoadingState({ message = 'Calculating analytics...' }: { message?: string }) {
  return (
    <GlassPanel variant="solid" className="p-8">
      <div className="space-y-4 animate-pulse">
        <div className="flex items-center gap-3">
          <div className="h-4 w-4 rounded-full bg-[var(--teal)]/40" />
          <span className="text-sm font-medium text-[var(--text-secondary)]">{message}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 rounded-xl bg-[var(--text-primary)]/5" />
          <div className="h-28 rounded-xl bg-[var(--text-primary)]/5" />
          <div className="h-28 rounded-xl bg-[var(--text-primary)]/5" />
        </div>
        <div className="h-52 rounded-xl bg-[var(--text-primary)]/5" />
      </div>
    </GlassPanel>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <GlassPanel variant="solid" className="p-6 border border-[var(--coral)]/40">
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[var(--coral)] shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{message}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold bg-[var(--charcoal)] text-[var(--ivory)] hover:opacity-90 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
        </div>
      </div>
    </GlassPanel>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <GlassPanel variant="solid" className="p-10 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--teal)]/12 text-[var(--teal)]">
        <FileSpreadsheet className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-secondary)]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold bg-[var(--charcoal)] text-[var(--ivory)] hover:opacity-90 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </GlassPanel>
  );
}
