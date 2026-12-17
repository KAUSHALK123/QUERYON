import {
  AlertTriangle,
  Copy,
  Database,
  Layers,
  TrendingUp,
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
import type {
  AnomalyResponse,
  DashboardResponse,
  DatasetProfile,
  InsightsResponse,
} from '../types/api';
import { GlassPanel } from './GlassPanel';
import { KPICard } from './KPICard';

interface AnalyticsOverviewProps {
  profile: DatasetProfile;
  dashboard: DashboardResponse;
  anomalies: AnomalyResponse;
  insights?: InsightsResponse | null;
  onNavigateTab: (tab: 'explorer' | 'charts' | 'quality') => void;
}

export function AnalyticsOverview({
  profile,
  dashboard,
  anomalies,
  insights,
  onNavigateTab,
}: AnalyticsOverviewProps) {
  const primaryTrend = dashboard.time_trends[0] ?? null;
  const primaryCategory = dashboard.category_distributions[0] ?? null;

  return (
    <div className="space-y-5">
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
                        <div key={item.label} className="space-y-0.5">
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
                        </div>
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
    </div>
  );
}
