import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Download,
  GripVertical,
  Info,
  LineChart as LineIcon,
  PieChart as PieIcon,
  Pin,
  ScatterChart as ScatterIcon,
  X,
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
import { createPin, generateChart } from '../services/api';
import type {
  AggregationType,
  ChartContext,
  ChartResponse,
  ChartType,
  DatasetProfile,
} from '../types/api';
import { GlassPanel } from './GlassPanel';
import { LoadingState } from './StateViews';

interface ChartStudioProps {
  profile: DatasetProfile;
  sharedFilter?: { column: string; value: string } | null;
  onApplySharedFilter?: (filter: { column: string; value: string } | null) => void;
  onChartContextChange?: (ctx: ChartContext | null) => void;
  onAskAboutChart?: () => void;
  onPinned?: (msg: string) => void;
}

const CHART_COLORS = ['#258B87', '#6574D8', '#52CBD8', '#B3A5ED', '#F27878', '#D2F45C', '#202020'];

const CHART_TYPES: { id: ChartType; label: string; icon: typeof BarChart3 }[] = [
  { id: 'bar', label: 'Bar', icon: BarChart3 },
  { id: 'line', label: 'Line', icon: LineIcon },
  { id: 'pie', label: 'Pie', icon: PieIcon },
  { id: 'scatter', label: 'Scatter', icon: ScatterIcon },
];

export function ChartStudio({
  profile,
  sharedFilter,
  onApplySharedFilter,
  onChartContextChange,
  onAskAboutChart,
  onPinned,
}: ChartStudioProps) {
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
  const [filterColumn, setFilterColumn] = useState(sharedFilter?.column || '');
  const [filterValue, setFilterValue] = useState(sharedFilter?.value || '');
  const [limit, setLimit] = useState<number>(500);
  const [colSearch, setColSearch] = useState('');
  const [chartData, setChartData] = useState<ChartResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<'x' | 'y' | 'filter' | null>(null);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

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
    setFilterColumn(sharedFilter?.column || '');
    setFilterValue(sharedFilter?.value || '');
    setError(null);
  }, [profile.dataset_id]);

  useEffect(() => {
    if (sharedFilter) {
      setFilterColumn(sharedFilter.column);
      setFilterValue(sharedFilter.value);
    }
  }, [sharedFilter]);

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
      limit: chartType === 'scatter' ? limit : 25,
    })
      .then((res) => {
        if (active) {
          setChartData(res);
          onChartContextChange?.({
            chart_type: res.chart_type,
            x_column: xColumn,
            y_column: yColumn || null,
            aggregation: res.aggregation,
            title: res.title,
            filter_column: filterColumn || null,
            filter_value: filterValue || null,
            data: res.data,
          });
        }
      })
      .catch((err) => {
        if (active) {
          setChartData(null);
          onChartContextChange?.(null);
          setError(err instanceof Error ? err.message : 'Chart configuration invalid.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profile.dataset_id, chartType, xColumn, yColumn, aggregation, filterColumn, filterValue, limit]);

  function handleDrop(target: 'x' | 'y' | 'filter', e: React.DragEvent) {
    e.preventDefault();
    setDragTarget(null);
    const colName = e.dataTransfer.getData('text/plain');
    if (!colName) return;
    if (target === 'x') setXColumn(colName);
    else if (target === 'y') setYColumn(colName);
    else if (target === 'filter') setFilterColumn(colName);
  }

  function handleExportSvg() {
    const svg = chartContainerRef.current?.querySelector('svg');
    if (!svg || !chartData) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${chartData.title.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handlePinChart() {
    if (!chartData) return;
    try {
      await createPin({
        dataset_id: profile.dataset_id,
        title: chartData.title,
        item_type: 'chart',
        payload: { chart: chartData, filename: profile.filename },
      });
      onPinned?.(`Pinned "${chartData.title}" to Overview.`);
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-4">
      {/* Compact Chart Builder Controls + Draggable Column Shelf in Top Strip */}
      <GlassPanel variant="solid" className="p-4 space-y-3 bg-white/80 dark:bg-[#062d40]/85">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold text-[var(--text-primary)]">Chart Studio</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Drag columns into X, Y, or Filter below (validated via DuckDB).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {CHART_TYPES.map((ct) => {
              const Icon = ct.icon;
              const active = chartType === ct.id;
              return (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => handleChartTypeChange(ct.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--ocean-deep)] text-[var(--pearl)] border-transparent'
                      : 'border-[var(--glass-border-subtle)] bg-white/80 dark:bg-[#07374e] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {ct.label}
                </button>
              );
            })}
            {filterColumn && filterValue && (
              <button
                type="button"
                onClick={() => {
                  setFilterColumn('');
                  setFilterValue('');
                  onApplySharedFilter?.(null);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--ocean-blue)] text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
              >
                {filterColumn} = {filterValue}
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Dropzones + Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget('x');
            }}
            onDragLeave={() => setDragTarget(null)}
            onDrop={(e) => handleDrop('x', e)}
            className={`space-y-1 rounded-xl p-2 border border-dashed transition-colors ${
              dragTarget === 'x'
                ? 'border-[var(--ocean-blue)] bg-[var(--ocean-blue)]/10'
                : 'border-[var(--glass-border-subtle)] bg-white/60 dark:bg-[#052738]/70'
            }`}
          >
            <label
              htmlFor="chart-x-col"
              className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              {chartType === 'pie' ? 'Category (Drop X)' : 'X-Axis (Drop Here)'}
            </label>
            <select
              id="chart-x-col"
              value={xColumn}
              onChange={(e) => setXColumn(e.target.value)}
              className="w-full rounded-lg border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083b54] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--ocean-blue)]"
            >
              {profile.columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.semantic_type})
                </option>
              ))}
            </select>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget('y');
            }}
            onDragLeave={() => setDragTarget(null)}
            onDrop={(e) => handleDrop('y', e)}
            className={`space-y-1 rounded-xl p-2 border border-dashed transition-colors ${
              dragTarget === 'y'
                ? 'border-[var(--ocean-blue)] bg-[var(--ocean-blue)]/10'
                : 'border-[var(--glass-border-subtle)] bg-white/60 dark:bg-[#052738]/70'
            }`}
          >
            <label
              htmlFor="chart-y-col"
              className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Y-Axis (Drop Here) {chartType !== 'scatter' && aggregation === 'count' ? '(Optional)' : ''}
            </label>
            <select
              id="chart-y-col"
              value={yColumn}
              onChange={(e) => setYColumn(e.target.value)}
              className="w-full rounded-lg border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083b54] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--ocean-blue)]"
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

          {chartType !== 'scatter' ? (
            <div className="space-y-1 rounded-xl p-2 border border-[var(--glass-border-subtle)] bg-white/60 dark:bg-[#052738]/70">
              <label
                htmlFor="chart-agg"
                className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Aggregation
              </label>
              <select
                id="chart-agg"
                value={aggregation}
                onChange={(e) => setAggregation(e.target.value as AggregationType)}
                className="w-full rounded-lg border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083b54] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--ocean-blue)]"
              >
                <option value="sum">Sum</option>
                <option value="avg">Average</option>
                <option value="count">Count</option>
                <option value="min">Minimum</option>
                <option value="max">Maximum</option>
              </select>
            </div>
          ) : (
            <div className="space-y-1 rounded-xl p-2 border border-[var(--glass-border-subtle)] bg-white/60 dark:bg-[#052738]/70">
              <label
                htmlFor="scatter-limit"
                className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Scatter Sample Cap
              </label>
              <select
                id="scatter-limit"
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083b54] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value={100}>100 points</option>
                <option value={250}>250 points</option>
                <option value={500}>500 points (max)</option>
              </select>
            </div>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget('filter');
            }}
            onDragLeave={() => setDragTarget(null)}
            onDrop={(e) => handleDrop('filter', e)}
            className={`space-y-1 rounded-xl p-2 border border-dashed transition-colors ${
              dragTarget === 'filter'
                ? 'border-[var(--ocean-blue)] bg-[var(--ocean-blue)]/10'
                : 'border-[var(--glass-border-subtle)] bg-white/60 dark:bg-[#052738]/70'
            }`}
          >
            <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Filter (Drop Here)
            </label>
            <div className="flex gap-1.5">
              <select
                value={filterColumn}
                onChange={(e) => {
                  setFilterColumn(e.target.value);
                  setFilterValue('');
                }}
                aria-label="Chart filter column"
                className="flex-1 min-w-0 rounded-lg border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083b54] px-2 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">None</option>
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
                  placeholder="Value"
                  aria-label="Chart filter value"
                  className="w-24 rounded-lg border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083b54] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                />
              )}
            </div>
          </div>
        </div>

        {/* Draggable Column Pills Strip (Searchable & Truncated for Wide Datasets) */}
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Columns ({profile.columns.length}) — Drag into X, Y, or Filter:
            </span>
            {profile.columns.length > 8 && (
              <input
                type="search"
                value={colSearch}
                onChange={(e) => setColSearch(e.target.value)}
                placeholder="Filter columns..."
                aria-label="Filter Chart Studio columns"
                className="rounded-lg border border-[var(--glass-border-subtle)] bg-white/95 dark:bg-[#083b54] px-2.5 py-1 text-[11px] text-[var(--text-primary)] w-44"
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto pr-1">
            {profile.columns
              .filter((c) => !colSearch.trim() || c.name.toLowerCase().includes(colSearch.trim().toLowerCase()))
              .map((col) => (
                <div
                  key={col.name}
                  draggable
                  title={`${col.name} (${col.semantic_type})`}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', col.name)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border-subtle)] bg-white/90 dark:bg-[#07374e] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] cursor-grab active:cursor-grabbing hover:border-[var(--ocean-blue)] max-w-[190px]"
                >
                  <GripVertical className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                  <span className="truncate">{col.name}</span>
                  <span className="shrink-0 rounded px-1 text-[9px] font-bold uppercase bg-[var(--ocean-blue)]/12 text-[var(--ocean-blue)] dark:text-[var(--aqua)]">
                    {col.semantic_type}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </GlassPanel>

      {/* Spacious Bright Center Chart Canvas */}
      <GlassPanel variant="solid" className="p-5 md:p-6 min-h-[420px] flex flex-col bg-white/90 dark:bg-[#052a3c]/90">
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
                  {chartType === 'bar' || chartType === 'pie'
                    ? ' · Click any slice/bar to cross-filter'
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onAskAboutChart && (
                  <button
                    type="button"
                    onClick={onAskAboutChart}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--ocean-deep)] text-[var(--pearl)] px-3 py-1 text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Ask Q about chart
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handlePinChart()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border-subtle)] bg-white/80 dark:bg-[#07374e] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--ocean-blue)]/10 cursor-pointer"
                >
                  <Pin className="w-3 h-3" />
                  Pin
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border-subtle)] bg-white/80 dark:bg-[#07374e] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--ocean-blue)]/10 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  SVG
                </button>
                {chartData.sampled_or_truncated && chartData.disclosure && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--amber)]/15 text-[var(--amber)] px-3 py-1 text-[11px] font-semibold">
                    <Info className="w-3.5 h-3.5" />
                    {chartData.disclosure}
                  </span>
                )}
              </div>
            </div>

            <div ref={chartContainerRef} className="flex-1 min-h-[340px] w-full">
                <ResponsiveContainer width="100%" height={350}>
                  {chartData.chart_type === 'bar' ? (
                    <BarChart data={chartData.data} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                      <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#3D6777' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#3D6777' }} />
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
                      <Bar
                        dataKey="y"
                        name={chartData.y_label}
                        fill="#087EA4"
                        radius={[6, 6, 0, 0]}
                        className="cursor-pointer"
                        onClick={(entry) => {
                          if (entry && entry.x !== undefined) {
                            onApplySharedFilter?.({ column: xColumn, value: String(entry.x) });
                          }
                        }}
                      />
                    </BarChart>
                  ) : chartData.chart_type === 'line' ? (
                    <LineChart data={chartData.data} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                      <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#3D6777' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#3D6777' }} />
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
                          backgroundColor: 'rgba(6, 59, 84, 0.94)',
                          border: '1px solid rgba(199, 238, 234, 0.25)',
                          borderRadius: '12px',
                          color: '#F0F8FA',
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
                        className="cursor-pointer"
                        onClick={(entry) => {
                          if (entry && entry.x !== undefined) {
                            onApplySharedFilter?.({ column: xColumn, value: String(entry.x) });
                          }
                        }}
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
                        tick={{ fontSize: 11, fill: '#3D6777' }}
                      />
                      <YAxis
                        type="number"
                        dataKey="y"
                        name={chartData.y_label}
                        tick={{ fontSize: 11, fill: '#3D6777' }}
                      />
                      <Tooltip
                        cursor={{ strokeDasharray: '3 3' }}
                        contentStyle={{
                          backgroundColor: 'rgba(6, 59, 84, 0.94)',
                          border: '1px solid rgba(199, 238, 234, 0.25)',
                          borderRadius: '12px',
                          color: '#F0F8FA',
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
