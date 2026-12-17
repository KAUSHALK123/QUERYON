import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Loader2,
  Paperclip,
  Pin,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  clearDatasetConversation,
  getDatasetConversation,
  queryDataset,
} from '../services/api';
import type {
  AnalysisMode,
  ChartContext,
  ChartResponse,
  DatasetIntelligenceProfile,
  DatasetProfile,
  QueryResponse,
  SampleDatasetInfo,
} from '../types/api';

const CHART_COLORS = ['#258B87', '#6574D8', '#52CBD8', '#B3A5ED', '#F27878', '#D2F45C', '#202020'];

export interface ChatTurn {
  id: string;
  question: string;
  mode: AnalysisMode;
  response: QueryResponse;
}

interface CentralChatWorkspaceProps {
  dataset: DatasetProfile | null;
  intelligence: DatasetIntelligenceProfile | null;
  samples: SampleDatasetInfo[];
  canWrite: boolean;
  selectedRowIds: number[];
  selectedColumns: string[];
  chartContext: ChartContext | null;
  queuedQuestion: string | null;
  onClearQueuedQuestion: () => void;
  onClearSelection: () => void;
  onOpenUpload: () => void;
  onLoadSample: (filename: string) => void;
  onOpenChartInStudio: (chart: ChartResponse) => void;
  onPinChart: (title: string, chart: ChartResponse) => void;
  onTurnsChange: (turns: ChatTurn[]) => void;
  onLatestResponse: (resp: QueryResponse | null) => void;
}

function neutralizeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadRowsCsv(filename: string, columns: string[], rows: Record<string, unknown>[]) {
  const header = columns.map(neutralizeCsvCell).join(',');
  const lines = rows.map((r) => columns.map((c) => neutralizeCsvCell(r[c])).join(','));
  const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function InlineChart({ chart }: { chart: ChartResponse }) {
  const data = chart.data || [];
  if (!data.length) return null;

  return (
    <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-bold text-[var(--text-primary)]">{chart.title}</span>
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          {chart.chart_type.toUpperCase()} · {data.length} pts
        </span>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chart.chart_type === 'line' ? (
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,125,130,0.18)" />
              <XAxis dataKey="x" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="y" stroke="#258B87" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          ) : chart.chart_type === 'pie' ? (
            <PieChart>
              <Pie data={data} dataKey="y" nameKey="x" cx="50%" cy="50%" outerRadius={90} label>
                {data.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          ) : chart.chart_type === 'scatter' ? (
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,125,130,0.18)" />
              <XAxis type="number" dataKey="x" name={chart.x_label} tick={{ fontSize: 11 }} />
              <YAxis type="number" dataKey="y" name={chart.y_label} tick={{ fontSize: 11 }} />
              <Tooltip cursor={{ strokeDasharray: '3 3' }} />
              <Scatter data={data} fill="#6574D8" />
            </ScatterChart>
          ) : (
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,125,130,0.18)" />
              <XAxis dataKey="x" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="y" radius={[8, 8, 0, 0]}>
                {data.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function CentralChatWorkspace({
  dataset,
  intelligence,
  samples,
  canWrite,
  selectedRowIds,
  selectedColumns,
  chartContext,
  queuedQuestion,
  onClearQueuedQuestion,
  onClearSelection,
  onOpenUpload,
  onLoadSample,
  onOpenChartInStudio,
  onPinChart,
  onTurnsChange,
  onLatestResponse,
}: CentralChatWorkspaceProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AnalysisMode>('smart');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dataset) {
      setTurns([]);
      onTurnsChange([]);
      onLatestResponse(null);
      return;
    }
    let active = true;
    setLoadingHistory(true);
    setError(null);
    getDatasetConversation(dataset.dataset_id)
      .then((chat) => {
        if (!active) return;
        const msgs = chat.messages || [];
        const rebuilt: ChatTurn[] = [];
        for (let i = 0; i < msgs.length; i += 2) {
          const u = msgs[i];
          const a = msgs[i + 1];
          if (u && a && a.response) {
            rebuilt.push({
              id: `turn_${i}`,
              question: u.content,
              mode: (a.response.provenance?.mode as AnalysisMode) || 'smart',
              response: a.response,
            });
          }
        }
        setTurns(rebuilt);
        onTurnsChange(rebuilt);
        onLatestResponse(rebuilt.length ? rebuilt[rebuilt.length - 1].response : null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load conversation.');
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [dataset?.dataset_id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, sending]);

  const submitQuestion = async (questionText: string) => {
    if (!dataset || !questionText.trim() || sending) return;
    const cleanQ = questionText.trim();
    setSending(true);
    setError(null);
    try {
      const resp = await queryDataset(dataset.dataset_id, cleanQ, {
        mode,
        scope: selectedRowIds.length > 0 ? 'selected' : 'entire',
        selected_row_indices: selectedRowIds,
        selected_columns: selectedColumns,
        chart_context: chartContext,
      });
      const nextTurn: ChatTurn = {
        id: `turn_${Date.now()}`,
        question: cleanQ,
        mode,
        response: resp,
      };
      setTurns((prev) => {
        const updated = [...prev, nextTurn];
        onTurnsChange(updated);
        return updated;
      });
      onLatestResponse(resp);
      setInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query failed.');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (queuedQuestion && dataset) {
      submitQuestion(queuedQuestion);
      onClearQueuedQuestion();
    }
  }, [queuedQuestion, dataset?.dataset_id]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitQuestion(input);
    }
  };

  const handleClear = async () => {
    if (!dataset || !canWrite) return;
    await clearDatasetConversation(dataset.dataset_id);
    setTurns([]);
    onTurnsChange([]);
    onLatestResponse(null);
  };

  // Empty welcome state when no dataset is loaded
  if (!dataset) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 sm:p-10 text-center">
        <div className="max-w-xl w-full rounded-[24px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-8 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#202020] text-[#D2F45C] flex items-center justify-center mx-auto mb-4">
            <Sparkles className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            What would you like to discover?
          </h2>
          <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            {canWrite
              ? 'Upload a CSV file or open a verified sample dataset to start asking natural-language questions, inspecting SQL, and building interactive charts.'
              : 'Your Viewer account can explore datasets explicitly shared with you. Select a shared dataset from the left sidebar when available.'}
          </p>

          {canWrite && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[#202020] text-[#D2F45C] hover:opacity-90 transition"
              >
                <Upload className="w-4 h-4" />
                Upload CSV
              </button>
            </div>
          )}

          {canWrite && samples.length > 0 && (
            <div className="mt-7 pt-6 border-t border-[var(--border-subtle)] text-left">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-3">
                Bundled sample datasets
              </div>
              <div className="grid sm:grid-cols-3 gap-2.5">
                {samples.map((s) => (
                  <button
                    key={s.filename}
                    type="button"
                    onClick={() => onLoadSample(s.filename)}
                    className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-3 hover:border-[var(--accent-teal)] transition"
                  >
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {s.filename}
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--text-secondary)] line-clamp-2">
                      {s.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const suggestions = intelligence?.suggested_questions?.slice(0, 4) || [
    'What is this dataset about?',
    'Show missing values',
    'Detect anomalies',
  ];

  return (
    <div className="h-full flex flex-col">
      {/* Scrollable conversation history */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-6">
        {loadingHistory ? (
          <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Restoring conversation for {dataset.filename}...
          </div>
        ) : turns.length === 0 ? (
          <div className="max-w-2xl mx-auto rounded-[22px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                Analyzing {dataset.filename}
              </h3>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                {dataset.row_count.toLocaleString()} rows × {dataset.column_count} cols
              </span>
            </div>
            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
              {intelligence?.dataset_overview ||
                'Ask any question in plain English. Deterministic SQL handles aggregations and filters; complex phrasing routes to the structured LLM planner.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitQuestion(q)}
                  className="text-xs font-medium px-3 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-subtle)] text-[var(--text-primary)] hover:border-[#258B87] transition"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>{turns.length} analytical turn(s)</span>
              {canWrite && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="hover:text-red-500 transition"
                >
                  Clear conversation
                </button>
              )}
            </div>

            {turns.map((turn) => {
              const r = turn.response;
              const isExpanded = Boolean(expandedEvidence[turn.id]);
              return (
                <div key={turn.id} id={turn.id} className="space-y-3">
                  {/* User message */}
                  <div className="flex justify-end">
                    <div className="max-w-xl rounded-2xl bg-[#202020] text-[#F2F4F4] px-4 py-2.5 text-sm font-medium shadow-sm">
                      {turn.question}
                    </div>
                  </div>

                  {/* Assistant analytical card */}
                  <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                            r.route === 'llm'
                              ? 'bg-[#B3A5ED]/25 text-[#6574D8]'
                              : r.route === 'deterministic'
                                ? 'bg-[#D2F45C]/35 text-[#202020]'
                                : 'bg-amber-500/15 text-amber-600'
                          }`}
                        >
                          {r.route === 'llm'
                            ? 'LLM-Assisted Plan'
                            : r.route === 'deterministic'
                              ? 'Deterministic SQL'
                              : 'Clarification'}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {r.execution_ms} ms
                        </span>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {r.analytical_method}
                      </span>
                    </div>

                    <p className="text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                      {r.answer}
                    </p>

                    {/* Inline chart */}
                    {r.chart && <InlineChart chart={r.chart} />}

                    {/* Compact result table */}
                    {r.rows && r.rows.length > 0 && r.columns && r.columns.length > 0 && (
                      <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead className="bg-[var(--card-subtle)] text-[var(--text-secondary)]">
                            <tr>
                              {r.columns.map((col) => (
                                <th key={col} className="px-3 py-2 font-semibold border-b border-[var(--border-subtle)]">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                            {r.rows.slice(0, 10).map((row, idx) => (
                              <tr key={idx}>
                                {r.columns.map((col) => (
                                  <td key={col} className="px-3 py-1.5 text-[var(--text-primary)]">
                                    {String(row[col] ?? '—')}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Contextual actions */}
                    <div className="mt-3.5 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(r.answer);
                          setCopiedId(turn.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-subtle)] text-[var(--text-secondary)]"
                      >
                        {copiedId === turn.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === turn.id ? 'Copied' : 'Copy'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedEvidence((prev) => ({ ...prev, [turn.id]: !prev[turn.id] }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-subtle)] text-[var(--text-secondary)]"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        How this was calculated
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>

                      {r.chart && (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenChartInStudio(r.chart!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-subtle)] text-[var(--text-secondary)]"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            Open in Chart Studio
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => onPinChart(r.chart!.title, r.chart!)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-subtle)] text-[var(--text-secondary)]"
                            >
                              <Pin className="w-3.5 h-3.5" />
                              Pin
                            </button>
                          )}
                        </>
                      )}

                      {r.rows && r.rows.length > 0 && r.columns && r.columns.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadRowsCsv(`${dataset.filename}_result.csv`, r.columns, r.rows)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-subtle)] text-[var(--text-secondary)]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Export CSV
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="mt-3 rounded-xl bg-[var(--card-subtle)] border border-[var(--border-subtle)] p-3 text-xs space-y-2">
                        <div className="text-[var(--text-secondary)]">
                          <strong>Method:</strong> {r.analytical_method} · <strong>Dataset:</strong>{' '}
                          {r.filename}
                        </div>
                        {r.sql && (
                          <pre className="p-2.5 rounded-lg bg-[#202020] text-[#D2F45C] overflow-x-auto text-[11px]">
                            {r.sql}
                            {r.sql_params?.length ? `\n-- params: ${JSON.stringify(r.sql_params)}` : ''}
                          </pre>
                        )}
                        {r.assumptions?.length > 0 && (
                          <ul className="list-disc pl-4 text-[var(--text-secondary)] space-y-0.5">
                            {r.assumptions.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Sticky bottom composer */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--workspace-bg)] px-4 sm:px-8 py-3.5">
        <div className="max-w-3xl mx-auto">
          {error && (
            <div className="mb-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </div>
          )}

          {selectedRowIds.length > 0 && (
            <div className="mb-2 flex items-center justify-between rounded-xl bg-[#D2F45C]/25 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <span>Scope: {selectedRowIds.length} selected row(s) from Data Explorer</span>
              <button type="button" onClick={onClearSelection} className="underline">
                Reset to entire dataset
              </button>
            </div>
          )}

          <div className="rounded-[18px] bg-[var(--card-bg)] border border-[var(--border-strong)] p-2.5 shadow-sm">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Ask about ${dataset.filename} (Enter to send, Shift+Enter for new line)...`}
              className="w-full resize-none bg-transparent px-2 py-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                {canWrite && (
                  <button
                    type="button"
                    onClick={onOpenUpload}
                    title="Upload CSV"
                    className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                )}
                <div className="inline-flex rounded-lg bg-[var(--card-subtle)] p-0.5 text-[11px] font-semibold">
                  {(['local', 'smart', 'deep'] as AnalysisMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`px-2.5 py-1 rounded-md capitalize transition ${
                        mode === m
                          ? 'bg-[#202020] text-[#D2F45C]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] truncate max-w-[160px]">
                  {dataset.filename}
                </span>
              </div>

              <button
                type="button"
                disabled={sending || !input.trim()}
                onClick={() => submitQuestion(input)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C] hover:opacity-90 disabled:opacity-45 transition"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
