import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Cpu,
  Send,
  Terminal,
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
import { getDatasetSuggestions, queryDataset } from '../services/api';
import type { DatasetProfile, QueryResponse } from '../types/api';
import { GlassPanel } from './GlassPanel';

interface AssistantPanelProps {
  profile: DatasetProfile;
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
    style: 'bg-[var(--turquoise)]/18 text-[var(--ocean-deep)] dark:text-[var(--aqua)] border-[var(--turquoise)]/35',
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

export function AssistantPanel({
  profile,
  initialQuestion,
  onConsumeInitialQuestion,
}: AssistantPanelProps) {
  const [question, setQuestion] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<QueryResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<number, boolean>>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  useEffect(() => {
    setHistory([]);
    setError(null);
    setExpandedEvidence({});
    getDatasetSuggestions(profile.dataset_id)
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
  }, [profile.dataset_id]);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await queryDataset(profile.dataset_id, trimmed);
      setHistory((prev) => [res, ...prev]);
      setQuestion('');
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
    <div className="space-y-5">
      {/* Floating Liquid Glass Query Dock */}
      <GlassPanel variant="glass" className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Ask Queryon · Hybrid Analytical Assistant
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Active dataset: <strong className="text-[var(--text-primary)]">{profile.filename}</strong>{' '}
              ({profile.row_count.toLocaleString()} rows · {profile.column_count} cols)
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/30 dark:bg-black/25 border border-[var(--glass-border)] px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">
            <Cpu className="w-3.5 h-3.5 text-[var(--ocean-blue)]" />
            Deterministic First · DuckDB SQL
          </span>
        </div>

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
            placeholder={`Ask a question about ${profile.filename}...`}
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

        {/* Dataset-aware Starter Questions */}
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
            Ready for natural-language questions
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-md mx-auto">
            Ask for totals, averages, top/bottom rankings, monthly trends, missing values, or
            anomalies. Every answer is computed from real data.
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
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.style}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <p className="text-sm font-semibold text-[var(--text-primary)] leading-relaxed">
                  {item.answer}
                </p>

                {/* Clarification Chips */}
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

                {/* Data Quality Warnings */}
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

                {/* Result Table */}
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

                {/* Embedded Chart */}
                {item.chart && item.chart.data.length > 0 && (
                  <div className="h-56 w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      {item.chart.chart_type === 'line' ? (
                        <LineChart data={item.chart.data}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(16,45,56,0.1)" />
                          <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#3D6777' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#3D6777' }} />
                          <Tooltip />
                          <Line type="monotone" dataKey="y" stroke="#087EA4" strokeWidth={2.5} />
                        </LineChart>
                      ) : item.chart.chart_type === 'pie' ? (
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
                )}

                {/* Expandable Analytical Evidence */}
                <div className="pt-2 border-t border-[var(--glass-border-subtle)]">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedEvidence((prev) => ({ ...prev, [idx]: !prev[idx] }))
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ocean-blue)] hover:underline cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    {isExpanded ? 'Hide Analytical Evidence' : 'View SQL & Analytical Evidence'}
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-3 space-y-2 rounded-xl bg-[var(--text-primary)]/[0.04] p-3.5 text-xs">
                      <div className="flex flex-wrap gap-4 text-[var(--text-secondary)]">
                        <span>
                          <strong>Method:</strong> {item.analytical_method}
                        </span>
                        <span>
                          <strong>Dataset:</strong> {item.filename}
                        </span>
                        <span>
                          <strong>Time:</strong> {item.execution_ms} ms
                        </span>
                        {item.llm_called && (
                          <span>
                            <strong>Tokens:</strong> {item.tokens_used}
                          </span>
                        )}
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
                          <strong>Assumptions:</strong> {item.assumptions.join(' ')}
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
