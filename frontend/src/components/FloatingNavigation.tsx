import {
  BarChart3,
  Download,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Table2,
  LayoutDashboard,
  Trash2,
} from 'lucide-react';
import type { DatasetProfile } from '../types/api';
import { QueryonLogo } from './QueryonLogo';

export type WorkspaceTab = 'upload' | 'overview' | 'explorer' | 'charts' | 'quality';

interface FloatingNavigationProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  datasets: DatasetProfile[];
  activeDatasetId: string | null;
  onSelectDataset: (datasetId: string) => void;
  onDeleteDataset: (datasetId: string) => void;
  onExportReport: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const WORKSPACE_TABS: { id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explorer', label: 'Data Explorer', icon: Table2 },
  { id: 'quality', label: 'Data Quality', icon: ShieldCheck },
];

export function FloatingNavigation({
  activeTab,
  onSelectTab,
  datasets,
  activeDatasetId,
  onSelectDataset,
  onDeleteDataset,
  onExportReport,
  theme,
  onToggleTheme,
}: FloatingNavigationProps) {
  const activeDataset = datasets.find((d) => d.dataset_id === activeDatasetId) ?? null;
  const hasDataset = Boolean(activeDataset);

  return (
    <header className="glass-nav flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
      {/* Brand + Dataset Selector + Add CSV */}
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onSelectTab(hasDataset ? 'overview' : 'upload')}
          className="flex items-center gap-2 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal)] rounded-lg pr-1"
        >
          <QueryonLogo className="w-9 h-9" />
          <span className="queryon-wordmark">Queryon</span>
        </button>

        <div className="flex items-center gap-1.5 pl-3 border-l border-[var(--glass-border-subtle)] min-w-0">
          {datasets.length > 0 ? (
            <>
              <select
                aria-label="Active dataset selector"
                value={activeDatasetId || ''}
                onChange={(e) => {
                  onSelectDataset(e.target.value);
                  if (activeTab === 'upload') onSelectTab('overview');
                }}
                className="rounded-xl border border-[var(--glass-border)] bg-white/50 dark:bg-black/25 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] max-w-[210px] truncate focus:outline-none focus:ring-2 focus:ring-[var(--ocean-blue)]"
              >
                {datasets.map((ds) => (
                  <option key={ds.dataset_id} value={ds.dataset_id}>
                    {ds.filename} ({ds.row_count.toLocaleString()} × {ds.column_count})
                  </option>
                ))}
              </select>

              {activeDataset && (
                <button
                  type="button"
                  onClick={() => onDeleteDataset(activeDataset.dataset_id)}
                  title={`Remove ${activeDataset.filename}`}
                  aria-label={`Remove ${activeDataset.filename}`}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--coral)] hover:bg-white/30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">No dataset loaded</span>
          )}

          <button
            type="button"
            onClick={() => onSelectTab('upload')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-opacity cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-[var(--ocean-blue)] text-white'
                : 'bg-[var(--ocean-deep)] text-[var(--pearl)] hover:opacity-90'
            }`}
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            Add CSV
          </button>
        </div>
      </div>

      {/* Main Workspace Tabs */}
      <nav
        aria-label="Workspace navigation"
        className="flex items-center gap-1 rounded-xl p-1 bg-white/25 dark:bg-black/20 border border-[var(--glass-border)] overflow-x-auto max-w-full"
      >
        {WORKSPACE_TABS.map((item) => {
          const Icon = item.icon;
          const disabled = !hasDataset;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                disabled
                  ? 'opacity-40 cursor-not-allowed text-[var(--text-muted)]'
                  : active
                    ? 'bg-[var(--ocean-deep)] text-[var(--pearl)] cursor-pointer'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer'
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.8} />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Contextual Actions + Theme */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!hasDataset}
          onClick={() => onSelectTab('charts')}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
            !hasDataset
              ? 'opacity-40 cursor-not-allowed border-[var(--glass-border-subtle)] text-[var(--text-muted)]'
              : activeTab === 'charts'
                ? 'bg-[var(--ocean-deep)] text-[var(--pearl)] border-transparent cursor-pointer'
                : 'border-[var(--glass-border)] bg-white/35 dark:bg-black/20 text-[var(--text-primary)] hover:bg-[var(--ocean-blue)]/12 cursor-pointer'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Chart Studio
        </button>

        <button
          type="button"
          disabled={!hasDataset}
          onClick={onExportReport}
          title={hasDataset ? 'Export self-contained HTML analytical report (Print / PDF)' : 'Upload a CSV to export'}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-white/35 dark:bg-black/20 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--ocean-blue)]/12 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} appearance`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} appearance`}
          className="flex h-8 w-8 items-center justify-center rounded-full glass-panel-solid text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {theme === 'light' ? (
            <Moon className="w-4 h-4" strokeWidth={1.8} />
          ) : (
            <Sun className="w-4 h-4" strokeWidth={1.8} />
          )}
        </button>
      </div>
    </header>
  );
}
