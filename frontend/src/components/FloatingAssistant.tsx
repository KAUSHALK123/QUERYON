import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  PanelRightClose,
  Pin,
  RotateCcw,
  Send,
  Terminal,
  Wrench,
  X,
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
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  clearDatasetConversation,
  createPin,
  getDatasetConversation,
  getDatasetSuggestions,
  queryDataset,
} from '../services/api';
import type {
  AnalysisMode,
  ChartContext,
  ChartType,
  DatasetProfile,
  QueryResponse,
} from '../types/api';
import { QueryonLogo } from './QueryonLogo';

interface FloatingAssistantProps {
  profile: DatasetProfile | null;
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  selectedRowIds: number[];
  selectedColumns: string[];
  onClearSelection: () => void;
  chartContext: ChartContext | null;
  onPinned?: (msg: string) => void;
  queuedQuestion?: string | null;
  onConsumeQueuedQuestion?: () => void;
}

const CHART_COLORS = ['#258B87', '#6574D8', '#52CBD8', '#B3A5ED', '#F27878', '#D2F45C', '#202020'];

const ROUTE_BADGE: Record<QueryResponse['route'], { label: string; style: string }> = {
  deterministic: {
    label: 'Deterministic',
    style: 'bg-[var(--ocean-blue)]/14 text-[var(--ocean-blue)] border-[var(--ocean-blue)]/30',
  },
  llm: {
    label: 'LLM-Assisted',
    style:
      'bg-[var(--turquoise)]/18 text-[var(--ocean-deep)] dark:text-[var(--aqua)] border-[var(--turquoise)]/35',
  },
  clarification: {
    label: 'Clarification',
    style: 'bg-[var(--amber)]/16 text-[var(--amber)] border-[var(--amber)]/35',
  },
  unsupported: {
    label: 'Notice',
    style: 'bg-[var(--coral)]/16 text-[var(--coral)] border-[var(--coral)]/35',
  },
};

const MODES: { id: AnalysisMode; label: string; desc: string }[] = [
  { id: 'local', label: 'Local', desc: '0 LLM calls' },
  { id: 'smart', label: 'Smart', desc: 'Hybrid default' },
  { id: 'deep', label: 'Deep', desc: 'Multi-tool workflow' },
];

function downloadRowsCsv(filename: string, columns: string[], rows: Record<string, unknown>[]) {
  const esc = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const header = columns.map(esc).join(',');
  const body = rows.map((r) => columns.map((c) => esc(r[c])).join(',')).join('\n');
  const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function FloatingAssistant({
  profile,
  open,
  onToggleOpen,
  onClose,
  selectedRowIds,
  selectedColumns,
  onClearSelection,
  chartContext,
  onPinned,
  queuedQuestion,
  onConsumeQueuedQuestion,
}: FloatingAssistantProps) {
  const [mode, setMode] = useState<AnalysisMode>('smart');
  const [expandedWidth, setExpandedWidth] = useState(false);
  const [question, setQuestion] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<QueryResponse[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<number, boolean>>({});
  const [chartOverride, setChartOverride] = useState<Record<number, ChartType>>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);

  // Escape-key dismissal
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Restore dataset-specific conversation & suggestions whenever active dataset changes
  useEffect(() => {
    if (!profile) {
      setHistory([]);
      setSuggestions([]);
      setChatId(null);
      return;
    }

    let active = true;
    setError(null);
    setConfirmClear(false);
    setExpandedEvidence({});

    Promise.all([
      getDatasetConversation(profile.dataset_id),
      getDatasetSuggestions(profile.dataset_id),
    ])
      .then(([conv, suggs]) => {
        if (!active) return;
        setChatId(conv.chat_id);
        const restored = conv.messages
          .filter((m) => m.role === 'assistant' && m.response)
          .map((m) => m.response!);
        setHistory(restored);
        setSuggestions(suggs);
      })
      .catch(() => {
        if (!active) return;
        setHistory([]);
      });

    return () => {
      active = false;
    };
  }, [profile?.dataset_id]);

  // Scroll only the internal conversation body
  useEffect(() => {
    if (open) {
      scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [history.length, open]);

  async function submitQuestion(qText: string) {
    if (!profile) return;
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    try {
      const res = await queryDataset(profile.dataset_id, trimmed, {
        mode,
        chat_id: chatId,
        scope: selectedRowIds.length > 0 ? 'selected' : 'entire',
        selected_row_indices: selectedRowIds,
        selected_columns: selectedColumns,
        chart_context: chartContext,
      });
      setHistory((prev) => [...prev, res]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process question.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open && queuedQuestion && queuedQuestion.trim() && profile) {
      void submitQuestion(queuedQuestion);
      onConsumeQueuedQuestion?.();
    }
  }, [open, queuedQuestion, profile?.dataset_id]);

  async function handleClearConversation() {
    if (!profile) return;
    try {
      const cleared = await clearDatasetConversation(profile.dataset_id);
      setChatId(cleared.chat_id);
      setHistory([]);
      setExpandedEvidence({});
      setConfirmClear(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear conversation.');
    }
  }

  function handleCopySql(sql: string, idx: number) {
    navigator.clipboard.writeText(sql).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  }

  // Collapsed State: Slim Right-Edge Rail with non-sticky Q launcher anchored cleanly at top-right
  if (!open) {
    return (
      <aside
        aria-label="Queryon AI Sidebar Toggle"
        className="w-full lg:w-14 lg:h-full shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-cyan-900/50 bg-[#F3F8FA] dark:bg-[#052434] p-2 flex flex-row lg:flex-col items-center justify-between lg:justify-start gap-2"
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open Queryon AI Sidebar"
          aria-expanded={false}
          title="Open Queryon AI Sidebar"
          className="relative flex items-center justify-center h-10 w-10 rounded-xl bg-white dark:bg-[#07374e] border border-slate-200 dark:border-cyan-800/60 shadow-sm hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ocean-blue)]"
        >
          <QueryonLogo className="w-7 h-7" />
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white/90"
          />
        </button>

        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Ask Q
        </span>
      </aside>
    );
  }

  // Expanded State: Dedicated Adjacent Right AI Sidebar (viewport-height locked so chat input is always visible)
  return (
    <aside
      aria-label="Queryon Dedicated AI Sidebar"
      className={`w-full shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-cyan-900/50 bg-[#F7FBFC] dark:bg-[#052536] flex flex-col overflow-hidden transition-all duration-200 h-[580px] lg:h-full min-h-0 ${
        expandedWidth ? 'lg:w-[500px] xl:w-[560px]' : 'lg:w-[375px] xl:w-[410px]'
      }`}
    >
      {/* Sidebar Header */}
      <div className="shrink-0 px-4 py-3 border-b border-[var(--glass-border-subtle)] bg-white/75 dark:bg-[#062d40]/85 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onToggleOpen}
              title="Collapse AI sidebar"
              className="relative flex items-center justify-center rounded-lg p-0.5 cursor-pointer hover:opacity-80"
            >
              <QueryonLogo className="w-7 h-7" />
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-red-500 ring-1 ring-white"
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="queryon-wordmark text-[1.25rem]">Queryon</span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--ocean-blue)]/14 text-[var(--ocean-blue)] dark:text-[var(--aqua)]">
                  AI Sidebar
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                {profile
                  ? `${profile.filename} · ${profile.row_count.toLocaleString()} rows`
                  : 'No dataset selected'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {profile && history.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                title="Clear dataset conversation"
                aria-label="Clear dataset conversation"
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--coral)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpandedWidth((w) => !w)}
              title={expandedWidth ? 'Standard sidebar width' : 'Widen AI sidebar'}
              aria-label={expandedWidth ? 'Standard sidebar width' : 'Widen AI sidebar'}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {expandedWidth ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Collapse AI Sidebar (Esc)"
              aria-label="Collapse AI Sidebar"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {confirmClear && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--coral)]/12 border border-[var(--coral)]/35 px-3 py-1.5 text-xs">
            <span>Clear chat for {profile?.filename}?</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => void handleClearConversation()}
                className="rounded-lg bg-[var(--coral)] text-white px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Mode Selector + Active Context Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg p-0.5 bg-white/75 dark:bg-[#042333]/80 border border-[var(--glass-border-subtle)]">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                title={m.desc}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  mode === m.id
                    ? 'bg-[var(--ocean-deep)] text-[var(--pearl)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
            {chartContext && (
              <span className="rounded-full bg-[var(--ocean-blue)]/14 text-[var(--ocean-blue)] dark:text-[var(--aqua)] px-2 py-0.5">
                Chart: {chartContext.chart_type} ({chartContext.x_column})
              </span>
            )}
            {(selectedRowIds.length > 0 || selectedColumns.length > 0) && (
              <button
                type="button"
                onClick={onClearSelection}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--ocean-deep)] text-[var(--pearl)] px-2 py-0.5 cursor-pointer"
                title="Click to reset selection scope"
              >
                Scope: {selectedRowIds.length > 0 ? `${selectedRowIds.length} rows` : 'all rows'}
                {selectedColumns.length > 0 ? `, ${selectedColumns.length} cols` : ''}
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Conversation History */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-white/55 dark:bg-[#042535]/75">
        {!profile ? (
          <div className="py-12 text-center space-y-2">
            <Terminal className="w-6 h-6 text-[var(--ocean-blue)] mx-auto" />
            <div className="text-xs font-bold text-[var(--text-primary)]">
              Upload or select a CSV dataset first
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Each dataset keeps its own independent analytical conversation.
            </p>
          </div>
        ) : history.length === 0 ? (
          <div className="py-4 space-y-3">
            <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Ask anything about <strong className="text-[var(--text-primary)]">{profile.filename}</strong> —
              what the report is about, metrics, breakdowns, trends, anomalies, or the active chart.
            </div>
            {suggestions.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Suggested Questions
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={loading}
                      onClick={() => void submitQuestion(s)}
                      className="text-left rounded-xl border border-[var(--glass-border-subtle)] bg-white/85 dark:bg-[#07374e]/90 hover:border-[var(--ocean-blue)] hover:bg-[var(--ocean-blue)]/10 px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          history.map((item, idx) => {
            const badge = ROUTE_BADGE[item.route];
            const isExpanded = Boolean(expandedEvidence[idx]);
            return (
              <div
                key={`${item.question}-${idx}`}
                className="rounded-2xl border border-[var(--glass-border-subtle)] bg-white/85 dark:bg-[#073348]/90 p-3.5 space-y-2.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    {item.question}
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.style}`}
                  >
                    {badge.label}
                  </span>
                </div>

                {item.workflow_steps && item.workflow_steps.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--ocean-blue)]/10 px-2 py-1">
                    <Wrench className="w-3 h-3 text-[var(--ocean-blue)] shrink-0" />
                    {item.workflow_steps.map((st, sIdx) => (
                      <span
                        key={sIdx}
                        className="rounded bg-white/80 dark:bg-[#052738] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-primary)]"
                      >
                        {st.tool}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                  {item.answer}
                </p>

                {item.route === 'clarification' && item.clarification_options.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.clarification_options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => void submitQuestion(`${item.question} (${opt})`)}
                        className="rounded-lg bg-[var(--ocean-deep)] text-[var(--pearl)] px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                {item.data_quality_warnings.length > 0 && (
                  <div className="rounded-lg bg-[var(--amber)]/14 px-2.5 py-1.5 text-[11px] flex items-start gap-1.5 text-[var(--text-primary)]">
                    <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)] shrink-0 mt-0.5" />
                    <span>{item.data_quality_warnings[0]}</span>
                  </div>
                )}

                {item.rows.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[var(--glass-border-subtle)] max-h-40 bg-white/60 dark:bg-[#052536]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[var(--text-primary)]/[0.05]">
                        <tr>
                          {item.columns.map((c) => (
                            <th key={c} className="py-1.5 px-2 font-semibold text-[var(--text-muted)]">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--glass-border-subtle)] tabular-nums">
                        {item.rows.slice(0, 8).map((row, rIdx) => (
                          <tr key={rIdx}>
                            {item.columns.map((c) => (
                              <td key={c} className="py-1 px-2 text-[var(--text-primary)]">
                                {row[c] === null || row[c] === undefined ? 'NULL' : String(row[c])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {item.chart && item.chart.data.length > 0 && (() => {
                  const activeChartType = chartOverride[idx] ?? item.chart.chart_type;
                  return (
                    <div className="space-y-1">
                      <div className="flex justify-end gap-1">
                        {(['bar', 'line', 'pie'] as ChartType[]).map((ct) => (
                          <button
                            key={ct}
                            type="button"
                            onClick={() => setChartOverride((p) => ({ ...p, [idx]: ct }))}
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase cursor-pointer ${
                              activeChartType === ct
                                ? 'bg-[var(--ocean-deep)] text-[var(--pearl)]'
                                : 'bg-[var(--text-primary)]/8 text-[var(--text-secondary)]'
                            }`}
                          >
                            {ct}
                          </button>
                        ))}
                      </div>
                      <div className="h-36 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          {activeChartType === 'line' ? (
                            <LineChart data={item.chart.data}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(16,45,56,0.1)" />
                              <XAxis dataKey="x" tick={{ fontSize: 10 }} />
                              <YAxis tick={{ fontSize: 10 }} />
                              <Tooltip />
                              <Line type="monotone" dataKey="y" stroke="#087EA4" strokeWidth={2} />
                            </LineChart>
                          ) : activeChartType === 'pie' ? (
                            <PieChart>
                              <Tooltip />
                              <Pie data={item.chart.data} dataKey="y" nameKey="x" cx="50%" cy="50%" outerRadius={52}>
                                {item.chart.data.map((_, cIdx) => (
                                  <Cell key={cIdx} fill={CHART_COLORS[cIdx % CHART_COLORS.length]} />
                                ))}
                              </Pie>
                            </PieChart>
                          ) : (
                            <BarChart data={item.chart.data}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(16,45,56,0.1)" />
                              <XAxis dataKey="x" tick={{ fontSize: 10 }} />
                              <YAxis tick={{ fontSize: 10 }} />
                              <Tooltip />
                              <Bar dataKey="y" fill="#087EA4" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          )}
                        </ResponsiveContainer>
                      </div>
                    </div>
                  );
                })()}

                {/* Evidence + Actions */}
                <div className="pt-1.5 border-t border-[var(--glass-border-subtle)] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedEvidence((prev) => ({ ...prev, [idx]: !prev[idx] }))
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ocean-blue)] dark:text-[var(--aqua)] cursor-pointer"
                  >
                    <Code2 className="w-3 h-3" />
                    {isExpanded ? 'Hide Evidence' : 'How calculated'}
                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void createPin({
                          dataset_id: profile.dataset_id,
                          title: item.question,
                          item_type: 'answer',
                          payload: { answer: item.answer },
                        }).then(() => onPinned?.('Pinned answer to Overview.'));
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[var(--glass-border-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] cursor-pointer"
                    >
                      <Pin className="w-2.5 h-2.5" /> Pin
                    </button>
                    {item.rows.length > 0 && item.columns.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadRowsCsv(`queryon_${idx + 1}.csv`, item.columns, item.rows)
                        }
                        className="inline-flex items-center gap-1 rounded border border-[var(--glass-border-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] cursor-pointer"
                      >
                        <Download className="w-2.5 h-2.5" /> CSV
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="rounded-lg bg-[var(--text-primary)]/[0.04] p-2.5 text-[11px] space-y-1.5">
                    <div>
                      <strong>Method:</strong> {item.analytical_method} ·{' '}
                      <strong>Scope:</strong> {String(item.provenance?.scope ?? item.scope ?? 'entire')} ·{' '}
                      <strong>Time:</strong> {item.execution_ms} ms
                    </div>
                    {item.sql && (
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <strong>SQL:</strong>
                          <button
                            type="button"
                            onClick={() => handleCopySql(item.sql!, idx)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--ocean-blue)] dark:text-[var(--aqua)] cursor-pointer"
                          >
                            {copiedIdx === idx ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedIdx === idx ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <pre className="overflow-x-auto rounded bg-[var(--ocean-deep)] text-[var(--pearl)] p-2 font-mono text-[10px]">
                          {item.sql}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        {loading && (
          <div className="rounded-xl bg-white/80 dark:bg-[#07374e] p-3 text-xs text-[var(--text-secondary)] animate-pulse">
            Analyzing {profile?.filename}...
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-[var(--coral)]/12 border border-[var(--coral)]/35 p-2.5 text-xs text-[var(--text-primary)]">
            {error}
          </div>
        )}
        <div ref={scrollBottomRef} />
      </div>

      {/* Bottom Composer Bar inside Sidebar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="shrink-0 p-3 border-t border-[var(--glass-border-subtle)] bg-white/75 dark:bg-[#062d40]/90 flex items-center gap-2"
      >
        <input
          type="text"
          disabled={!profile || loading}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            profile
              ? `Ask about ${profile.filename}...`
              : 'Upload a CSV to ask questions...'
          }
          aria-label="Ask Queryon message input"
          className="flex-1 rounded-xl border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083c54] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ocean-blue)]"
        />
        <button
          type="submit"
          disabled={!profile || loading || !question.trim()}
          aria-label="Send question"
          className="inline-flex items-center justify-center rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-3 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
}
