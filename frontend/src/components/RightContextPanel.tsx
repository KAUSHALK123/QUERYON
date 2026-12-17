import { useState } from 'react';
import { Check, Code2, FileSpreadsheet, ListTree, PanelRightClose, Share2 } from 'lucide-react';
import { grantDatasetAccess } from '../services/api';
import type { DataQualityResponse, DatasetProfile, QueryResponse } from '../types/api';
import type { ChatTurn } from './CentralChatWorkspace';

type RightTab = 'outline' | 'files' | 'evidence';

interface RightContextPanelProps {
  dataset: DatasetProfile | null;
  quality: DataQualityResponse | null;
  turns: ChatTurn[];
  latestResponse: QueryResponse | null;
  canGrantAccess: boolean;
  onCollapse: () => void;
}

export function RightContextPanel({
  dataset,
  quality,
  turns,
  latestResponse,
  canGrantAccess,
  onCollapse,
}: RightContextPanelProps) {
  const [tab, setTab] = useState<RightTab>('outline');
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

  return (
    <aside className="w-[300px] xl:w-[320px] shrink-0 border-l border-[var(--border-subtle)] bg-[var(--card-bg)] flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <div className="flex items-center gap-1 rounded-xl bg-[var(--card-subtle)] p-1 text-xs font-semibold">
          {[
            { id: 'outline' as RightTab, label: 'Outline', icon: ListTree },
            { id: 'files' as RightTab, label: 'Files', icon: FileSpreadsheet },
            { id: 'evidence' as RightTab, label: 'Evidence', icon: Code2 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                  tab === t.id
                    ? 'bg-[#202020] text-[#D2F45C]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onCollapse}
          title="Collapse context panel"
          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 text-xs space-y-4">
        {tab === 'outline' && (
          <>
            <div className="font-bold uppercase tracking-wider text-[11px] text-[var(--text-muted)]">
              Conversation Outline
            </div>
            {turns.length === 0 ? (
              <p className="text-[var(--text-secondary)]">
                Questions and generated charts will appear here as you explore the dataset.
              </p>
            ) : (
              <div className="space-y-2">
                {turns.map((t, idx) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => document.getElementById(t.id)?.scrollIntoView({ behavior: 'smooth' })}
                    className="w-full text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-2.5 hover:border-[#258B87] transition"
                  >
                    <div className="font-semibold text-[var(--text-primary)] line-clamp-2">
                      {idx + 1}. {t.question}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                      <span>{t.response.route}</span>
                      {t.response.chart && <span>· {t.response.chart.chart_type} chart</span>}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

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
                Run an analytical question to inspect its SQL, filters, scope, and LLM usage.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-[var(--card-subtle)] border border-[var(--border-subtle)] p-3 space-y-1.5">
                  <div><strong>Route:</strong> {latestResponse.route}</div>
                  <div><strong>Method:</strong> {latestResponse.analytical_method}</div>
                  <div><strong>LLM Called:</strong> {latestResponse.llm_called ? `Yes (${latestResponse.tokens_used} tokens)` : 'No (0 tokens)'}</div>
                  <div><strong>Latency:</strong> {latestResponse.execution_ms} ms</div>
                </div>
                {latestResponse.sql && (
                  <div>
                    <div className="font-bold uppercase tracking-wider text-[11px] text-[var(--text-muted)] mb-1.5">
                      Executed DuckDB SQL
                    </div>
                    <pre className="rounded-xl bg-[#202020] text-[#D2F45C] p-3 overflow-x-auto text-[11px]">
                      {latestResponse.sql}
                      {latestResponse.sql_params?.length
                        ? `\n-- params: ${JSON.stringify(latestResponse.sql_params)}`
                        : ''}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
