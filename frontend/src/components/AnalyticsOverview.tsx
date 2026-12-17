import {
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  Copy,
  Database,
  Download,
  Layers,
  Pin,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadHtmlReport } from '../services/api';
import type {
  AnomalyResponse,
  CorrelationResponse,
  DashboardResponse,
  DatasetIntelligenceProfile,
  DatasetProfile,
  InsightsResponse,
  LLMUsageSummary,
  PinnedItem,
} from '../types/api';
import { GlassPanel } from './GlassPanel';
import { KPICard } from './KPICard';

interface AnalyticsOverviewProps {
  profile: DatasetProfile;
  dashboard: DashboardResponse;
  anomalies: AnomalyResponse;
  insights?: InsightsResponse | null;
  intelligence?: DatasetIntelligenceProfile | null;
  correlation?: CorrelationResponse | null;
  usage?: LLMUsageSummary | null;
  pins?: PinnedItem[];
  onDeletePin?: (pinId: string) => void;
  sharedFilter?: { column: string; value: string } | null;
  onApplySharedFilter?: (filter: { column: string; value: string } | null) => void;
  onAskQuestion?: (question: string) => void;
  onNavigateTab: (tab: 'explorer' | 'charts' | 'quality') => void;
}

export function AnalyticsOverview({
  profile,
  dashboard,
  anomalies,
  insights,
  intelligence,
  correlation,
  usage,
  pins = [],
  onDeletePin,
  sharedFilter,
  onApplySharedFilter,
  onAskQuestion,
  onNavigateTab,
}: AnalyticsOverviewProps) {
  const primaryTrend = dashboard.time_trends[0] ?? null;
  const primaryCategory = dashboard.category_distributions[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Primary Action Bar: Chart Studio + Export + Cross-Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {sharedFilter && (
            <button
              type="button"
              onClick={() => onApplySharedFilter?.(null)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ocean-deep)] text-[var(--pearl)] px-3 py-1 text-xs font-semibold cursor-pointer"
            >
              Active Cross-Filter: {sharedFilter.column} = {sharedFilter.value}
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('charts')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ocean-blue)] text-white px-4 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer shadow-sm"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Chart Studio
          </button>

          <button
            type="button"
            onClick={() => void downloadHtmlReport(profile.dataset_id, profile.filename)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export HTML Report
          </button>
        </div>
      </div>

      {/* Automatic Dataset Intelligence Overview */}
      {intelligence && (
        <GlassPanel variant="glass" className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-4 h-4 text-[var(--ocean-blue)]" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Dataset Intelligence
              </h2>
            </div>
            <span className="rounded-full bg-white/40 dark:bg-black/25 border border-[var(--glass-border)] px-2.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
              {intelligence.status} · {intelligence.semantic_source.replace('_', ' ')}
            </span>
          </div>

          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
            {intelligence.dataset_overview} <strong>Row unit:</strong> {intelligence.row_meaning}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {intelligence.analytical_opportunities.length > 0 && (
              <div className="rounded-xl bg-white/35 dark:bg-black/20 p-3 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Analytical Opportunities
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-secondary)]">
                  {intelligence.analytical_opportunities.map((op, i) => (
                    <li key={i}>{op}</li>
                  ))}
                </ul>
              </div>
            )}
            {intelligence.quality_warnings.length > 0 && (
              <div className="rounded-xl bg-[var(--amber)]/10 border border-[var(--amber)]/25 p-3 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--amber)]">
                  Data Quality & Limitations
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-secondary)]">
                  {intelligence.quality_warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {intelligence.suggested_questions.length > 0 && onAskQuestion && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-bold text-[var(--text-muted)]">Ask Queryon:</span>
              {intelligence.suggested_questions.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => onAskQuestion(sq)}
                  className="rounded-lg border border-[var(--glass-border)] bg-white/45 dark:bg-black/25 hover:bg-[var(--ocean-blue)]/14 px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  {sq}
                </button>
              ))}
            </div>
          )}
        </GlassPanel>
      )}
      {/* Top Asymmetric Bento Row: Hero Summary + Primary Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <GlassPanel variant="hero" className="lg:col-span-5 p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                Active Dataset
              </span>
              <h1 className="mt-1 text-xl font-extrabold tracking-tight truncate">
                {profile.filename}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('quality')}
              className="shrink-0 rounded-full bg-white/12 hover:bg-white/20 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
            >
              {dashboard.completeness_pct}% complete
            </button>
          </div>

          <div className="flex items-baseline gap-6">
            <div>
              <div className="text-3xl font-extrabold tabular-nums">
                {profile.row_count.toLocaleString()}
              </div>
              <div className="text-xs text-white/65">Total Rows</div>
            </div>
            <div className="h-8 w-px bg-white/15" />
            <div>
              <div className="text-3xl font-extrabold tabular-nums">
                {profile.column_count}
              </div>
              <div className="text-xs text-white/65">Columns</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateTab('quality')}
              className="hero-subcard rounded-xl p-3 text-left hover:opacity-95 cursor-pointer"
            >
              <div className="text-[11px] font-semibold opacity-70">Missing</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums">
                {dashboard.total_missing_cells}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('quality')}
              className="hero-subcard rounded-xl p-3 text-left hover:opacity-95 cursor-pointer"
            >
              <div className="text-[11px] font-semibold opacity-70">Duplicates</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums">
                {dashboard.duplicate_rows}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('quality')}
              className="hero-subcard rounded-xl p-3 text-left hover:opacity-95 cursor-pointer"
            >
              <div className="text-[11px] font-semibold opacity-70">Anomalies</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--amber)]">
                {anomalies.total_anomalies}
              </div>
            </button>
          </div>
        </GlassPanel>

        {/* Primary Trend or Category Chart */}
        <GlassPanel variant="solid" className="lg:col-span-7 p-5 flex flex-col justify-between">
          {primaryTrend ? (
            <>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    Monthly Trend · {primaryTrend.metric_column}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Aggregated by {primaryTrend.date_column} (YYYY-MM)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('charts')}
                  className="text-xs font-semibold text-[var(--teal)] hover:underline cursor-pointer"
                >
                  Open Chart Studio
                </button>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={primaryTrend.points} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#6C7370' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#6C7370' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(6, 59, 84, 0.94)',
                        border: '1px solid rgba(199, 238, 234, 0.25)',
                        borderRadius: '12px',
                        color: '#F0F8FA',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="value"
                      name={primaryTrend.metric_column}
                      stroke="#087EA4"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#087EA4' }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : primaryCategory ? (
            <>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    Distribution · {primaryCategory.column}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    No valid date column detected; showing top category counts
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('charts')}
                  className="text-xs font-semibold text-[var(--teal)] hover:underline cursor-pointer"
                >
                  Open Chart Studio
                </button>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={primaryCategory.items} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6C7370' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#6C7370' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(6, 59, 84, 0.94)',
                        border: '1px solid rgba(199, 238, 234, 0.25)',
                        borderRadius: '12px',
                        color: '#F0F8FA',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Rows" fill="#087EA4" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-[var(--text-muted)]">
              No date or categorical columns available for overview charting.
            </div>
          )}
        </GlassPanel>
      </div>

      {/* Adaptive KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {dashboard.kpis.slice(0, 4).map((kpi, idx) => {
          const icons = [Database, Layers, Copy, TrendingUp];
          const accents: ('teal' | 'sage' | 'amber' | 'neutral')[] = ['teal', 'sage', 'amber', 'neutral'];
          return (
            <KPICard
              key={kpi.label}
              label={kpi.label}
              value={kpi.value}
              subtitle={kpi.subtitle}
              icon={icons[idx % icons.length]}
              accent={accents[idx % accents.length]}
            />
          );
        })}
      </div>

      {/* Numerical Summaries + Category Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <GlassPanel variant="solid" className="lg:col-span-7 p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Numerical Column Summaries
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Identifiers ({profile.identifier_columns.length}) are excluded from metric statistics.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('explorer')}
              className="text-xs font-semibold text-[var(--teal)] hover:underline cursor-pointer"
            >
              Inspect Rows
            </button>
          </div>

          {dashboard.numeric_summaries.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">
              No numerical metric columns detected in this dataset.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--glass-border-subtle)] text-[var(--text-muted)] uppercase tracking-wider text-[11px]">
                    <th className="py-2 pr-3 font-semibold">Column</th>
                    <th className="py-2 px-3 font-semibold text-right">Min</th>
                    <th className="py-2 px-3 font-semibold text-right">Median</th>
                    <th className="py-2 px-3 font-semibold text-right">Mean</th>
                    <th className="py-2 px-3 font-semibold text-right">Max</th>
                    <th className="py-2 pl-3 font-semibold text-right">Std Dev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border-subtle)] tabular-nums">
                  {dashboard.numeric_summaries.map((col) => (
                    <tr key={col.name} className="hover:bg-[var(--text-primary)]/[0.02]">
                      <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">
                        {col.name}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--text-secondary)]">
                        {col.min_value ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--text-secondary)]">
                        {col.median ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[var(--text-primary)]">
                        {col.mean ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--text-secondary)]">
                        {col.max_value ?? '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right text-[var(--text-secondary)]">
                        {col.std ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassPanel>

        <GlassPanel variant="solid" className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Category Distributions
            </h2>
            {anomalies.total_anomalies > 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab('quality')}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--amber)]/15 text-[var(--amber)] px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer"
              >
                <AlertTriangle className="w-3 h-3" />
                {anomalies.total_anomalies} IQR outlier{anomalies.total_anomalies > 1 ? 's' : ''}
              </button>
            )}
          </div>

          {dashboard.category_distributions.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">
              No categorical columns detected in this dataset.
            </div>
          ) : (
            <div className="space-y-4">
              {dashboard.category_distributions.slice(0, 2).map((dist) => {
                const maxCount = Math.max(...dist.items.map((i) => i.count), 1);
                return (
                  <div key={dist.column} className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{dist.column}</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {dist.total_categories} unique
                        {dist.truncated ? ' (top 25)' : ''}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {dist.items.slice(0, 5).map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            onApplySharedFilter?.({ column: dist.column, value: item.label });
                            onNavigateTab('charts');
                          }}
                          title={`Filter Charts by ${dist.column} = ${item.label}`}
                          className="w-full text-left space-y-0.5 rounded-md p-1 hover:bg-[var(--ocean-blue)]/8 cursor-pointer"
                        >
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[var(--text-secondary)] truncate max-w-[200px]">
                              {item.label}
                            </span>
                            <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                              {item.count}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[var(--text-primary)]/8 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--teal)]"
                              style={{ width: `${(item.count / maxCount) * 100}%` }}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassPanel>
      </div>

      {/* Automated Grounded Business Insights */}
      {insights && insights.insights.length > 0 && (
        <GlassPanel variant="solid" className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Automated Business Insights
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Calculated deterministically from {profile.filename} without guessing causal claims.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {insights.insights.map((ins, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--glass-border-subtle)] bg-white/30 dark:bg-black/15 p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">{ins.title}</span>
                  <span className="rounded px-2 py-0.5 text-[10px] font-bold uppercase bg-[var(--ocean-blue)]/12 text-[var(--ocean-blue)]">
                    {ins.category}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{ins.summary}</p>
                <div className="text-[11px] font-mono text-[var(--text-muted)]">
                  Evidence: {ins.supporting_calculation}
                </div>
              </div>
            ))}
          </div>
        </GlassPanel>
      )}
      {/* Correlation Matrix + Hybrid Engine Usage & Cost Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {correlation && correlation.pairs.length > 0 && (
          <GlassPanel variant="solid" className="lg:col-span-7 p-5 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Numerical Correlation Analysis (Pearson r)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">{correlation.note}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--glass-border-subtle)] text-[11px] uppercase text-[var(--text-muted)]">
                    <th className="py-1.5 pr-3">Pair</th>
                    <th className="py-1.5 px-3 text-right">Pearson r</th>
                    <th className="py-1.5 pl-3">Relationship</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border-subtle)] tabular-nums">
                  {correlation.pairs.slice(0, 6).map((p) => (
                    <tr key={`${p.col_a}-${p.col_b}`}>
                      <td className="py-2 pr-3 font-semibold text-[var(--text-primary)]">
                        {p.col_a} × {p.col_b}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[var(--ocean-blue)]">
                        {p.r}
                      </td>
                      <td className="py-2 pl-3 capitalize text-[var(--text-secondary)]">
                        {p.strength} {p.direction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassPanel>
        )}

        {usage && (
          <GlassPanel
            variant="solid"
            className={`${correlation && correlation.pairs.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'} p-5 space-y-3`}
          >
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Hybrid NLP & Cost Telemetry
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Live session counters distinguishing deterministic answers from LLM calls.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 tabular-nums">
              <div className="rounded-xl bg-white/40 dark:bg-black/20 p-2.5">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Questions</div>
                <div className="text-lg font-extrabold text-[var(--text-primary)]">{usage.total_questions}</div>
              </div>
              <div className="rounded-xl bg-white/40 dark:bg-black/20 p-2.5">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">LLM-Free Rate</div>
                <div className="text-lg font-extrabold text-[var(--ocean-blue)]">{usage.llm_free_rate_pct}%</div>
              </div>
              <div className="rounded-xl bg-white/40 dark:bg-black/20 p-2.5">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">LLM Calls</div>
                <div className="text-lg font-extrabold text-[var(--text-primary)]">{usage.llm_calls}</div>
              </div>
              <div className="rounded-xl bg-white/40 dark:bg-black/20 p-2.5">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Cache Hits</div>
                <div className="text-lg font-extrabold text-[var(--text-primary)]">{usage.cache_hits ?? 0}</div>
              </div>
              <div className="rounded-xl bg-white/40 dark:bg-black/20 p-2.5 col-span-2">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Recorded Tokens</div>
                <div className="text-lg font-extrabold text-[var(--text-primary)]">
                  {usage.prompt_tokens + usage.completion_tokens}
                </div>
              </div>
            </div>
          </GlassPanel>
        )}
      </div>

      {/* Custom Pinned Dashboard Items */}
      {pins.length > 0 && (
        <GlassPanel variant="solid" className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Pin className="w-4 h-4 text-[var(--ocean-blue)]" />
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Pinned Workspace Items ({pins.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pins.map((pin) => (
              <div
                key={pin.pin_id}
                className="rounded-xl border border-[var(--glass-border-subtle)] bg-white/35 dark:bg-black/20 p-3.5 flex items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {pin.title}
                  </div>
                  <div className="text-[11px] uppercase font-semibold text-[var(--ocean-blue)]">
                    {pin.item_type}
                  </div>
                  {typeof pin.payload?.answer === 'string' && (
                    <p className="text-xs text-[var(--text-secondary)]">{pin.payload.answer}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeletePin?.(pin.pin_id)}
                  aria-label="Remove pinned item"
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--coral)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </GlassPanel>
      )}
    </div>
  );
}
