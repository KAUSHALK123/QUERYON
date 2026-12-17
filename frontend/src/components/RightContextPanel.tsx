import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowUp,
  Check,
  Code2,
  FileSpreadsheet,
  Loader2,
  MessageSquare,
  PanelRightClose,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { grantDatasetAccess, queryDataset } from '../services/api';
import type {
  AnalysisMode,
  ChartContext,
  DataQualityResponse,
  DatasetProfile,
  QueryResponse,
} from '../types/api';
import type { ChatTurn } from './CentralChatWorkspace';
import { CodeInspector } from './CodeInspector';

type RightTab = 'files' | 'evidence' | 'code' | 'chat';

interface RightContextPanelProps {
  dataset: DatasetProfile | null;
  quality: DataQualityResponse | null;
  turns: ChatTurn[];
  latestResponse: QueryResponse | null;
  selectedRowIds: number[];
  selectedColumns: string[];
  chartContext: ChartContext | null;
  canGrantAccess: boolean;
  onTurnAdded: (turn: ChatTurn) => void;
  onLatestResponse: (resp: QueryResponse) => void;
  onCollapse: () => void;
}

export function RightContextPanel({
  dataset,
  quality,
  turns,
  latestResponse,
  selectedRowIds,
  selectedColumns,
  chartContext,
  canGrantAccess,
  onTurnAdded,
  onLatestResponse,
  onCollapse,
}: RightContextPanelProps) {
  const [tab, setTab] = useState<RightTab>('chat');
  const [shareEmail, setShareEmail] = useState('');
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  // Right-panel mirrored chat input state
  const [chatInput, setChatInput] = useState('');
  const [chatMode, setChatMode] = useState<AnalysisMode>('smart');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [turns.length, tab, sending]);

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

  const handleSendChat = async () => {
    if (!dataset || !chatInput.trim() || sending) return;
    const cleanQ = chatInput.trim();
    setSending(true);
    setChatError(null);
    try {
      const resp = await queryDataset(dataset.dataset_id, cleanQ, {
        mode: chatMode,
        scope: selectedRowIds.length > 0 ? 'selected' : 'entire',
        selected_row_indices: selectedRowIds,
        selected_columns: selectedColumns,
        chart_context: chartContext,
      });
      onTurnAdded({
        id: `turn_${turns.length * 2}_${Date.now()}`,
        question: cleanQ,
        mode: chatMode,
        response: resp,
      });
      onLatestResponse(resp);
      setChatInput('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Query failed.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendChat();
    }
  };

  const tabs: { id: RightTab; label: string; icon: typeof FileSpreadsheet }[] = [
    { id: 'files', label: 'Files', icon: FileSpreadsheet },
    { id: 'evidence', label: 'Evidence', icon: ShieldCheck },
    { id: 'code', label: 'Code', icon: Code2 },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
  ];

  return (
    <aside className="w-[320px] xl:w-[350px] shrink-0 border-l border-[var(--border-subtle)] bg-[var(--card-bg)] flex flex-col h-full">
      <div className="px-3 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-1 shrink-0">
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

      {tab === 'chat' ? (
        <div className="flex-1 min-h-0 flex flex-col text-xs">
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {!dataset ? (
              <p className="text-[var(--text-secondary)]">
                Select or upload a dataset to start chatting from the right panel.
              </p>
            ) : turns.length === 0 ? (
              <p className="text-[var(--text-secondary)]">
                Ask any question about <strong>{dataset.filename}</strong>. Messages stay synced with
                the main central chat.
              </p>
            ) : (
              turns.map((turn) => (
                <div key={turn.id} className="space-y-2">
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl bg-[#202020] text-[#F2F4F4] px-3 py-2 font-medium">
                      {turn.question}
                    </div>
                  </div>
                  {turn.response && (
                    <div className="rounded-xl bg-[var(--card-subtle)] border border-[var(--border-subtle)] p-2.5 space-y-1.5">
                      <div className="text-[10px] font-bold text-[#258B87]">
                        {turn.response.route} · {turn.response.execution_ms} ms
                      </div>
                      <p className="text-[12px] text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                        {turn.response.answer}
                      </p>
                    </div>
                  )}
                  {turn.workflowRun && (
                    <div className="rounded-xl bg-[var(--card-subtle)] border border-[var(--border-subtle)] p-2.5 text-[12px]">
                      <strong>{turn.workflowRun.workflow_name}:</strong> {turn.workflowRun.summary}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Sticky Right-Panel Chatbox */}
          <div className="shrink-0 border-t border-[var(--border-subtle)] p-3 space-y-2 bg-[var(--card-bg)]">
            {chatError && (
              <div className="text-[11px] text-red-500">{chatError}</div>
            )}
            <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--card-subtle)] p-2">
              <textarea
                rows={2}
                value={chatInput}
                disabled={!dataset || sending}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={dataset ? 'Ask anything about your data...' : 'Select a dataset first...'}
                className="w-full resize-none bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <div className="mt-1.5 flex items-center justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                <select
                  value={chatMode}
                  onChange={(e) => setChatMode(e.target.value as AnalysisMode)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)] px-2 py-0.5 text-[11px] font-bold"
                >
                  <option value="local">Local</option>
                  <option value="smart">Smart</option>
                  <option value="deep">Deep</option>
                </select>
                <button
                  type="button"
                  disabled={!dataset || sending || !chatInput.trim()}
                  onClick={() => void handleSendChat()}
                  className="w-7 h-7 rounded-full bg-[#202020] text-[#D2F45C] flex items-center justify-center disabled:opacity-40"
                >
                  {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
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
        </div>
      )}
    </aside>
  );
}
