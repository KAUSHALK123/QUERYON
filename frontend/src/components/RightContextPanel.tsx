import { useState } from 'react';
import { Activity, Check, Code2, FileSpreadsheet, PanelRightClose, Share2, ShieldCheck } from 'lucide-react';
import { grantDatasetAccess } from '../services/api';
import type { DataQualityResponse, DatasetProfile, QueryResponse, WorkflowRunResult } from '../types/api';
import { CodeInspector } from './CodeInspector';

type RightTab = 'files' | 'evidence' | 'code' | 'execution';

interface RightContextPanelProps {
  dataset: DatasetProfile | null;
  quality: DataQualityResponse | null;
  latestResponse: QueryResponse | null;
  latestWorkflowRun: WorkflowRunResult | null;
  canGrantAccess: boolean;
  onCollapse: () => void;
}

export function RightContextPanel({
  dataset,
  quality,
  latestResponse,
  latestWorkflowRun,
  canGrantAccess,
  onCollapse,
}: RightContextPanelProps) {
  const [tab, setTab] = useState<RightTab>('files');
  const [shareEmail, setShareEmail] = useState('');
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const handleGrant = async () => {
    if (!dataset || !shareEmail.trim()) return;
    setShareStatus(null);
    try {
      await grantDatasetAccess(dataset.dataset_id, shareEmail.trim());
      setShareStatus(`Granted read access to ${shareEmail.trim()}`);
      setShareEmail('');
    } catch (err) {
      setShareStatus(err instanceof Error ? err.message : 'Unable to grant access.');
    }
  };

  const tabs: { id: RightTab; label: string; icon: typeof FileSpreadsheet }[] = [
    { id: 'files', label: 'Files', icon: FileSpreadsheet },
    { id: 'evidence', label: 'Evidence', icon: ShieldCheck },
    { id: 'code', label: 'Code', icon: Code2 },
    { id: 'execution', label: 'Runs', icon: Activity },
  ];

  return (
    <aside className="w-[310px] xl:w-[335px] shrink-0 border-l border-[var(--border-subtle)] bg-[var(--card-bg)] flex flex-col h-full">
      <div className="px-3 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5 rounded-xl bg-[var(--card-subtle)] p-1 text-[11px] font-semibold">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg transition ${
                  tab === t.id
                    ? 'bg-[#202020] text-[#D2F45C]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3 h-3" />
                {t.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onCollapse}
          title="Collapse panel"
          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 text-xs space-y-4">
        {tab === 'files' && (
          <>
            {!dataset ? (
              <p className="text-[var(--text-secondary)]">No active dataset selected.</p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-[var(--card-subtle)] border border-[var(--border-subtle)] p-3 space-y-1.5">
                  <div className="font-bold text-sm text-[var(--text-primary)] truncate">
                    {dataset.filename}
                  </div>
                  <div className="text-[var(--text-secondary)] tabular-nums">
                    {dataset.row_count.toLocaleString()} rows × {dataset.column_count} columns
                  </div>
                  {quality && (
                    <div className="text-[var(--text-secondary)] tabular-nums">
                      Missing cells: {quality.total_missing_cells.toLocaleString()} · Duplicates:{' '}
                      {quality.duplicate_rows.toLocaleString()}
                    </div>
                  )}
                </div>

                {canGrantAccess && (
                  <div className="rounded-xl border border-[var(--border-subtle)] p-3 space-y-2">
                    <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Share2 className="w-3.5 h-3.5 text-[#258B87]" />
                      Share read access (Viewer)
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="email"
                        value={shareEmail}
                        onChange={(e) => setShareEmail(e.target.value)}
                        placeholder="viewer@company.com"
                        className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-transparent px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#258B87]"
                      />
                      <button
                        type="button"
                        onClick={handleGrant}
                        className="px-2.5 py-1.5 rounded-lg bg-[#202020] text-[#D2F45C] font-bold"
                      >
                        Share
                      </button>
                    </div>
                    {shareStatus && (
                      <div className="text-[11px] text-[#258B87] flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        {shareStatus}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="font-bold uppercase tracking-wider text-[11px] text-[var(--text-muted)] mb-2">
                    Columns ({dataset.columns.length})
                  </div>
                  <div className="space-y-1.5">
                    {dataset.columns.map((c) => (
                      <div
                        key={c.name}
                        className="flex items-center justify-between rounded-lg bg-[var(--card-subtle)] px-2.5 py-1.5"
                      >
                        <span className="font-medium text-[var(--text-primary)] truncate mr-2">
                          {c.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[var(--text-secondary)]">
                          {c.semantic_type}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'evidence' && (
          <>
            {!latestResponse ? (
              <p className="text-[var(--text-secondary)]">
                Ask a question to inspect analytical evidence, route, scope, and LLM usage.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-[var(--card-subtle)] border border-[var(--border-subtle)] p-3 space-y-1.5">
                  <div><strong>Route:</strong> {latestResponse.route}</div>
                  <div><strong>Engine:</strong> {latestResponse.engine_used || 'duckdb'}</div>
                  <div><strong>Method:</strong> {latestResponse.analytical_method}</div>
                  <div><strong>Scope:</strong> {latestResponse.scope || 'entire'}</div>
                  <div>
                    <strong>LLM:</strong>{' '}
                    {latestResponse.llm_called ? `Yes (${latestResponse.tokens_used} tokens)` : 'No (0 tokens)'}
                  </div>
                  <div><strong>Latency:</strong> {latestResponse.execution_ms} ms</div>
                </div>
                {latestResponse.assumptions?.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      Assumptions & Scope
                    </div>
                    <ul className="list-disc pl-4 text-[var(--text-secondary)] space-y-1">
                      {latestResponse.assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'code' && (
          <>
            {!latestResponse ? (
              <p className="text-[var(--text-secondary)]">
                Run an analytical query to inspect its SQL, equivalent Python code, and Query Plan.
              </p>
            ) : (
              <CodeInspector response={latestResponse} compact />
            )}
          </>
        )}

        {tab === 'execution' && (
          <>
            {!latestWorkflowRun ? (
              <p className="text-[var(--text-secondary)]">
                Run a workflow from the composer or Workflow Studio to inspect its execution trace.
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="font-bold text-[var(--text-primary)]">{latestWorkflowRun.workflow_name}</div>
                <div className="text-[var(--text-secondary)]">{latestWorkflowRun.summary}</div>
                {latestWorkflowRun.trace.map((st) => (
                  <div key={st.step_number} className="rounded-xl bg-[var(--card-subtle)] p-2.5 space-y-0.5">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{st.step_number}. {st.tool_name}</span>
                      <span className="text-[10px] uppercase text-[#258B87]">{st.status}</span>
                    </div>
                    <div className="text-[var(--text-secondary)]">{st.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
