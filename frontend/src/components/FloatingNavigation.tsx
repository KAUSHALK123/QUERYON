import {
  BarChart3,
  LayoutDashboard,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Table2,
  Upload,
} from 'lucide-react';

export type WorkspaceTab = 'upload' | 'overview' | 'explorer' | 'charts' | 'quality';

interface FloatingNavigationProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  activeDatasetName?: string;
  hasDataset: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: typeof LayoutDashboard; needsData: boolean }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, needsData: true },
  { id: 'explorer', label: 'Data Explorer', icon: Table2, needsData: true },
  { id: 'charts', label: 'Charts', icon: BarChart3, needsData: true },
  { id: 'quality', label: 'Data Quality', icon: ShieldCheck, needsData: true },
];

export function FloatingNavigation({
  activeTab,
  onSelectTab,
  activeDatasetName,
  hasDataset,
  theme,
  onToggleTheme,
}: FloatingNavigationProps) {
  return (
    <header className="glass-nav flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onSelectTab(hasDataset ? 'overview' : 'upload')}
          className="flex items-center gap-2.5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal)] rounded-lg"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--charcoal)] text-[var(--ivory)] text-sm font-extrabold tracking-tight">
            Q
          </span>
          <span className="text-base font-extrabold tracking-[0.06em] text-[var(--text-primary)]">
            QUERYON
          </span>
        </button>

        {activeDatasetName && (
          <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-[var(--glass-border-subtle)] min-w-0">
            <span className="h-2 w-2 rounded-full bg-[var(--teal)] shrink-0" />
            <span className="text-xs font-medium text-[var(--text-secondary)] truncate max-w-[180px]">
              {activeDatasetName}
            </span>
          </div>
        )}
      </div>

      <nav
        aria-label="Primary workspace navigation"
        className="flex items-center gap-1 rounded-xl p-1 bg-white/25 dark:bg-black/20 border border-[var(--glass-border)] overflow-x-auto max-w-full"
      >
        <button
          type="button"
          onClick={() => onSelectTab('upload')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'upload'
              ? 'bg-[var(--charcoal)] text-[var(--ivory)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Upload className="w-3.5 h-3.5" strokeWidth={1.8} />
          Upload
        </button>

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const disabled = item.needsData && !hasDataset;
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
                    ? 'bg-[var(--charcoal)] text-[var(--ivory)] cursor-pointer'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer'
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.8} />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectTab('upload')}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--charcoal)] text-[var(--ivory)] px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2} />
          Add CSV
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
