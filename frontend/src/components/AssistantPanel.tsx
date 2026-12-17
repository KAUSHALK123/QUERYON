import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Cpu,
  Download,
  Edit3,
  MessageSquarePlus,
  Pin,
  Send,
  Terminal,
  Trash2,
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
  attachDatasetToChat,
  createChat,
  createPin,
  deleteChat,
  getDatasetSuggestions,
  listChats,
  queryDataset,
  renameChat,
} from '../services/api';
import type {
  AnalysisMode,
  ChartType,
  ChatWorkspace,
  DatasetProfile,
  QueryResponse,
} from '../types/api';
import { GlassPanel } from './GlassPanel';

interface AssistantPanelProps {
  profile: DatasetProfile;
  datasets: DatasetProfile[];
  onSelectDataset: (datasetId: string) => void;
  selectedRowIds?: number[];
  onClearSelectedRows?: () => void;
  onPinned?: (msg: string) => void;
  initialQuestion?: string | null;
  onConsumeInitialQuestion?: () => void;
}

const CHART_COLORS = ['#087EA4', '#28B8C4', '#063B54', '#80DDE2', '#D99A42', '#CC7264'];

const ROUTE_BADGE: Record<QueryResponse['route'], { label: string; style: string }> = {
  deterministic: {
    label: 'Deterministic Analysis',
    style: 'bg-[var(--ocean-blue)]/14 text-[var(--ocean-blue)] border-[var(--ocean-blue)]/30',
  },
  llm: {
    label: 'LLM-Assisted Analysis',
    style:
      'bg-[var(--turquoise)]/18 text-[var(--ocean-deep)] dark:text-[var(--aqua)] border-[var(--turquoise)]/35',
  },
  clarification: {
    label: 'Clarification Needed',
    style: 'bg-[var(--amber)]/16 text-[var(--amber)] border-[var(--amber)]/35',
  },
  unsupported: {
    label: 'Unsupported / Unavailable',
    style: 'bg-[var(--coral)]/16 text-[var(--coral)] border-[var(--coral)]/35',
  },
};

const MODES: { id: AnalysisMode; label: string; desc: string }[] = [
  { id: 'local', label: 'Local', desc: '0 LLM calls · Rules + DuckDB only' },
  { id: 'smart', label: 'Smart', desc: 'Default · Rules first, LLM fallback' },
  { id: 'deep', label: 'Deep', desc: 'Multi-tool workflow + grounded synthesis' },
];

function downloadRowsCsv(filename: string, columns: string[], rows: Record<string, unknown>[]) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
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

export function AssistantPanel({
  profile,
  datasets,
  onSelectDataset,
  selectedRowIds = [],
  onClearSelectedRows,
  onPinned,
  initialQuestion,
  onConsumeInitialQuestion,
}: AssistantPanelProps) {
  const [chats, setChats] = useState<ChatWorkspace[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [mode, setMode] = useState<AnalysisMode>('smart');
  const [question, setQuestion] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<QueryResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<number, boolean>>({});
  const [chartOverride, setChartOverride] = useState<Record<number, ChartType>>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  // Load chats from SQLite on mount
  useEffect(() => {
    listChats()
      .then(async (existing) => {
        if (existing.length > 0) {
          setChats(existing);
          const first = existing[0];
          setActiveChatId(first.chat_id);
          const responses = first.messages
            .filter((m) => m.role === 'assistant' && m.response)
            .map((m) => m.response!)
            .reverse();
          setHistory(responses);
        } else {
          const created = await createChat({
            dataset_id: profile.dataset_id,
            title: `${profile.filename} Analysis`,
          });
          setChats([created]);
          setActiveChatId(created.chat_id);
          setHistory([]);
        }
      })
      .catch(() => {
        setChats([]);
      });
  }, []);

  // Refresh suggestions when active dataset changes
  useEffect(() => {
    getDatasetSuggestions(profile.dataset_id)
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
  }, [profile.dataset_id]);

  const activeChat = chats.find((c) => c.chat_id === activeChatId) ?? null;

  async function handleNewChat() {
    try {
      const created = await createChat({
        dataset_id: profile.dataset_id,
        title: `${profile.filename} Chat ${chats.length + 1}`,
      });
      setChats((prev) => [created, ...prev]);
      setActiveChatId(created.chat_id);
      setHistory([]);
      setExpandedEvidence({});
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create chat.');
    }
  }

  function handleSelectChat(chat: ChatWorkspace) {
    setActiveChatId(chat.chat_id);
    const responses = chat.messages
      .filter((m) => m.role === 'assistant' && m.response)
      .map((m) => m.response!)
      .reverse();
    setHistory(responses);
    setExpandedEvidence({});
    setError(null);
    if (chat.dataset_id && datasets.some((d) => d.dataset_id === chat.dataset_id)) {
      onSelectDataset(chat.dataset_id);
    }
  }

  async function handleAttachCurrentDataset() {
    if (!activeChatId) return;
    try {
      const updated = await attachDatasetToChat(activeChatId, profile.dataset_id);
      setChats((prev) => prev.map((c) => (c.chat_id === updated.chat_id ? updated : c)));
    } catch {
      // ignore
    }
  }

  async function handleRenameSubmit(chatId: string) {
    if (!renameText.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      const updated = await renameChat(chatId, renameText.trim());
      setChats((prev) => prev.map((c) => (c.chat_id === updated.chat_id ? updated : c)));
    } finally {
      setRenamingId(null);
    }
  }

  async function handleDeleteChat(chatId: string) {
    try {
      await deleteChat(chatId);
      setChats((prev) => {
        const remaining = prev.filter((c) => c.chat_id !== chatId);
        if (activeChatId === chatId) {
          const next = remaining[0] ?? null;
          setActiveChatId(next?.chat_id ?? null);
          setHistory(
            next
              ? next.messages
                  .filter((m) => m.role === 'assistant' && m.response)
                  .map((m) => m.response!)
                  .reverse()
              : []
          );
        }
        return remaining;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete chat.');
    }
  }

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);

    try {
      let targetChatId = activeChatId;
      if (!targetChatId) {
        const created = await createChat({
          dataset_id: profile.dataset_id,
          title: `${profile.filename} Analysis`,
        });
        setChats((prev) => [created, ...prev]);
        targetChatId = created.chat_id;
        setActiveChatId(targetChatId);
      } else if (activeChat && activeChat.dataset_id !== profile.dataset_id) {
        await attachDatasetToChat(targetChatId, profile.dataset_id);
      }

      const res = await queryDataset(profile.dataset_id, trimmed, {
        mode,
        chat_id: targetChatId,
        scope: selectedRowIds.length > 0 ? 'selected' : 'entire',
        selected_row_indices: selectedRowIds,
      });
      setHistory((prev) => [res, ...prev]);
      setQuestion('');

      // Sync persisted chats list
      listChats().then(setChats).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query execution failed.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialQuestion && initialQuestion.trim()) {
      void submitQuestion(initialQuestion);
      onConsumeInitialQuestion?.();
    }
  }, [initialQuestion]);

  function handleCopySql(sql: string, idx: number) {
    navigator.clipboard.writeText(sql).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  }

  return (
    <div className="space-y-4">
      {/* Multi-Chat Workspace Bar */}
      <GlassPanel variant="glass" className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-0.5">
          <button
            type="button"
            onClick={() => void handleNewChat()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-3 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer shrink-0"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            New Chat
          </button>

          {chats.map((chat) => {
            const isActive = chat.chat_id === activeChatId;
            return (
              <div
                key={chat.chat_id}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs transition-colors shrink-0 ${
                  isActive
                    ? 'bg-[var(--ocean-blue)]/18 border-[var(--ocean-blue)]/45 text-[var(--text-primary)] font-semibold'
                    : 'bg-white/30 dark:bg-black/20 border-[var(--glass-border)] text-[var(--text-secondary)]'
                }`}
              >
                {renamingId === chat.chat_id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRenameSubmit(chat.chat_id);
                    }}
                  >
                    <input
                      autoFocus
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onBlur={() => void handleRenameSubmit(chat.chat_id)}
                      className="w-28 bg-transparent text-xs focus:outline-none"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSelectChat(chat)}
                    className="max-w-[140px] truncate cursor-pointer"
                    title={`${chat.title}${chat.dataset_filename ? ` (${chat.dataset_filename})` : ''}`}
                  >
                    {chat.title}
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Rename chat"
                  onClick={() => {
                    setRenamingId(chat.chat_id);
                    setRenameText(chat.title);
                  }}
                  className="opacity-60 hover:opacity-100 p-0.5 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label="Delete chat"
                  onClick={() => void handleDeleteChat(chat.chat_id)}
                  className="opacity-60 hover:opacity-100 hover:text-[var(--coral)] p-0.5 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* AI Analysis Mode Selector */}
        <div className="flex items-center gap-1 rounded-xl p-1 bg-white/30 dark:bg-black/25 border border-[var(--glass-border)]">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              title={m.desc}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                mode === m.id
                  ? 'bg-[var(--ocean-deep)] text-[var(--pearl)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </GlassPanel>

      {/* Dataset mismatch notice inside chat */}
      {activeChat && activeChat.dataset_id && activeChat.dataset_id !== profile.dataset_id && (
        <GlassPanel variant="solid" className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border border-[var(--amber)]/40">
          <span className="text-xs text-[var(--text-secondary)]">
            This chat was linked to <strong>{activeChat.dataset_filename || activeChat.dataset_id}</strong>.
            Asking a question will switch this chat to <strong>{profile.filename}</strong> and reset context.
          </span>
          <button
            type="button"
            onClick={() => void handleAttachCurrentDataset()}
            className="rounded-lg bg-[var(--ocean-deep)] text-[var(--pearl)] px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
          >
            Attach {profile.filename}
          </button>
        </GlassPanel>
      )}

      {/* Query Dock */}
      <GlassPanel variant="glass" className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Ask Queryon · {MODES.find((m) => m.id === mode)?.label} Analysis
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Active dataset: <strong className="text-[var(--text-primary)]">{profile.filename}</strong>{' '}
              ({profile.row_count.toLocaleString()} rows · {profile.column_count} cols) ·{' '}
              {MODES.find((m) => m.id === mode)?.desc}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/30 dark:bg-black/25 border border-[var(--glass-border)] px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">
            <Cpu className="w-3.5 h-3.5 text-[var(--ocean-blue)]" />
            {selectedRowIds.length > 0
              ? `Scope: ${selectedRowIds.length} Selected Rows`
              : mode === 'local'
                ? '0 LLM Calls Guaranteed'
                : 'DuckDB + Grounded Context'}
          </span>
        </div>

        {selectedRowIds.length > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--ocean-blue)]/10 border border-[var(--ocean-blue)]/30 px-3 py-1.5 text-xs">
            <span>
              Analyzing <strong>{selectedRowIds.length}</strong> selected row(s) from Data Explorer
            </span>
            <button
              type="button"
              onClick={() => onClearSelectedRows?.()}
              className="inline-flex items-center gap-1 font-semibold text-[var(--ocean-deep)] dark:text-[var(--aqua)] cursor-pointer"
            >
              Reset to Entire Dataset <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={`Ask about ${profile.filename} or follow up ("Show its monthly trend", "Compare it with South")...`}
            aria-label="Ask a natural-language question"
            className="flex-1 rounded-xl border border-[var(--glass-border)] bg-white/65 dark:bg-black/25 px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ocean-blue)]"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-4 py-2.5 text-xs font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? 'Analyzing...' : 'Ask'}
          </button>
        </form>

        {suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">Try:</span>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={loading}
                onClick={() => void submitQuestion(s)}
                className="rounded-lg border border-[var(--glass-border)] bg-white/35 dark:bg-white/5 hover:bg-[var(--ocean-blue)]/12 px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-[var(--coral)]/40 bg-[var(--coral)]/10 px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
            {error}
          </div>
        )}
      </GlassPanel>

      {/* Response History */}
      {history.length === 0 ? (
        <GlassPanel variant="solid" className="p-8 text-center">
          <Terminal className="w-6 h-6 text-[var(--ocean-blue)] mx-auto mb-2" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Conversational Analytics Ready
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-md mx-auto">
            Ask a question, then follow up naturally with &ldquo;Show its monthly trend&rdquo;,
            &ldquo;Compare it with South&rdquo;, or &ldquo;Display that as a bar chart&rdquo;.
          </p>
        </GlassPanel>
      ) : (
        <div className="space-y-4">
          {history.map((item, idx) => {
            const badge = ROUTE_BADGE[item.route];
            const isExpanded = Boolean(expandedEvidence[idx]);

            return (
              <GlassPanel key={`${item.question}-${idx}`} variant="solid" className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="text-xs font-semibold text-[var(--text-muted)]">
                    Q: <span className="text-[var(--text-primary)]">{item.question}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {item.mode && (
                      <span className="rounded-full bg-[var(--text-primary)]/6 px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                        {item.mode}
                      </span>
                    )}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.style}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                </div>

                {/* Controlled Workflow Tool Trace */}
                {item.workflow_steps && item.workflow_steps.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--ocean-blue)]/8 border border-[var(--ocean-blue)]/20 px-3 py-2">
                    <Wrench className="w-3.5 h-3.5 text-[var(--ocean-blue)] shrink-0" />
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Executed Tools:
                    </span>
                    {item.workflow_steps.map((st, sIdx) => (
                      <span
                        key={sIdx}
                        title={st.detail}
                        className="rounded-md bg-white/50 dark:bg-black/25 px-2 py-0.5 text-[11px] font-mono text-[var(--text-primary)]"
                      >
                        {st.tool}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-sm font-semibold text-[var(--text-primary)] leading-relaxed">
                  {item.answer}
                </p>

                {item.route === 'clarification' && item.clarification_options.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {item.clarification_options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => void submitQuestion(`${item.question} (${opt})`)}
                        className="rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-3 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                {item.data_quality_warnings.length > 0 && (
                  <div className="rounded-xl bg-[var(--amber)]/12 border border-[var(--amber)]/30 p-3 space-y-1">
                    {item.data_quality_warnings.map((w, wIdx) => (
                      <div key={wIdx} className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                        <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)] shrink-0" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {item.rows.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-[var(--glass-border-subtle)]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--text-primary)]/[0.04] border-b border-[var(--glass-border-subtle)]">
                        <tr>
                          {item.columns.map((c) => (
                            <th key={c} className="py-2 px-3 font-semibold text-[var(--text-muted)]">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--glass-border-subtle)] tabular-nums">
                        {item.rows.slice(0, 15).map((row, rIdx) => (
                          <tr key={rIdx}>
                            {item.columns.map((c) => (
                              <td key={c} className="py-2 px-3 text-[var(--text-primary)]">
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
                  <div className="space-y-2 pt-2">
                    <div className="flex items-center justify-end gap-1">
                      {(['bar', 'line', 'pie'] as ChartType[]).map((ct) => (
                        <button
                          key={ct}
                          type="button"
                          onClick={() => setChartOverride((p) => ({ ...p, [idx]: ct }))}
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase cursor-pointer ${
                            activeChartType === ct
                              ? 'bg-[var(--ocean-deep)] text-[var(--pearl)]'
                              : 'bg-[var(--text-primary)]/6 text-[var(--text-secondary)]'
                          }`}
                        >
                          {ct}
                        </button>
                      ))}
                    </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {activeChartType === 'line' ? (
                        <LineChart data={item.chart.data}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(16,45,56,0.1)" />
                          <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#3D6777' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#3D6777' }} />
                          <Tooltip />
                          <Line type="monotone" dataKey="y" stroke="#087EA4" strokeWidth={2.5} />
                        </LineChart>
                      ) : activeChartType === 'pie' ? (
                        <PieChart>
                          <Tooltip />
                          <Pie data={item.chart.data} dataKey="y" nameKey="x" cx="50%" cy="50%" outerRadius={80}>
                            {item.chart.data.map((_, cIdx) => (
                              <Cell key={cIdx} fill={CHART_COLORS[cIdx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                        </PieChart>
                      ) : (
                        <BarChart data={item.chart.data}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(16,45,56,0.1)" />
                          <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#3D6777' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#3D6777' }} />
                          <Tooltip />
                          <Bar dataKey="y" fill="#087EA4" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                  </div>
                  );
                })()}

                {/* Actions + Expandable "How this was calculated" Provenance Panel */}
                <div className="pt-2 border-t border-[var(--glass-border-subtle)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedEvidence((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ocean-blue)] hover:underline cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      {isExpanded ? 'Hide How This Was Calculated' : 'How This Was Calculated'}
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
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
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--ocean-blue)]/10 cursor-pointer"
                      >
                        <Pin className="w-3 h-3" />
                        Pin
                      </button>
                      {item.rows.length > 0 && item.columns.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadRowsCsv(
                              `queryon_result_${idx + 1}.csv`,
                              item.columns,
                              item.rows
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--ocean-blue)]/10 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          Export CSV
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-2.5 rounded-xl bg-[var(--text-primary)]/[0.04] p-3.5 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px] text-[var(--text-secondary)]">
                        <div>
                          <strong>Source Dataset:</strong> {item.filename}
                        </div>
                        <div>
                          <strong>Scope:</strong> {String(item.provenance?.scope ?? item.scope ?? 'entire')}
                        </div>
                        <div>
                          <strong>Method:</strong> {item.analytical_method}
                        </div>
                        <div>
                          <strong>Columns Used:</strong>{' '}
                          {Array.isArray(item.provenance?.columns_used) &&
                          (item.provenance.columns_used as string[]).length > 0
                            ? (item.provenance.columns_used as string[]).join(', ')
                            : 'Dataset metadata'}
                        </div>
                        <div>
                          <strong>Filters:</strong>{' '}
                          {Array.isArray(item.provenance?.filters_applied) &&
                          (item.provenance.filters_applied as string[]).length > 0
                            ? (item.provenance.filters_applied as string[]).join('; ')
                            : 'None'}
                        </div>
                        <div>
                          <strong>Timing & LLM:</strong> {item.execution_ms} ms ·{' '}
                          {item.llm_called ? `${item.tokens_used} tokens` : '0 LLM calls'}
                        </div>
                      </div>

                      {item.sql && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[var(--text-primary)]">
                              Executed DuckDB SQL:
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopySql(item.sql!, idx)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ocean-blue)] cursor-pointer"
                            >
                              {copiedIdx === idx ? (
                                <>
                                  <Check className="w-3 h-3" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> Copy SQL
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="overflow-x-auto rounded-lg bg-[var(--ocean-deep)] text-[var(--pearl)] p-2.5 font-mono text-[11px]">
                            {item.sql}
                          </pre>
                          {item.sql_params.length > 0 && (
                            <div className="text-[11px] text-[var(--text-secondary)]">
                              <strong>Bound Parameters:</strong> {JSON.stringify(item.sql_params)}
                            </div>
                          )}
                        </div>
                      )}

                      {item.assumptions.length > 0 && (
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          <strong>Assumptions & Limitations:</strong> {item.assumptions.join(' ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}
