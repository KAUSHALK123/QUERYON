import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckSquare,
  Columns,
  Copy,
  Download,
  FileText,
  GitCompare,
  GripVertical,
  Info,
  LayoutGrid,
  LineChart as LineIcon,
  PieChart as PieIcon,
  Pin,
  Plus,
  ScatterChart as ScatterIcon,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingUp,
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
import {
  compareCharts,
  createPin,
  downloadCustomPdfReport,
  generateChart,
} from '../services/api';
import type {
  AggregationType,
  ChartComparisonResult,
  ChartContext,
  ChartResponse,
  ChartType,
  DatasetProfile,
} from '../types/api';
import { GlassPanel } from './GlassPanel';
import { PredictiveAnalyticsPanel } from './PredictiveAnalyticsPanel';
import { LoadingState } from './StateViews';

interface ChartStudioProps {
  profile: DatasetProfile;
  datasets?: DatasetProfile[];
  userId?: string;
  initialStudioCharts?: ChartResponse[] | null;
  onConsumeInitialCharts?: () => void;
  sharedFilter?: { column: string; value: string } | null;
  onApplySharedFilter?: (filter: { column: string; value: string } | null) => void;
  onChartContextChange?: (ctx: ChartContext | null) => void;
  onAskAboutChart?: () => void;
  onPinned?: (msg: string) => void;
}

interface StudioChartItem {
  id: string;
  datasetId: string;
  chartType: ChartType;
  xColumn: string;
  yColumn: string;
  aggregation: AggregationType;
  filterColumn: string;
  filterValue: string;
  configOpen: boolean;
  selected: boolean;
  chartData: ChartResponse | null;
  loading: boolean;
  error: string | null;
}

type PersistedChartConfig = Pick<
  StudioChartItem,
  'id' | 'datasetId' | 'chartType' | 'xColumn' | 'yColumn' | 'aggregation' | 'filterColumn' | 'filterValue'
>;

const CHART_COLORS = ['#258B87', '#6574D8', '#52CBD8', '#B3A5ED', '#F27878', '#D2F45C', '#202020'];

const CHART_TYPES: { id: ChartType; label: string; icon: typeof BarChart3 }[] = [
  { id: 'bar', label: 'Bar', icon: BarChart3 },
  { id: 'line', label: 'Line', icon: LineIcon },
  { id: 'pie', label: 'Pie', icon: PieIcon },
  { id: 'scatter', label: 'Scatter', icon: ScatterIcon },
];

const AGGREGATIONS: { id: AggregationType; label: string }[] = [
  { id: 'sum', label: 'Sum' },
  { id: 'avg', label: 'Average' },
  { id: 'count', label: 'Count' },
  { id: 'min', label: 'Minimum' },
  { id: 'max', label: 'Maximum' },
];

function makeChartDefaults(targetProfile: DatasetProfile, index = 0): StudioChartItem {
  const numCols = targetProfile.columns
    .filter((c) => c.semantic_type === 'numeric')
    .map((c) => c.name);
  const catCols = targetProfile.columns
    .filter((c) => c.semantic_type === 'categorical' || c.semantic_type === 'datetime')
    .map((c) => c.name);
  const dtCols = targetProfile.columns
    .filter((c) => c.semantic_type === 'datetime')
    .map((c) => c.name);

  const fallbackX = targetProfile.columns[0]?.name || '';
  const defaultX =
    index === 1 && dtCols.length > 0
      ? dtCols[0]
      : catCols[index % Math.max(catCols.length, 1)] || fallbackX;
  const defaultY = numCols[index % Math.max(numCols.length, 1)] || '';
  const defaultType: ChartType =
    index === 1 && dtCols.length > 0 ? 'line' : index === 2 ? 'pie' : 'bar';

  return {
    id: `chart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    datasetId: targetProfile.dataset_id,
    chartType: defaultType,
    xColumn: defaultX,
    yColumn: defaultY,
    aggregation: defaultY ? 'sum' : 'count',
    filterColumn: '',
    filterValue: '',
    configOpen: index === 0,
    selected: index < 2,
    chartData: null,
    loading: false,
    error: null,
  };
}

function chartFromResponse(resp: ChartResponse, targetProfile: DatasetProfile): StudioChartItem {
  const matchedCol = (label: string) =>
    targetProfile.columns.find((c) => c.name.toLowerCase() === label.toLowerCase())?.name || label;
  return {
    id: `chart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    datasetId: resp.dataset_id || targetProfile.dataset_id,
    chartType: resp.chart_type,
    xColumn: matchedCol(resp.x_label),
    yColumn:
      resp.y_label === 'count'
        ? ''
        : matchedCol(resp.y_label.replace(/^(sum|avg|min|max|count)\((.*)\)$/i, '$2')),
    aggregation: (resp.aggregation as AggregationType) || 'sum',
    filterColumn: '',
    filterValue: '',
    configOpen: false,
    selected: true,
    chartData: resp,
    loading: false,
    error: null,
  };
}

export function ChartStudio({
  profile,
  datasets,
  userId,
  initialStudioCharts,
  onConsumeInitialCharts,
  sharedFilter,
  onApplySharedFilter,
  onChartContextChange,
  onAskAboutChart,
  onPinned,
}: ChartStudioProps) {
  const availableDatasets = useMemo(
    () => (datasets && datasets.length > 0 ? datasets : [profile]),
    [datasets, profile]
  );

  const storageKey = `queryon_workspace_charts_${userId || 'anon'}_${profile.dataset_id}`;

  const [charts, setCharts] = useState<StudioChartItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedChartConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((cfg, idx) => ({
            ...cfg,
            configOpen: idx === 0,
            selected: idx < 2,
            chartData: null,
            loading: false,
            error: null,
          }));
        }
      }
    } catch {
      // Ignore storage errors
    }
    return [makeChartDefaults(profile, 0)];
  });

  const [layoutCols, setLayoutCols] = useState<1 | 2 | 3>(2);
  const [studioMode, setStudioMode] = useState<'charts' | 'predictive'>('charts');
  const [comparison, setComparison] = useState<ChartComparisonResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [colSearchByCard, setColSearchByCard] = useState<Record<string, string>>({});
  const [draggedCol, setDraggedCol] = useState<{ cardId: string; colName: string } | null>(null);
  const [dragTarget, setDragTarget] = useState<{ cardId: string; zone: 'x' | 'y' | 'filter' } | null>(
    null
  );
  const prevDatasetIdRef = useRef<string>(profile.dataset_id);

  // Reload persisted workspace when active dataset changes
  useEffect(() => {
    if (prevDatasetIdRef.current === profile.dataset_id) return;
    prevDatasetIdRef.current = profile.dataset_id;
    setComparison(null);
    setCompareError(null);
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedChartConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCharts(
            parsed.map((cfg, idx) => ({
              ...cfg,
              configOpen: idx === 0,
              selected: idx < 2,
              chartData: null,
              loading: false,
              error: null,
            }))
          );
          return;
        }
      }
    } catch {
      // Ignore
    }
    setCharts([makeChartDefaults(profile, 0)]);
  }, [profile, storageKey]);

  // Accept initial charts sent from Central Chat ("Open in Chart Studio")
  useEffect(() => {
    if (!initialStudioCharts || initialStudioCharts.length === 0) return;
    const imported = initialStudioCharts.map((ch) => {
      const ds = availableDatasets.find((d) => d.dataset_id === ch.dataset_id) || profile;
      return chartFromResponse(ch, ds);
    });
    setCharts(imported);
    setLayoutCols(imported.length >= 3 ? 3 : imported.length === 2 ? 2 : 1);
    onConsumeInitialCharts?.();
  }, [initialStudioCharts, availableDatasets, profile, onConsumeInitialCharts]);

  // Persist chart configs
  useEffect(() => {
    try {
      const toSave: PersistedChartConfig[] = charts.map(
        ({
          id,
          datasetId,
          chartType,
          xColumn,
          yColumn,
          aggregation,
          filterColumn,
          filterValue,
        }) => ({
          id,
          datasetId,
          chartType,
          xColumn,
          yColumn,
          aggregation,
          filterColumn,
          filterValue,
        })
      );
      window.localStorage.setItem(storageKey, JSON.stringify(toSave));
    } catch {
      // Ignore storage quota errors
    }
  }, [charts, storageKey]);

  const fetchCardChart = useCallback(
    async (item: StudioChartItem) => {
      if (!item.xColumn) return;
      if (item.chartType === 'scatter' && !item.yColumn) {
        setCharts((prev) =>
          prev.map((c) =>
            c.id === item.id ? { ...c, error: 'Scatter plots require both X and Y numeric columns.', loading: false } : c
          )
        );
        return;
      }

      setCharts((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, loading: true, error: null } : c))
      );

      const effectiveFilterCol =
        item.filterColumn || (item.datasetId === profile.dataset_id ? sharedFilter?.column || '' : '');
      const effectiveFilterVal =
        item.filterColumn && item.filterValue.trim()
          ? item.filterValue.trim()
          : item.datasetId === profile.dataset_id
          ? sharedFilter?.value || ''
          : '';

      try {
        const res = await generateChart(item.datasetId, {
          chart_type: item.chartType,
          x_column: item.xColumn,
          y_column: item.yColumn || undefined,
          aggregation: item.aggregation,
          filter_column: effectiveFilterCol || undefined,
          filter_value: effectiveFilterVal || undefined,
        });
        setCharts((prev) =>
          prev.map((c) => (c.id === item.id ? { ...c, chartData: res, loading: false, error: null } : c))
        );
      } catch (err) {
        setCharts((prev) =>
          prev.map((c) =>
            c.id === item.id
              ? {
                  ...c,
                  loading: false,
                  error: err instanceof Error ? err.message : 'Failed to build chart.',
                }
              : c
          )
        );
      }
    },
    [profile.dataset_id, sharedFilter]
  );

  // Sync first chart context with parent for "Ask about chart"
  useEffect(() => {
    const first = charts[0];
    if (first?.chartData) {
      onChartContextChange?.({
        chart_type: first.chartData.chart_type,
        x_column: first.xColumn,
        y_column: first.yColumn || undefined,
        aggregation: first.aggregation,
        data: first.chartData.data,
      });
    } else {
      onChartContextChange?.(null);
    }
  }, [charts, onChartContextChange]);

  // Fetch data for any chart whose config changed and has no fresh chartData
  const configSignature = charts
    .map(
      (c) =>
        `${c.id}:${c.datasetId}:${c.chartType}:${c.xColumn}:${c.yColumn}:${c.aggregation}:${c.filterColumn}:${c.filterValue}:${sharedFilter?.column || ''}:${sharedFilter?.value || ''}`
    )
    .join('|');

  useEffect(() => {
    charts.forEach((c) => {
      if (!c.chartData && !c.loading && !c.error && c.xColumn) {
        void fetchCardChart(c);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configSignature]);

  const updateCard = (id: string, patch: Partial<StudioChartItem>, invalidateData = true) => {
    setCharts((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              ...patch,
              ...(invalidateData ? { chartData: null, error: null } : {}),
            }
          : c
      )
    );
  };

  const handleAddChart = () => {
    const newItem = makeChartDefaults(profile, charts.length);
    newItem.configOpen = true;
    setCharts((prev) => [...prev, newItem]);
  };

  const handleDuplicateCard = (item: StudioChartItem) => {
    const clone: StudioChartItem = {
      ...item,
      id: `chart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      configOpen: false,
      selected: true,
    };
    setCharts((prev) => [...prev, clone]);
  };

  const handleRemoveCard = (id: string) => {
    setCharts((prev) => prev.filter((c) => c.id !== id));
  };

  const handleMoveCard = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= charts.length) return;
    setCharts((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const selectedCharts = charts.filter((c) => c.selected && c.chartData).map((c) => c.chartData!);

  const handleCompareSelected = async () => {
    setCompareError(null);
    const toCompare =
      selectedCharts.length >= 2
        ? selectedCharts
        : charts.filter((c) => c.chartData).slice(0, 2).map((c) => c.chartData!);

    if (toCompare.length < 2) {
      setCompareError('Select or build at least 2 charts to compare.');
      return;
    }

    setComparing(true);
    try {
      const res = await compareCharts(toCompare);
      setComparison(res);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Chart comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const handleExportPdf = async (mode: 'all' | 'selected' | 'stats_only' | 'single', singleChart?: ChartResponse) => {
    setExportingPdf(true);
    try {
      const exportCharts =
        mode === 'single' && singleChart
          ? [singleChart]
          : mode === 'selected'
          ? selectedCharts
          : mode === 'all'
          ? charts.filter((c) => c.chartData).map((c) => c.chartData!)
          : [];

      await downloadCustomPdfReport(profile.dataset_id, profile.filename, {
        title:
          mode === 'single' && singleChart
            ? `QUERYON Chart Report — ${singleChart.title}`
            : mode === 'stats_only'
            ? `QUERYON Statistical Summary — ${profile.filename}`
            : `QUERYON Multi-Chart Report — ${profile.filename}`,
        include_charts: mode !== 'stats_only',
        charts: exportCharts,
        comparison_result: comparison as unknown as Record<string, unknown> | null,
      });
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Failed to export PDF report.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePinCard = async (item: StudioChartItem) => {
    if (!item.chartData) return;
    try {
      await createPin({
        dataset_id: item.datasetId,
        title: item.chartData.title,
        item_type: 'chart',
        payload: { chart: item.chartData },
      });
      onPinned?.(`Pinned "${item.chartData.title}"`);
    } catch {
      // Non-blocking
    }
  };

  const gridClass =
    layoutCols === 1
      ? 'grid-cols-1'
      : layoutCols === 3
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
      : 'grid-cols-1 lg:grid-cols-2';

  return (
    <div className="space-y-4">
      {/* Studio Mode Switcher: Multi-Chart Workspace vs Predictive Analytics */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStudioMode('charts')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            studioMode === 'charts'
              ? 'bg-[#202020] text-[#D2F45C]'
              : 'bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Multi-Chart Workspace ({charts.length})
        </button>
        <button
          type="button"
          onClick={() => setStudioMode('predictive')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            studioMode === 'predictive'
              ? 'bg-[#202020] text-[#D2F45C]'
              : 'bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          Predictive Analytics
        </button>
      </div>

      {studioMode === 'predictive' ? (
        <PredictiveAnalyticsPanel profile={profile} datasets={availableDatasets} />
      ) : (
        <>
      {/* Multi-Chart Workspace Toolbar */}
      <GlassPanel className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Multi-Chart Studio ({charts.length})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Build independent charts, drag columns onto axes, compare metrics, or export PDF reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddChart}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C] hover:brightness-110 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add chart
          </button>

          {/* Layout switcher */}
          <div
            className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-0.5 text-xs"
            role="group"
            aria-label="Chart grid layout"
          >
            {([1, 2, 3] as const).map((cols) => (
              <button
                key={cols}
                type="button"
                onClick={() => setLayoutCols(cols)}
                title={`${cols}-column layout`}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition ${
                  layoutCols === cols
                    ? 'bg-[#202020] text-[#D2F45C]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cols === 1 ? (
                  <Columns className="w-3 h-3" />
                ) : (
                  <LayoutGrid className="w-3 h-3" />
                )}
                {cols} col
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleCompareSelected()}
            disabled={comparing || charts.filter((c) => c.chartData).length < 2}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-primary)] hover:border-[#258B87] disabled:opacity-50 transition cursor-pointer"
          >
            <GitCompare className="w-3.5 h-3.5 text-[#258B87]" />
            {comparing ? 'Comparing…' : `Compare charts (${selectedCharts.length})`}
          </button>

          <button
            type="button"
            onClick={() => void handleExportPdf('all')}
            disabled={exportingPdf || charts.filter((c) => c.chartData).length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-primary)] hover:border-[#258B87] disabled:opacity-50 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#258B87]" />
            {exportingPdf ? 'Exporting…' : 'Workspace PDF'}
          </button>

          {selectedCharts.length > 0 && (
            <button
              type="button"
              onClick={() => void handleExportPdf('selected')}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-subtle)] text-[var(--text-primary)] hover:border-[#258B87] disabled:opacity-50 transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Selected PDF ({selectedCharts.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportPdf('stats_only')}
            disabled={exportingPdf}
            title="Export PDF with statistics and insights only (no charts)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-subtle)] transition cursor-pointer"
          >
            Stats-only PDF
          </button>
        </div>
      </GlassPanel>

      {sharedFilter && (
        <div className="flex items-center justify-between px-4 py-2 rounded-xl bg-[#258B87]/10 border border-[#258B87]/25 text-xs">
          <span>
            Active cross-filter: <strong>{sharedFilter.column} = {sharedFilter.value}</strong>
          </span>
          <button
            type="button"
            onClick={() => onApplySharedFilter?.(null)}
            className="inline-flex items-center gap-1 font-semibold text-[#258B87] hover:underline"
          >
            <X className="w-3.5 h-3.5" /> Clear filter
          </button>
        </div>
      )}

      {compareError && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {compareError}
          </span>
          <button type="button" onClick={() => setCompareError(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Chart Comparison Results Panel */}
      {comparison && (
        <GlassPanel className="p-4 space-y-3 border border-[#258B87]/30">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-[#258B87]" />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Chart Comparison Findings
              </h3>
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                  comparison.compatible
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {comparison.compatible ? 'Compatible' : 'Incompatible'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportPdf('selected')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--card-subtle)] hover:bg-[#202020] hover:text-[#D2F45C] transition"
              >
                <Download className="w-3 h-3" /> Export Comparison PDF
              </button>
              <button
                type="button"
                onClick={() => setComparison(null)}
                className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <p className="text-xs text-[var(--text-primary)] leading-relaxed">{comparison.summary}</p>
          {!comparison.compatible && comparison.reason && (
            <p className="text-xs text-amber-700 dark:text-amber-300">{comparison.reason}</p>
          )}

          {comparison.chart_summaries.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--card-subtle)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-3 py-2">Chart</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Total</th>
                    <th className="px-3 py-2">Average</th>
                    <th className="px-3 py-2">Highest</th>
                    <th className="px-3 py-2">Lowest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {comparison.chart_summaries.map((cs, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 font-semibold">{cs.title}</td>
                      <td className="px-3 py-2">{cs.chart_type}</td>
                      <td className="px-3 py-2 tabular-nums">{cs.total.toLocaleString()}</td>
                      <td className="px-3 py-2 tabular-nums">{cs.average.toLocaleString()}</td>
                      <td className="px-3 py-2 tabular-nums">
                        {cs.highest_label}: {cs.highest_value.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {cs.lowest_label}: {cs.lowest_value.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {comparison.overlap_rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--card-subtle)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-3 py-2">Shared Category / Period</th>
                    {comparison.chart_summaries.map((cs, i) => (
                      <th key={i} className="px-3 py-2">
                        {cs.title}
                      </th>
                    ))}
                    <th className="px-3 py-2">Abs Diff</th>
                    <th className="px-3 py-2">% Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {comparison.overlap_rows.slice(0, 12).map((row, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5 font-medium">{row.category}</td>
                      <td className="px-3 py-1.5 tabular-nums">
                        {row.chart_1_value.toLocaleString()}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">
                        {row.chart_2_value.toLocaleString()}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">{row.abs_diff.toLocaleString()}</td>
                      <td className="px-3 py-1.5 tabular-nums">
                        {row.pct_diff !== null ? `${row.pct_diff}%` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassPanel>
      )}

      {/* Multi-Chart Grid */}
      <div className={`grid gap-4 ${gridClass}`}>
        {charts.map((item, idx) => {
          const cardDataset =
            availableDatasets.find((d) => d.dataset_id === item.datasetId) || profile;
          const colSearch = (colSearchByCard[item.id] || '').toLowerCase();
          const filteredCols = cardDataset.columns.filter((c) =>
            c.name.toLowerCase().includes(colSearch)
          );
          const numericCols = cardDataset.columns.filter((c) => c.semantic_type === 'numeric');

          return (
            <GlassPanel
              key={item.id}
              className="p-4 flex flex-col gap-3 min-w-0"
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => updateCard(item.id, { selected: !item.selected }, false)}
                    title="Select chart for comparison or PDF export"
                    className="mt-0.5 text-[var(--text-secondary)] hover:text-[#258B87]"
                  >
                    {item.selected ? (
                      <CheckSquare className="w-4 h-4 text-[#258B87]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                      {item.chartData?.title || `Chart ${idx + 1}: ${item.xColumn || 'Configure'}`}
                    </h3>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {cardDataset.filename} · {item.chartType.toUpperCase()} · {item.aggregation}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateCard(item.id, { configOpen: !item.configOpen }, false)}
                    title={item.configOpen ? 'Hide configuration' : 'Edit configuration'}
                    className={`p-1.5 rounded-lg text-xs transition ${
                      item.configOpen
                        ? 'bg-[#202020] text-[#D2F45C]'
                        : 'bg-[var(--card-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveCard(idx, -1)}
                    disabled={idx === 0}
                    title="Move up"
                    className="p-1.5 rounded-lg bg-[var(--card-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveCard(idx, 1)}
                    disabled={idx === charts.length - 1}
                    title="Move down"
                    className="p-1.5 rounded-lg bg-[var(--card-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateCard(item)}
                    title="Duplicate chart"
                    className="p-1.5 rounded-lg bg-[var(--card-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {item.chartData && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleExportPdf('single', item.chartData!)}
                        title="Export this chart to PDF"
                        className="p-1.5 rounded-lg bg-[var(--card-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePinCard(item)}
                        title="Pin chart"
                        className="p-1.5 rounded-lg bg-[var(--card-subtle)] text-[var(--text-secondary)] hover:text-[#258B87]"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {charts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCard(item.id)}
                      title="Remove chart"
                      className="p-1.5 rounded-lg bg-[var(--card-subtle)] text-rose-500 hover:bg-rose-500/15"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Expandable Independent Configuration Panel */}
              {item.configOpen && (
                <div className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] space-y-3 text-xs">
                  {/* Row 1: Dataset & Chart Type */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {availableDatasets.length > 1 && (
                      <select
                        value={item.datasetId}
                        onChange={(e) => {
                          const nextDs =
                            availableDatasets.find((d) => d.dataset_id === e.target.value) ||
                            profile;
                          const def = makeChartDefaults(nextDs, 0);
                          updateCard(item.id, {
                            datasetId: nextDs.dataset_id,
                            xColumn: def.xColumn,
                            yColumn: def.yColumn,
                            filterColumn: '',
                            filterValue: '',
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)] text-xs font-medium"
                      >
                        {availableDatasets.map((ds) => (
                          <option key={ds.dataset_id} value={ds.dataset_id}>
                            {ds.filename} ({ds.row_count.toLocaleString()} rows)
                          </option>
                        ))}
                      </select>
                    )}

                    <div className="flex flex-wrap gap-1">
                      {CHART_TYPES.map((ct) => {
                        const Icon = ct.icon;
                        const active = item.chartType === ct.id;
                        return (
                          <button
                            key={ct.id}
                            type="button"
                            onClick={() => updateCard(item.id, { chartType: ct.id })}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition ${
                              active
                                ? 'bg-[#202020] text-[#D2F45C]'
                                : 'bg-[var(--card-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {ct.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 2: Searchable Draggable Columns (handles wide datasets cleanly) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={colSearchByCard[item.id] || ''}
                          onChange={(e) =>
                            setColSearchByCard((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder={`Search ${cardDataset.columns.length} columns (drag to axes below)…`}
                          className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)] text-xs"
                        />
                      </div>
                    </div>
                    <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1.5 p-1.5 rounded-lg bg-[var(--card-bg)] border border-[var(--border-subtle)]">
                      {filteredCols.map((col) => (
                        <span
                          key={col.name}
                          draggable
                          onDragStart={() => setDraggedCol({ cardId: item.id, colName: col.name })}
                          onDragEnd={() => {
                            setDraggedCol(null);
                            setDragTarget(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--card-subtle)] border border-[var(--border-subtle)] text-[11px] font-medium cursor-grab active:cursor-grabbing hover:border-[#258B87]"
                        >
                          <GripVertical className="w-3 h-3 text-[var(--text-muted)]" />
                          <span>{col.name}</span>
                          <span className="text-[9px] uppercase text-[var(--text-muted)]">
                            {col.semantic_type.slice(0, 3)}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Row 3: Drop Zones + Dropdown Fallbacks (adapts labels for Pie) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {/* X / Category */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragTarget({ cardId: item.id, zone: 'x' });
                      }}
                      onDragLeave={() => setDragTarget(null)}
                      onDrop={() => {
                        if (draggedCol && draggedCol.cardId === item.id) {
                          updateCard(item.id, { xColumn: draggedCol.colName });
                        }
                        setDragTarget(null);
                      }}
                      className={`p-2 rounded-lg border transition ${
                        dragTarget?.cardId === item.id && dragTarget.zone === 'x'
                          ? 'border-[#258B87] bg-[#258B87]/10'
                          : 'border-[var(--border-subtle)] bg-[var(--card-bg)]'
                      }`}
                    >
                      <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                        {item.chartType === 'pie' ? 'Category' : 'X-Axis'}
                      </label>
                      <select
                        value={item.xColumn}
                        onChange={(e) => updateCard(item.id, { xColumn: e.target.value })}
                        className="w-full px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--card-subtle)] text-xs"
                      >
                        {cardDataset.columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Y / Value */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragTarget({ cardId: item.id, zone: 'y' });
                      }}
                      onDragLeave={() => setDragTarget(null)}
                      onDrop={() => {
                        if (draggedCol && draggedCol.cardId === item.id) {
                          updateCard(item.id, { yColumn: draggedCol.colName });
                        }
                        setDragTarget(null);
                      }}
                      className={`p-2 rounded-lg border transition ${
                        dragTarget?.cardId === item.id && dragTarget.zone === 'y'
                          ? 'border-[#258B87] bg-[#258B87]/10'
                          : 'border-[var(--border-subtle)] bg-[var(--card-bg)]'
                      }`}
                    >
                      <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                        {item.chartType === 'pie' ? 'Value' : 'Y-Axis'}
                      </label>
                      <select
                        value={item.yColumn}
                        onChange={(e) => updateCard(item.id, { yColumn: e.target.value })}
                        className="w-full px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--card-subtle)] text-xs"
                      >
                        {item.chartType !== 'scatter' && <option value="">Row count</option>}
                        {numericCols.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Aggregation */}
                    <div className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]">
                      <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                        Aggregation
                      </label>
                      <select
                        value={item.aggregation}
                        disabled={item.chartType === 'scatter'}
                        onChange={(e) =>
                          updateCard(item.id, { aggregation: e.target.value as AggregationType })
                        }
                        className="w-full px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--card-subtle)] text-xs disabled:opacity-50"
                      >
                        {AGGREGATIONS.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Row 4: Independent Filter Drop Zone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragTarget({ cardId: item.id, zone: 'filter' });
                    }}
                    onDragLeave={() => setDragTarget(null)}
                    onDrop={() => {
                      if (draggedCol && draggedCol.cardId === item.id) {
                        updateCard(item.id, { filterColumn: draggedCol.colName });
                      }
                      setDragTarget(null);
                    }}
                    className={`flex flex-wrap items-center gap-2 p-2 rounded-lg border ${
                      dragTarget?.cardId === item.id && dragTarget.zone === 'filter'
                        ? 'border-[#258B87] bg-[#258B87]/10'
                        : 'border-[var(--border-subtle)] bg-[var(--card-bg)]'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                      Filter:
                    </span>
                    <select
                      value={item.filterColumn}
                      onChange={(e) => updateCard(item.id, { filterColumn: e.target.value })}
                      className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--card-subtle)] text-xs"
                    >
                      <option value="">None</option>
                      {cardDataset.columns.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {item.filterColumn && (
                      <input
                        type="text"
                        value={item.filterValue}
                        onChange={(e) => updateCard(item.id, { filterValue: e.target.value })}
                        placeholder={`Value for ${item.filterColumn}…`}
                        className="flex-1 min-w-[120px] px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--card-subtle)] text-xs"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Chart Preview Body */}
              {item.loading ? (
                <LoadingState message="Computing chart…" />
              ) : item.error ? (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{item.error}</span>
                </div>
              ) : item.chartData ? (
                <div className="space-y-2">
                  {item.chartData.disclosure && (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                      <Info className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.chartData.disclosure}</span>
                    </div>
                  )}
                  <div className="h-[290px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {item.chartData.chart_type === 'bar' ? (
                        <BarChart
                          data={item.chartData.data}
                          margin={{ top: 10, right: 16, left: 6, bottom: 24 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                          <XAxis
                            dataKey="x"
                            tick={{ fontSize: 11, fill: '#3D6777' }}
                            interval="preserveStartEnd"
                          />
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
                            name={item.chartData.y_label}
                            fill="#258B87"
                            radius={[6, 6, 0, 0]}
                            className="cursor-pointer"
                            onClick={(entry) => {
                              if (
                                entry &&
                                entry.x !== undefined &&
                                item.datasetId === profile.dataset_id
                              ) {
                                onApplySharedFilter?.({
                                  column: item.xColumn,
                                  value: String(entry.x),
                                });
                              }
                            }}
                          />
                        </BarChart>
                      ) : item.chartData.chart_type === 'line' ? (
                        <LineChart
                          data={item.chartData.data}
                          margin={{ top: 10, right: 16, left: 6, bottom: 24 }}
                        >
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
                            name={item.chartData.y_label}
                            stroke="#6574D8"
                            strokeWidth={2.5}
                            dot={{ r: 3.5, fill: '#6574D8' }}
                          />
                        </LineChart>
                      ) : item.chartData.chart_type === 'pie' ? (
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
                            data={item.chartData.data}
                            dataKey="y"
                            nameKey="x"
                            cx="50%"
                            cy="50%"
                            innerRadius={45}
                            outerRadius={95}
                            paddingAngle={2}
                            className="cursor-pointer"
                            onClick={(entry) => {
                              if (
                                entry &&
                                entry.x !== undefined &&
                                item.datasetId === profile.dataset_id
                              ) {
                                onApplySharedFilter?.({
                                  column: item.xColumn,
                                  value: String(entry.x),
                                });
                              }
                            }}
                          >
                            {item.chartData.data.map((_, cIdx) => (
                              <Cell key={cIdx} fill={CHART_COLORS[cIdx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                        </PieChart>
                      ) : (
                        <ScatterChart margin={{ top: 10, right: 16, left: 6, bottom: 24 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                          <XAxis
                            type="number"
                            dataKey="x"
                            name={item.chartData.x_label}
                            tick={{ fontSize: 11, fill: '#3D6777' }}
                          />
                          <YAxis
                            type="number"
                            dataKey="y"
                            name={item.chartData.y_label}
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
                            name={`${item.chartData.y_label} vs ${item.chartData.x_label}`}
                            data={item.chartData.data}
                            fill="#258B87"
                          />
                        </ScatterChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : null}
            </GlassPanel>
          );
        })}
      </div>

      {onAskAboutChart && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onAskAboutChart}
            className="text-xs font-semibold text-[#258B87] hover:underline"
          >
            Ask Queryon AI about the primary chart →
          </button>
        </div>
      )}
        </>
      )}
    </div>
  );
}
