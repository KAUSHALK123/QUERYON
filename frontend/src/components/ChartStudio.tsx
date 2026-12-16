import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Info,
  LineChart as LineIcon,
  PieChart as PieIcon,
  ScatterChart as ScatterIcon,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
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
import { generateChart } from '../services/api';
import type {
  AggregationType,
  ChartResponse,
  ChartType,
  DatasetProfile,
} from '../types/api';
import { GlassPanel } from './GlassPanel';
import { LoadingState } from './StateViews';

interface ChartStudioProps {
  profile: DatasetProfile;
}

const CHART_COLORS = ['#087EA4', '#28B8C4', '#063B54', '#80DDE2', '#D99A42', '#CC7264'];

const CHART_TYPES: { id: ChartType; label: string; icon: typeof BarChart3 }[] = [
  { id: 'bar', label: 'Bar', icon: BarChart3 },
  { id: 'line', label: 'Line', icon: LineIcon },
  { id: 'pie', label: 'Pie', icon: PieIcon },
  { id: 'scatter', label: 'Scatter', icon: ScatterIcon },
];

export function ChartStudio({ profile }: ChartStudioProps) {
  const defaultX =
    profile.categorical_columns[0] ||
    profile.datetime_columns[0] ||
    profile.numeric_columns[0] ||
    profile.columns[0]?.name ||
    '';
  const defaultY = profile.numeric_columns[0] || '';

  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xColumn, setXColumn] = useState(defaultX);
  const [yColumn, setYColumn] = useState(defaultY);
  const [aggregation, setAggregation] = useState<AggregationType>(
    defaultY ? 'sum' : 'count'
  );
  const [filterColumn, setFilterColumn] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [chartData, setChartData] = useState<ChartResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset defaults when dataset changes
  useEffect(() => {
    const nextX =
      profile.categorical_columns[0] ||
      profile.datetime_columns[0] ||
      profile.numeric_columns[0] ||
      profile.columns[0]?.name ||
      '';
    const nextY = profile.numeric_columns[0] || '';
    setChartType('bar');
    setXColumn(nextX);
    setYColumn(nextY);
    setAggregation(nextY ? 'sum' : 'count');
    setFilterColumn('');
    setFilterValue('');
    setError(null);
  }, [profile.dataset_id, profile.categorical_columns, profile.datetime_columns, profile.numeric_columns, profile.columns]);

  // Smart X-axis defaults when switching chart type
  function handleChartTypeChange(nextType: ChartType) {
    setChartType(nextType);
    if (nextType === 'line' && profile.datetime_columns.length > 0) {
      setXColumn(profile.datetime_columns[0]);
    } else if (nextType === 'scatter') {
      if (profile.numeric_columns.length >= 2) {
        setXColumn(profile.numeric_columns[1]);
        setYColumn(profile.numeric_columns[0]);
      } else if (profile.numeric_columns.length === 1) {
        setXColumn(profile.numeric_columns[0]);
        setYColumn(profile.numeric_columns[0]);
      }
    } else if ((nextType === 'bar' || nextType === 'pie') && profile.categorical_columns.length > 0) {
      if (!profile.categorical_columns.includes(xColumn)) {
        setXColumn(profile.categorical_columns[0]);
      }
    }
  }

  useEffect(() => {
    if (!xColumn) return;
    let active = true;
    setLoading(true);
    setError(null);

    generateChart(profile.dataset_id, {
      chart_type: chartType,
      x_column: xColumn,
      y_column: chartType !== 'scatter' && aggregation === 'count' && !yColumn ? undefined : yColumn || undefined,
      aggregation,
      filter_column: filterColumn || undefined,
      filter_value: filterValue || undefined,
    })
      .then((res) => {
        if (active) setChartData(res);
      })
      .catch((err) => {
        if (active) {
          setChartData(null);
          setError(err instanceof Error ? err.message : 'Chart configuration invalid.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profile.dataset_id, chartType, xColumn, yColumn, aggregation, filterColumn, filterValue]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Controls Panel */}
      <GlassPanel variant="solid" className="lg:col-span-4 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Chart Builder</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Validated by DuckDB & column compatibility rules.
          </p>
        </div>

        {/* Chart Type Selector */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Chart Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            {CHART_TYPES.map((ct) => {
              const Icon = ct.icon;
              const active = chartType === ct.id;
              return (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => handleChartTypeChange(ct.id)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--charcoal)] text-[var(--ivory)] border-transparent'
                      : 'border-[var(--glass-border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {ct.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* X Axis / Category */}
        <div className="space-y-1.5">
          <label
            htmlFor="chart-x-col"
            className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
          >
            {chartType === 'pie' ? 'Category Column' : 'X-Axis Column'}
          </label>
          <select
            id="chart-x-col"
            value={xColumn}
            onChange={(e) => setXColumn(e.target.value)}
            className="w-full rounded-xl border border-[var(--glass-border-subtle)] bg-white/70 dark:bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--teal)]"
          >
            {profile.columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.semantic_type})
              </option>
            ))}
          </select>
        </div>

        {/* Aggregation (hidden for scatter) */}
        {chartType !== 'scatter' && (
          <div className="space-y-1.5">
            <label
              htmlFor="chart-agg"
              className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Aggregation
            </label>
            <select
              id="chart-agg"
              value={aggregation}
              onChange={(e) => setAggregation(e.target.value as AggregationType)}
              className="w-full rounded-xl border border-[var(--glass-border-subtle)] bg-white/70 dark:bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--teal)]"
            >
              <option value="sum">Sum</option>
              <option value="avg">Average</option>
              <option value="count">Count</option>
              <option value="min">Minimum</option>
              <option value="max">Maximum</option>
            </select>
          </div>
        )}

        {/* Y Axis */}
        <div className="space-y-1.5">
          <label
            htmlFor="chart-y-col"
            className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
          >
            Y-Axis Metric {chartType !== 'scatter' && aggregation === 'count' ? '(Optional)' : ''}
          </label>
          <select
            id="chart-y-col"
            value={yColumn}
            onChange={(e) => setYColumn(e.target.value)}
            className="w-full rounded-xl border border-[var(--glass-border-subtle)] bg-white/70 dark:bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--teal)]"
          >
            {chartType !== 'scatter' && aggregation === 'count' && (
              <option value="">All rows (Row Count)</option>
            )}
            {profile.columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.semantic_type})
              </option>
            ))}
          </select>
        </div>

        {/* Optional Filter */}
        <div className="space-y-1.5 pt-2 border-t border-[var(--glass-border-subtle)]">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Optional Filter
          </label>
          <select
            value={filterColumn}
            onChange={(e) => {
              setFilterColumn(e.target.value);
              setFilterValue('');
            }}
            aria-label="Chart filter column"
            className="w-full rounded-xl border border-[var(--glass-border-subtle)] bg-white/70 dark:bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="">No filter</option>
            {profile.columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          {filterColumn && (
            <input
              type="text"
              value={filterValue}
              onChange={(e) => setFilterValue(e.target.value)}
              placeholder={`Exact value for ${filterColumn}`}
              aria-label="Chart filter value"
              className="w-full rounded-xl border border-[var(--glass-border-subtle)] bg-white/70 dark:bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          )}
        </div>
      </GlassPanel>

      {/* Large Chart Preview */}
      <GlassPanel variant="solid" className="lg:col-span-8 p-6 min-h-[440px] flex flex-col">
        {loading ? (
          <LoadingState message="Computing chart series..." />
        ) : error ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="max-w-md text-center space-y-2 p-6 rounded-2xl border border-[var(--coral)]/35 bg-[var(--coral)]/6">
              <AlertCircle className="w-6 h-6 text-[var(--coral)] mx-auto" />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Incompatible Chart Selection
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">{error}</p>
            </div>
          </div>
        ) : chartData ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  {chartData.title}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {chartData.x_label} vs {chartData.y_label} · {chartData.total_points} point
                  {chartData.total_points === 1 ? '' : 's'}
                </p>
              </div>
              {chartData.sampled_or_truncated && chartData.disclosure && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--amber)]/15 text-[var(--amber)] px-3 py-1 text-[11px] font-semibold">
                  <Info className="w-3.5 h-3.5" />
                  {chartData.disclosure}
                </span>
              )}
            </div>

            <div className="flex-1 min-h-[340px] w-full">
              <ResponsiveContainer width="100%" height={350}>
                {chartData.chart_type === 'bar' ? (
                  <BarChart data={chartData.data} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                    <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#6C7370' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#6C7370' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(20, 24, 23, 0.92)',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#F4F2ED',
                        fontSize: '12px',
                      }}
                    />
                    <Legend />
                    <Bar
                      dataKey="y"
                      name={chartData.y_label}
                      fill="#087EA4"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                ) : chartData.chart_type === 'line' ? (
                  <LineChart data={chartData.data} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                    <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#6C7370' }} />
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
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="y"
                      name={chartData.y_label}
                      stroke="#087EA4"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#087EA4' }}
                    />
                  </LineChart>
                ) : chartData.chart_type === 'pie' ? (
                  <PieChart>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(20, 24, 23, 0.92)',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#F4F2ED',
                        fontSize: '12px',
                      }}
                    />
                    <Legend />
                    <Pie
                      data={chartData.data}
                      dataKey="y"
                      nameKey="x"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={120}
                      paddingAngle={2}
                    >
                      {chartData.data.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                ) : (
                  <ScatterChart margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      name={chartData.x_label}
                      tick={{ fontSize: 11, fill: '#6C7370' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="y"
                      name={chartData.y_label}
                      tick={{ fontSize: 11, fill: '#6C7370' }}
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      contentStyle={{
                        backgroundColor: 'rgba(20, 24, 23, 0.92)',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#F4F2ED',
                        fontSize: '12px',
                      }}
                    />
                    <Legend />
                    <Scatter
                      name={`${chartData.y_label} vs ${chartData.x_label}`}
                      data={chartData.data}
                      fill="#087EA4"
                    />
                  </ScatterChart>
                )}
              </ResponsiveContainer>
            </div>
          </>
        ) : null}
      </GlassPanel>
    </div>
  );
}
