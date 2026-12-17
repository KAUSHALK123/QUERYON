import { useState } from 'react';
import {
  BarChart3,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { WorkspaceTab } from './FloatingNavigation';

interface WorkspaceSidebarRailProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  hasDataset: boolean;
}

const RAIL_ITEMS: { id: WorkspaceTab; label: string; icon: typeof BarChart3; requiresDataset?: boolean }[] = [
  { id: 'charts', label: 'Chart Studio', icon: BarChart3, requiresDataset: true },
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, requiresDataset: true },
  { id: 'explorer', label: 'Data Explorer', icon: Table2, requiresDataset: true },
  { id: 'quality', label: 'Data Quality', icon: ShieldCheck, requiresDataset: true },
  { id: 'upload', label: 'Upload CSV', icon: PlusCircle, requiresDataset: false },
];

export function WorkspaceSidebarRail({
  activeTab,
  onSelectTab,
  hasDataset,
}: WorkspaceSidebarRailProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <aside
      aria-label="Workspace navigation rail"
      className={`shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-cyan-900/50 bg-[#F3F8FA] dark:bg-[#052434] lg:h-full lg:overflow-y-auto p-2 flex flex-row lg:flex-col items-center lg:items-stretch justify-between lg:justify-start gap-1.5 transition-all duration-200 ${
        expanded ? 'lg:w-44' : 'lg:w-14'
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        title={expanded ? 'Collapse sidebar' : 'Open sidebar'}
        aria-label={expanded ? 'Collapse navigation sidebar' : 'Open navigation sidebar'}
        className="hidden lg:flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-white/50 dark:hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer transition-colors"
      >
        {expanded ? (
          <PanelLeftClose className="w-4 h-4 shrink-0" />
        ) : (
          <PanelLeftOpen className="w-4 h-4 shrink-0" />
        )}
        {expanded && <span className="truncate">Workspace</span>}
      </button>

      <div className="hidden lg:block h-px bg-[var(--glass-border-subtle)] my-0.5" />

      <nav className="flex flex-row lg:flex-col items-center lg:items-stretch gap-1 overflow-x-auto w-full">
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const disabled = Boolean(item.requiresDataset && !hasDataset);
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectTab(item.id)}
              title={item.label}
              aria-label={item.label}
              className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                expanded ? 'justify-start' : 'justify-center'
              } ${
                disabled
                  ? 'opacity-35 cursor-not-allowed text-[var(--text-muted)]'
                  : active
                    ? 'bg-[var(--ocean-deep)] text-[var(--pearl)] shadow-sm cursor-pointer'
                    : 'text-[var(--text-secondary)] hover:bg-white/55 dark:hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.9} />
              {expanded && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
