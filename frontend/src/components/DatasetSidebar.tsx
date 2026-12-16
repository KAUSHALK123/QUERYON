import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  MessageSquare,
  ShieldCheck,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DatasetProfile } from '../types/api';
import type { WorkspaceTab } from './FloatingNavigation';

interface DatasetSidebarProps {
  datasets: DatasetProfile[];
  activeDatasetId: string | null;
  onSelectDataset: (datasetId: string) => void;
  onDeleteDataset: (datasetId: string) => void;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function DatasetSidebar({
  datasets,
  activeDatasetId,
  onSelectDataset,
  onDeleteDataset,
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
}: DatasetSidebarProps) {
  const hasDataset = Boolean(activeDatasetId);

  const sectionLinks: { id: WorkspaceTab; label: string; icon: typeof LayoutDashboard; needsData: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, needsData: true },
    { id: 'assistant', label: 'Ask Queryon', icon: MessageSquare, needsData: true },
    { id: 'explorer', label: 'Data Explorer', icon: Table2, needsData: true },
    { id: 'charts', label: 'Chart Studio', icon: BarChart3, needsData: true },
    { id: 'quality', label: 'Data Quality', icon: ShieldCheck, needsData: true },
  ];

  return (
    <aside
      className={`glass-sidebar rounded-2xl flex flex-col justify-between transition-all duration-200 shrink-0 ${
        collapsed ? 'w-16 p-2.5' : 'w-full lg:w-60 p-3.5'
      }`}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          {!collapsed && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Workspace
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--text-primary)]/8 text-[var(--text-secondary)] cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('upload')}
          className={`w-full flex items-center justify-center gap-2 rounded-xl py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'upload'
              ? 'bg-[var(--charcoal)] text-[var(--ivory)]'
              : 'bg-[var(--teal)] text-white hover:opacity-90'
          }`}
          title="Upload CSV"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
          {!collapsed && <span>Upload Dataset</span>}
        </button>

        {/* Section links */}
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Analytics
            </div>
          )}
          {sectionLinks.map((item) => {
            const Icon = item.icon;
            const disabled = item.needsData && !hasDataset;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectTab(item.id)}
                title={item.label}
                className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                  disabled
                    ? 'opacity-40 cursor-not-allowed text-[var(--text-muted)]'
                    : active
                      ? 'bg-[var(--charcoal)] text-[var(--ivory)] cursor-pointer'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--text-primary)]/6 hover:text-[var(--text-primary)] cursor-pointer'
                } ${collapsed ? 'justify-center' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </div>

        {/* Uploaded CSVs */}
        <div className="space-y-1.5 pt-2 border-t border-[var(--glass-border-subtle)]">
          {!collapsed && (
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Datasets ({datasets.length})
              </span>
            </div>
          )}

          {datasets.length === 0 ? (
            !collapsed && (
              <div className="rounded-xl px-2.5 py-3 text-xs text-[var(--text-muted)] bg-[var(--text-primary)]/4">
                No CSV files uploaded yet.
              </div>
            )
          ) : (
            <div className="space-y-1 max-h-64 overflow-y-auto pr-0.5">
              {datasets.map((ds) => {
                const isActive = ds.dataset_id === activeDatasetId;
                return (
                  <div
                    key={ds.dataset_id}
                    className={`group flex items-center gap-2 rounded-xl px-2.5 py-2 transition-colors ${
                      isActive
                        ? 'bg-[var(--teal)]/14 border border-[var(--teal)]/35'
                        : 'hover:bg-[var(--text-primary)]/6 border border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDataset(ds.dataset_id)}
                      title={`${ds.filename} (${ds.row_count} rows, ${ds.column_count} cols)`}
                      className={`flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer ${
                        collapsed ? 'justify-center' : ''
                      }`}
                    >
                      <FileSpreadsheet
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[var(--teal)]' : 'text-[var(--text-secondary)]'
                        }`}
                        strokeWidth={1.8}
                      />
                      {!collapsed && (
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {ds.filename}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {ds.row_count.toLocaleString()} rows · {ds.column_count} cols
                          </div>
                        </div>
                      )}
                    </button>

                    {!collapsed && (
                      <button
                        type="button"
                        onClick={() => onDeleteDataset(ds.dataset_id)}
                        aria-label={`Remove ${ds.filename}`}
                        title={`Remove ${ds.filename}`}
                        className="opacity-60 hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--coral)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="mt-4 pt-3 border-t border-[var(--glass-border-subtle)] flex items-center gap-2 px-1 text-[11px] text-[var(--text-muted)]">
          <Database className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" />
          <span>Phase 2 · Hybrid NLP Engine</span>
        </div>
      )}
    </aside>
  );
}
