import { Download, Moon, Plus, Sun, Trash2 } from 'lucide-react';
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
    <header className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 md:px-6 border-b border-slate-200 dark:border-cyan-900/50 bg-[#EFF7FA] dark:bg-[#052739]">
      {/* Brand + Active Dataset Switcher */}
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onSelectTab(hasDataset ? 'charts' : 'upload')}
          className="flex items-center gap-2 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal)] rounded-lg pr-1"
        >
          <QueryonLogo className="w-8 h-8" />
          <span className="queryon-wordmark text-[1.5rem]">Queryon</span>
        </button>

        <div className="flex items-center gap-1.5 pl-3 border-l border-[var(--glass-border-subtle)] min-w-0">
          {datasets.length > 0 ? (
            <>
              <select
                aria-label="Active dataset selector"
                value={activeDatasetId || ''}
                onChange={(e) => {
                  onSelectDataset(e.target.value);
                  if (activeTab === 'upload') onSelectTab('charts');
                }}
                className="rounded-xl border border-[var(--glass-border)] bg-white/80 dark:bg-[#07364c]/90 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] max-w-[230px] truncate focus:outline-none focus:ring-2 focus:ring-[var(--ocean-blue)]"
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
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--coral)] hover:bg-white/50 dark:hover:bg-white/10 cursor-pointer"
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

      {/* Right Utility Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!hasDataset}
          onClick={onExportReport}
          title="Download printable HTML analytical report"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-white/65 dark:bg-[#07364c]/80 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-white/85 dark:hover:bg-[#0a4663] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to Dark Ocean Glass' : 'Switch to Light Appearance'}
          aria-label="Toggle light or dark appearance"
          className="p-2 rounded-xl border border-slate-200 dark:border-cyan-800/60 bg-white dark:bg-[#07374e] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
