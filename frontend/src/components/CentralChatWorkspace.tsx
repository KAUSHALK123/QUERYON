import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowUp,
  BarChart3,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Database,
  Download,
  GitCompare,
  Loader2,
  Paperclip,
  Pin,
  Plus,
  Sparkles,
  Upload,
  Workflow,
  Wrench,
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
  compareCharts,
  downloadCustomPdfReport,
  downloadPdfReport,
  getDatasetConversation,
  listWorkflows,
  queryDataset,
  runWorkflow,
} from '../services/api';
import type {
  AnalysisMode,
  ChartComparisonResult,
  ChartContext,
  ChartResponse,
  DatasetIntelligenceProfile,
  DatasetProfile,
  QueryResponse,
  SampleDatasetInfo,
  WorkflowDef,
  WorkflowRunResult,
} from '../types/api';
import { CodeInspector } from './CodeInspector';
import { SavedPromptsPanel } from './SavedPromptsPanel';

const CHART_COLORS = ['#258B87', '#6574D8', '#52CBD8', '#B3A5ED', '#F27878', '#D2F45C', '#202020'];

export interface ChatTurn {
  id: string;
  question: string;
  mode: AnalysisMode;
  response?: QueryResponse;
  workflowRun?: WorkflowRunResult;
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
  onNavigateView: (view: 'charts' | 'explorer' | 'quality' | 'workflows') => void;
  onOpenChartInStudio: (chart: ChartResponse) => void;
  onOpenChartsInStudio?: (charts: ChartResponse[]) => void;
  onPinChart: (title: string, chart: ChartResponse) => void;
  onTurnsChange: (turns: ChatTurn[]) => void;
  externalTurn?: ChatTurn | null;
  onLatestResponse: (resp: QueryResponse | null) => void;
  onLatestWorkflowRun: (run: WorkflowRunResult | null) => void;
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
    <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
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
  onNavigateView,
  onOpenChartInStudio,
  onOpenChartsInStudio,
  onPinChart,
  onTurnsChange,
  externalTurn,
  onLatestResponse,
  onLatestWorkflowRun,
}: CentralChatWorkspaceProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AnalysisMode>('smart');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openCodeIds, setOpenCodeIds] = useState<Record<string, boolean>>({});
  const [chartComparisons, setChartComparisons] = useState<Record<string, ChartComparisonResult>>({});
  const [comparingTurnId, setComparingTurnId] = useState<string | null>(null);

  // Compact composer popovers
  const [toolsOpen, setToolsOpen] = useState(false);
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [workflowList, setWorkflowList] = useState<{ prebuilt: WorkflowDef[]; custom: WorkflowDef[] }>({
    prebuilt: [],
    custom: [],
  });

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    listWorkflows()
      .then((res) => setWorkflowList({ prebuilt: res.prebuilt, custom: res.custom }))
      .catch(() => {});
  }, []);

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
        onLatestResponse(rebuilt.length ? rebuilt[rebuilt.length - 1].response ?? null : null);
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
    if (externalTurn) {
      setTurns((prev) => {
        if (prev.some((t) => t.id === externalTurn.id)) return prev;
        const updated = [...prev, externalTurn];
        onTurnsChange(updated);
        return updated;
      });
    }
  }, [externalTurn?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, sending]);

  // Auto-expand textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [input]);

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
      const turnId = `turn_${turns.length * 2}`;
      const nextTurn: ChatTurn = {
        id: turnId,
        question: cleanQ,
        mode,
        response: resp,
      };
      if (/\b(sql|python|pandas|code|script)\b/i.test(cleanQ)) {
        setOpenCodeIds((prev) => ({ ...prev, [turnId]: true }));
      }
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

  const handleRunWorkflowInline = async (wf: WorkflowDef) => {
    if (!dataset || sending) return;
    setWorkflowsOpen(false);
    setSending(true);
    setError(null);
    try {
      const runRes = await runWorkflow(wf.workflow_id, { dataset_id: dataset.dataset_id });
      const nextTurn: ChatTurn = {
        id: `turn_wf_${Date.now()}`,
        question: `Run workflow: ${wf.name}`,
        mode: 'local',
        workflowRun: runRes,
      };
      setTurns((prev) => {
        const updated = [...prev, nextTurn];
        onTurnsChange(updated);
        return updated;
      });
      onLatestWorkflowRun(runRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow failed.');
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
              ? 'Upload a CSV file or open a verified sample dataset to start asking natural-language questions, inspecting SQL/Python, and running workflows.'
              : 'Your Viewer account can explore datasets explicitly shared with you. Select a shared dataset from the left sidebar.'}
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
                    className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-3 hover:border-[#258B87] transition"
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
      {/* Centered Scrollable Conversation Column (920px max) */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 pt-6 pb-8">
        <div className="max-w-[920px] w-full mx-auto space-y-7">
          {loadingHistory ? (
            <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Restoring conversation for {dataset.filename}...
            </div>
          ) : turns.length === 0 ? (
            <div className="rounded-[22px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-6">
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
            <>
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>{turns.length} turn(s) · {dataset.filename}</span>
                {canWrite && (
                  <button type="button" onClick={handleClear} className="hover:text-red-500 transition">
                    Clear conversation
                  </button>
                )}
              </div>

              {turns.map((turn) => {
                // Workflow run turn rendered inline
                if (turn.workflowRun) {
                  const wf = turn.workflowRun;
                  return (
                    <div key={turn.id} id={turn.id} className="space-y-3">
                      <div className="flex justify-end">
                        <div className="max-w-xl rounded-2xl bg-[#202020] text-[#F2F4F4] px-4 py-2.5 text-sm font-medium">
                          {turn.question}
                        </div>
                      </div>
                      <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#258B87] flex items-center gap-1.5">
                            <Workflow className="w-4 h-4" />
                            {wf.workflow_name} · {wf.status}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {wf.duration_ms} ms · {wf.llm_calls} LLM calls
                          </span>
                        </div>
                        <p className="text-sm text-[var(--text-primary)]">{wf.summary}</p>
                        <div className="space-y-1.5 text-xs">
                          {wf.trace.map((st) => (
                            <div
                              key={st.step_number}
                              className="flex items-center justify-between rounded-xl bg-[var(--card-subtle)] px-3 py-2"
                            >
                              <span className="flex items-center gap-2">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                <strong>{st.tool_name}</strong>
                                <span className="text-[var(--text-secondary)]">— {st.summary}</span>
                              </span>
                              <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                                {st.duration_ms} ms
                              </span>
                            </div>
                          ))}
                        </div>
                        {wf.charts?.map((c, idx) => (
                          <InlineChart key={idx} chart={c} />
                        ))}
                      </div>
                    </div>
                  );
                }

                const r = turn.response!;
                const codeOpen = Boolean(openCodeIds[turn.id]);

                return (
                  <div key={turn.id} id={turn.id} className="space-y-3">
                    {/* User bubble right-aligned inside centered column */}
                    <div className="flex justify-end">
                      <div className="max-w-xl rounded-2xl bg-[#202020] text-[#F2F4F4] px-4 py-2.5 text-sm font-medium">
                        {turn.question}
                      </div>
                    </div>

                    {/* Clean ChatGPT/Julius-style conversational assistant output */}
                    <div className="space-y-3 pl-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`font-bold px-2.5 py-0.5 rounded-full ${
                            r.route === 'llm'
                              ? 'bg-[#B3A5ED]/25 text-[#6574D8]'
                              : r.route === 'deterministic'
                                ? 'bg-[#D2F45C]/45 text-[#202020]'
                                : 'bg-amber-500/15 text-amber-600'
                          }`}
                        >
                          {r.route === 'llm'
                            ? 'LLM-Assisted'
                            : r.route === 'deterministic'
                              ? 'Deterministic'
                              : 'Clarification'}
                        </span>
                        <span className="text-[var(--text-muted)]">
                          Engine: {r.engine_used || 'duckdb'} · {r.execution_ms} ms
                        </span>
                      </div>

                      <p className="text-[15px] text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                        {r.answer}
                      </p>

                      {Boolean(r.provenance?.pdf_report_ready) && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              void downloadCustomPdfReport(dataset.dataset_id, dataset.filename, {
                                include_charts: r.provenance?.include_charts !== false,
                                charts:
                                  r.charts && r.charts.length > 0
                                    ? r.charts
                                    : r.chart
                                    ? [r.chart]
                                    : undefined,
                                comparison_result: chartComparisons[turn.id] as unknown as
                                  | Record<string, unknown>
                                  | undefined,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C] hover:opacity-90 transition"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {r.provenance?.include_charts === false
                              ? 'Download Stats-Only PDF Report'
                              : 'Download PDF Report'}
                          </button>
                        </div>
                      )}

                      {r.charts && r.charts.length > 1 ? (
                        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[var(--text-primary)]">
                              Multi-Chart Analysis ({r.charts.length} charts)
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenChartsInStudio?.(r.charts!)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#202020] text-[#D2F45C] hover:opacity-90"
                              >
                                <Plus className="w-3 h-3" /> Add chart
                              </button>
                              <button
                                type="button"
                                disabled={comparingTurnId === turn.id}
                                onClick={async () => {
                                  setComparingTurnId(turn.id);
                                  try {
                                    const cmp = await compareCharts(r.charts!);
                                    setChartComparisons((prev) => ({ ...prev, [turn.id]: cmp }));
                                  } finally {
                                    setComparingTurnId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-subtle)] hover:border-[#258B87]"
                              >
                                <GitCompare className="w-3 h-3 text-[#258B87]" />
                                {comparingTurnId === turn.id ? 'Comparing…' : 'Compare charts'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenChartsInStudio?.(r.charts!)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-subtle)] hover:border-[#258B87]"
                              >
                                <BarChart3 className="w-3 h-3" /> Open in Chart Studio
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadCustomPdfReport(
                                    dataset.dataset_id,
                                    dataset.filename,
                                    {
                                      include_charts: true,
                                      charts: r.charts!,
                                      comparison_result: chartComparisons[turn.id] as unknown as
                                        | Record<string, unknown>
                                        | undefined,
                                    }
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-subtle)] hover:border-[#258B87]"
                              >
                                <Download className="w-3 h-3" /> PDF
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            {r.charts.map((ch, cIdx) => (
                              <InlineChart key={cIdx} chart={ch} />
                            ))}
                          </div>

                          {chartComparisons[turn.id] && (
                            <div className="rounded-xl border border-[#258B87]/30 bg-[var(--card-subtle)] p-3 space-y-2 text-xs">
                              <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                                <GitCompare className="w-3.5 h-3.5 text-[#258B87]" />
                                <span>Chart Comparison</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700">
                                  {chartComparisons[turn.id].compatible ? 'Compatible' : 'Incompatible'}
                                </span>
                              </div>
                              <p className="text-[var(--text-secondary)] leading-relaxed">
                                {chartComparisons[turn.id].summary}
                              </p>
                            </div>
                          )}
                        </div>
                      ) : (
                        r.chart && <InlineChart chart={r.chart} />
                      )}

                      {r.rows && r.rows.length > 0 && r.columns && r.columns.length > 0 && (
                        <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)]">
                          <table className="w-full text-xs text-left border-collapse">
                            <thead className="bg-[var(--card-subtle)] text-[var(--text-secondary)]">
                              <tr>
                                {r.columns.map((col) => (
                                  <th
                                    key={col}
                                    className="px-3.5 py-2.5 font-semibold border-b border-[var(--border-subtle)]"
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                              {r.rows.slice(0, 10).map((row, idx) => (
                                <tr key={idx}>
                                  {r.columns.map((col) => (
                                    <td key={col} className="px-3.5 py-2 text-[var(--text-primary)]">
                                      {String(row[col] ?? '—')}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Compact Answer Action Bar */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(r.answer);
                            setCopiedId(turn.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-bg)] text-[var(--text-secondary)]"
                        >
                          {copiedId === turn.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === turn.id ? 'Copied' : 'Copy'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenCodeIds((prev) => ({ ...prev, [turn.id]: !prev[turn.id] }))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-bg)] text-[var(--text-secondary)]"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          {codeOpen ? 'Hide code' : 'View code'}
                        </button>

                        {r.chart && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenChartInStudio(r.chart!)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-bg)] text-[var(--text-secondary)]"
                            >
                              <BarChart3 className="w-3.5 h-3.5" />
                              Chart Studio
                            </button>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => onPinChart(r.chart!.title, r.chart!)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-bg)] text-[var(--text-secondary)]"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--card-bg)] text-[var(--text-secondary)]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            CSV
                          </button>
                        )}
                      </div>

                      {codeOpen && <CodeInspector response={r} />}
                    </div>
                  </div>
                );
              })}
            </>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Centered Sticky Bottom Composer */}
      <div className="shrink-0 bg-[var(--workspace-bg)] px-4 sm:px-8 pb-4 pt-2">
        <div className="max-w-[920px] w-full mx-auto relative">
          {error && (
            <div className="mb-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </div>
          )}

          {selectedRowIds.length > 0 && (
            <div className="mb-2 flex items-center justify-between rounded-xl bg-[#D2F45C]/30 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <span>Scope: {selectedRowIds.length} selected row(s) from Data Explorer</span>
              <button type="button" onClick={onClearSelection} className="underline">
                Reset scope
              </button>
            </div>
          )}

          {/* Tools Dropdown */}
          {toolsOpen && (
            <div className="absolute bottom-full mb-2 left-10 z-30 w-64 rounded-2xl border border-[var(--border-strong)] bg-[var(--card-bg)] shadow-xl p-2 text-xs space-y-0.5">
              {[
                { label: 'Analyze dataset', fn: () => submitQuestion('What is this dataset about?') },
                { label: 'Generate chart', fn: () => onNavigateView('charts') },
                { label: 'Check data quality', fn: () => onNavigateView('quality') },
                { label: 'Detect anomalies', fn: () => submitQuestion('Detect anomalies in this dataset') },
                { label: 'Explore data table', fn: () => onNavigateView('explorer') },
                ...(canWrite
                  ? [{ label: 'Clean / join data', fn: () => onNavigateView('quality') }]
                  : []),
                {
                  label: 'Generate PDF report',
                  fn: () => void downloadPdfReport(dataset.dataset_id, dataset.filename),
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    item.fn();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--card-subtle)] font-medium text-[var(--text-primary)]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Workflows Dropdown */}
          {workflowsOpen && (
            <div className="absolute bottom-full mb-2 left-36 z-30 w-72 rounded-2xl border border-[var(--border-strong)] bg-[var(--card-bg)] shadow-xl p-2 text-xs space-y-1 max-h-72 overflow-y-auto">
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase text-[var(--text-muted)]">
                Quick Run Workflow
              </div>
              {workflowList.prebuilt.map((wf) => (
                <button
                  key={wf.workflow_id}
                  type="button"
                  onClick={() => void handleRunWorkflowInline(wf)}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--card-subtle)]"
                >
                  <div className="font-semibold text-[var(--text-primary)]">{wf.name}</div>
                  <div className="text-[10px] text-[var(--text-secondary)] line-clamp-1">
                    {wf.description}
                  </div>
                </button>
              ))}
              {workflowList.custom.map((wf) => (
                <button
                  key={wf.workflow_id}
                  type="button"
                  onClick={() => void handleRunWorkflowInline(wf)}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--card-subtle)]"
                >
                  <div className="font-semibold text-[#258B87]">{wf.name}</div>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setWorkflowsOpen(false);
                  onNavigateView('workflows');
                }}
                className="w-full text-center py-2 rounded-xl bg-[#202020] text-[#D2F45C] font-bold mt-1"
              >
                Open Workflow Studio
              </button>
            </div>
          )}

          <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--border-strong)] px-3.5 py-2.5 shadow-sm">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              title="Press Enter to send, Shift+Enter for new line"
              placeholder="Ask anything about your data..."
              className="w-full resize-none bg-transparent py-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-subtle)] text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {canWrite && (
                  <button
                    type="button"
                    onClick={onOpenUpload}
                    title="Attach / Upload CSV"
                    className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                )}

                {/* Compact AI Mode Selector */}
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as AnalysisMode)}
                  title="Local: 0 LLM calls | Smart: deterministic + LLM fallback | Deep: multi-step"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--card-subtle)] px-2 py-1 text-[11px] font-bold text-[var(--text-primary)] cursor-pointer"
                >
                  <option value="local">Local</option>
                  <option value="smart">Smart</option>
                  <option value="deep">Deep</option>
                </select>

                {/* Analytical Engine Indicator */}
                <span
                  title="Auto routes SQL calculations to DuckDB and quality/anomalies/correlations to Pandas"
                  className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-[var(--card-subtle)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  <Database className="w-3 h-3 text-[#258B87]" />
                  Auto · DuckDB
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen((o) => !o);
                    setWorkflowsOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                >
                  <Wrench className="w-3 h-3" />
                  Tools
                  <ChevronDown className="w-3 h-3" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setWorkflowsOpen((o) => !o);
                    setToolsOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                >
                  <Workflow className="w-3 h-3" />
                  Workflows
                  <ChevronDown className="w-3 h-3" />
                </button>

                <button
                  type="button"
                  onClick={() => setPromptsOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                >
                  <Bookmark className="w-3 h-3" />
                  Prompts
                </button>
              </div>

              <button
                type="button"
                disabled={sending || !input.trim()}
                onClick={() => submitQuestion(input)}
                title="Send (Enter)"
                className="w-8 h-8 rounded-full bg-[#202020] text-[#D2F45C] flex items-center justify-center hover:opacity-90 disabled:opacity-40 transition"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      <SavedPromptsPanel
        open={promptsOpen}
        canWrite={canWrite}
        onClose={() => setPromptsOpen(false)}
        onInsertPrompt={(text) => setInput(text)}
      />
    </div>
  );
}
