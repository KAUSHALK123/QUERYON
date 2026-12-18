import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Download,
  Info,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  downloadCustomPdfReport,
  runForecast,
  runGrowthOpportunities,
  runWhatIf,
} from '../services/api';
import type {
  DatasetProfile,
  ForecastGranularity,
  ForecastMethod,
  ForecastResponse,
  GrowthOpportunityResponse,
  WhatIfResponse,
} from '../types/api';
import { GlassPanel } from './GlassPanel';
import { LoadingState } from './StateViews';

interface PredictiveAnalyticsPanelProps {
  profile: DatasetProfile;
  datasets?: DatasetProfile[];
}

type PredictiveSubTab = 'forecast' | 'whatif' | 'growth';

export function PredictiveAnalyticsPanel({ profile, datasets }: PredictiveAnalyticsPanelProps) {
  const availableDatasets = useMemo(
    () => (datasets && datasets.length > 0 ? datasets : [profile]),
    [datasets, profile]
  );

  const [subTab, setSubTab] = useState<PredictiveSubTab>('forecast');
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(profile.dataset_id);
  const activeDs = useMemo(
    () => availableDatasets.find((d) => d.dataset_id === selectedDatasetId) || profile,
    [availableDatasets, selectedDatasetId, profile]
  );

  const dateCols = activeDs.datetime_columns;
  const numCols = activeDs.numeric_columns;
  const catCols = activeDs.categorical_columns;

  // Forecasting state
  const [fcDateCol, setFcDateCol] = useState<string>(dateCols[0] || '');
  const [fcTargetCol, setFcTargetCol] = useState<string>(numCols[0] || '');
  const [fcFilterCol, setFcFilterCol] = useState<string>('');
  const [fcFilterVal, setFcFilterVal] = useState<string>('');
  const [fcGranularity, setFcGranularity] = useState<ForecastGranularity>('monthly');
  const [fcHorizon, setFcHorizon] = useState<number>(3);
  const [fcMethod, setFcMethod] = useState<ForecastMethod>('linear_regression');
  const [fcResult, setFcResult] = useState<ForecastResponse | null>(null);
  const [fcLoading, setFcLoading] = useState(false);
  const [fcError, setFcError] = useState<string | null>(null);

  // What-If state
  const [wiTargetCol, setWiTargetCol] = useState<string>(numCols[0] || '');
  const [wiVolPct, setWiVolPct] = useState<number>(10);
  const [wiPricePct, setWiPricePct] = useState<number>(0);
  const [wiGrowthPct, setWiGrowthPct] = useState<number>(0);
  const [wiCostPct, setWiCostPct] = useState<number>(0);
  const [wiExplicitMargin, setWiExplicitMargin] = useState<string>('');
  const [wiResult, setWiResult] = useState<WhatIfResponse | null>(null);
  const [wiLoading, setWiLoading] = useState(false);
  const [wiError, setWiError] = useState<string | null>(null);

  // Growth Opportunities state
  const [goCatCol, setGoCatCol] = useState<string>(catCols[0] || '');
  const [goTargetCol, setGoTargetCol] = useState<string>(numCols[0] || '');
  const [goHorizon, setGoHorizon] = useState<number>(3);
  const [goResult, setGoResult] = useState<GrowthOpportunityResponse | null>(null);
  const [goLoading, setGoLoading] = useState(false);
  const [goError, setGoError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedDatasetId(profile.dataset_id);
  }, [profile.dataset_id]);

  useEffect(() => {
    setFcDateCol(activeDs.datetime_columns[0] || '');
    setFcTargetCol(activeDs.numeric_columns[0] || '');
    setWiTargetCol(activeDs.numeric_columns[0] || '');
    setGoCatCol(activeDs.categorical_columns[0] || '');
    setGoTargetCol(activeDs.numeric_columns[0] || '');
    setFcResult(null);
    setWiResult(null);
    setGoResult(null);
    setFcError(null);
    setWiError(null);
    setGoError(null);
  }, [activeDs]);

  const handleRunForecast = async () => {
    if (!fcDateCol || !fcTargetCol) {
      setFcError('Select both a date column and a numeric target column.');
      return;
    }
    setFcLoading(true);
    setFcError(null);
    try {
      const res = await runForecast(activeDs.dataset_id, {
        date_column: fcDateCol,
        target_column: fcTargetCol,
        filter_column: fcFilterCol || undefined,
        filter_value: fcFilterVal.trim() || undefined,
        granularity: fcGranularity,
        horizon: fcHorizon,
        method: fcMethod,
      });
      setFcResult(res);
    } catch (err) {
      setFcResult(null);
      setFcError(err instanceof Error ? err.message : 'Forecast failed.');
    } finally {
      setFcLoading(false);
    }
  };

  // Auto-run What-If when sliders change
  useEffect(() => {
    if (subTab !== 'whatif' || !wiTargetCol) return;
    const t = setTimeout(async () => {
      setWiLoading(true);
      setWiError(null);
      try {
        const marginNum = wiExplicitMargin.trim() !== '' ? Number(wiExplicitMargin) : null;
        const res = await runWhatIf(activeDs.dataset_id, {
          target_column: wiTargetCol,
          volume_change_pct: wiVolPct,
          price_change_pct: wiPricePct,
          growth_change_pct: wiGrowthPct,
          cost_change_pct: wiCostPct,
          explicit_margin_pct: marginNum !== null && !Number.isNaN(marginNum) ? marginNum : null,
        });
        setWiResult(res);
      } catch (err) {
        setWiError(err instanceof Error ? err.message : 'What-if simulation failed.');
      } finally {
        setWiLoading(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [subTab, activeDs.dataset_id, wiTargetCol, wiVolPct, wiPricePct, wiGrowthPct, wiCostPct, wiExplicitMargin]);

  const handleRunGrowth = async () => {
    if (!goCatCol || !goTargetCol) {
      setGoError('Select both a category column and a numeric target column.');
      return;
    }
    setGoLoading(true);
    setGoError(null);
    try {
      const res = await runGrowthOpportunities(activeDs.dataset_id, {
        category_column: goCatCol,
        target_column: goTargetCol,
        date_column: activeDs.datetime_columns[0] || undefined,
        horizon: goHorizon,
      });
      setGoResult(res);
    } catch (err) {
      setGoResult(null);
      setGoError(err instanceof Error ? err.message : 'Growth analysis failed.');
    } finally {
      setGoLoading(false);
    }
  };

  // Combined chart data with solid `actual` and dashed `predicted` (connected at last actual point)
  const combinedForecastSeries = useMemo(() => {
    if (!fcResult) return [];
    const hist = fcResult.historical.map((h, i) => ({
      period: h.period,
      actual: h.actual,
      predicted: i === fcResult.historical.length - 1 ? h.actual : null,
    }));
    const fc = fcResult.forecast.map((f) => ({
      period: f.period,
      actual: null as number | null,
      predicted: f.predicted,
    }));
    return [...hist, ...fc];
  }, [fcResult]);

  return (
    <div className="space-y-4">
      {/* Sub-Navigation & Dataset Selector */}
      <GlassPanel className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'forecast', label: 'Forecasting', icon: TrendingUp },
              { id: 'whatif', label: 'What-If Simulator', icon: Sliders },
              { id: 'growth', label: 'Growth Opportunities', icon: Award },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-[#202020] text-[#D2F45C]'
                    : 'bg-[var(--card-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {availableDatasets.length > 1 && (
          <select
            value={activeDs.dataset_id}
            onChange={(e) => setSelectedDatasetId(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] text-xs font-semibold"
          >
            {availableDatasets.map((ds) => (
              <option key={ds.dataset_id} value={ds.dataset_id}>
                {ds.filename} ({ds.row_count.toLocaleString()} rows)
              </option>
            ))}
          </select>
        )}
      </GlassPanel>

      {/* A. FORECASTING */}
      {subTab === 'forecast' && (
        <div className="space-y-4">
          <GlassPanel className="p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                  Date Column
                </label>
                <select
                  value={fcDateCol}
                  onChange={(e) => setFcDateCol(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                >
                  {dateCols.length === 0 ? (
                    <option value="">No datetime column</option>
                  ) : (
                    dateCols.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                  Target Metric
                </label>
                <select
                  value={fcTargetCol}
                  onChange={(e) => setFcTargetCol(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                >
                  {numCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                  Granularity
                </label>
                <select
                  value={fcGranularity}
                  onChange={(e) => setFcGranularity(e.target.value as ForecastGranularity)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                  Method
                </label>
                <select
                  value={fcMethod}
                  onChange={(e) => setFcMethod(e.target.value as ForecastMethod)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                >
                  <option value="linear_regression">Linear Regression</option>
                  <option value="moving_average">Moving Average</option>
                  <option value="exponential_smoothing">Exponential Smoothing</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                  Horizon ({fcHorizon})
                </label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={fcHorizon}
                  onChange={(e) => setFcHorizon(Math.max(1, Math.min(24, Number(e.target.value) || 3)))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => void handleRunForecast()}
                  disabled={fcLoading || dateCols.length === 0}
                  className="w-full py-1.5 px-3 rounded-xl font-bold bg-[#202020] text-[#D2F45C] hover:brightness-110 disabled:opacity-40 transition cursor-pointer"
                >
                  {fcLoading ? 'Forecasting…' : 'Run Forecast'}
                </button>
              </div>
            </div>

            {catCols.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                  Category Filter (optional):
                </span>
                <select
                  value={fcFilterCol}
                  onChange={(e) => setFcFilterCol(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                >
                  <option value="">All records</option>
                  {catCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {fcFilterCol && (
                  <input
                    type="text"
                    value={fcFilterVal}
                    onChange={(e) => setFcFilterVal(e.target.value)}
                    placeholder={`Filter ${fcFilterCol} value…`}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                  />
                )}
              </div>
            )}
          </GlassPanel>

          {fcError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{fcError}</span>
            </div>
          )}

          {fcLoading && <LoadingState message="Running chronological train/test evaluation and forecasting…" />}

          {fcResult && (
            <GlassPanel className="p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {fcResult.target_column} Forecast ({fcResult.granularity}, +{fcResult.horizon} periods)
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Chronological split: {fcResult.train_periods} train / {fcResult.test_periods} test · Solid = Historical · Dashed = Forecast
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void downloadCustomPdfReport(activeDs.dataset_id, activeDs.filename, {
                      title: `QUERYON Predictive Forecast — ${fcResult.target_column}`,
                      include_charts: false,
                      predictive_result: fcResult as unknown as Record<string, unknown>,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C]"
                >
                  <Download className="w-3.5 h-3.5" /> Export Forecast PDF
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-[var(--card-subtle)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">MAE</div>
                  <div className="font-bold tabular-nums">{fcResult.metrics.mae.toLocaleString()}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--card-subtle)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">RMSE</div>
                  <div className="font-bold tabular-nums">{fcResult.metrics.rmse.toLocaleString()}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--card-subtle)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Baseline RMSE</div>
                  <div className="font-bold tabular-nums">
                    {fcResult.metrics.baseline_rmse.toLocaleString()}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--card-subtle)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Hist Growth</div>
                  <div className="font-bold tabular-nums">
                    {fcResult.historical_growth_pct !== null ? `${fcResult.historical_growth_pct}%` : 'N/A'}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--card-subtle)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Pred Growth</div>
                  <div className="font-bold tabular-nums text-[#258B87]">
                    {fcResult.predicted_growth_pct !== null ? `${fcResult.predicted_growth_pct}%` : 'N/A'}
                  </div>
                </div>
              </div>

              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={combinedForecastSeries} margin={{ top: 10, right: 20, left: 10, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#3D6777' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#3D6777' }} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="actual"
                      name="Historical (Actual)"
                      stroke="#258B87"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="predicted"
                      name="Predicted (Forecast)"
                      stroke="#6574D8"
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                      dot={{ r: 4 }}
                      connectNulls={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="text-[11px] text-[var(--text-secondary)] space-y-1">
                {fcResult.assumptions.concat(fcResult.limitations).map((note, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#258B87]" />
                    <span>{note}</span>
                  </div>
                ))}
              </div>
            </GlassPanel>
          )}
        </div>
      )}

      {/* B. WHAT-IF SIMULATOR */}
      {subTab === 'whatif' && (
        <div className="space-y-4">
          <GlassPanel className="p-4 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Scenario Simulator (0 LLM Calls)
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Deterministic multiplier simulation on observed baseline totals — distinct from statistical forecasts.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={wiTargetCol}
                  onChange={(e) => setWiTargetCol(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                >
                  {numCols.map((c) => (
                    <option key={c} value={c}>
                      Target: {c}
                    </option>
                  ))}
                </select>
                {wiResult && (
                  <button
                    type="button"
                    onClick={() =>
                      void downloadCustomPdfReport(activeDs.dataset_id, activeDs.filename, {
                        title: `QUERYON What-If Simulation — ${wiResult.target_column}`,
                        include_charts: false,
                        predictive_result: wiResult as unknown as Record<string, unknown>,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold bg-[#202020] text-[#D2F45C]"
                  >
                    <Download className="w-3.5 h-3.5" /> Export PDF
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { label: 'Sales Volume Change (%)', val: wiVolPct, set: setWiVolPct },
                { label: 'Unit Price Change (%)', val: wiPricePct, set: setWiPricePct },
                { label: 'Additional Revenue Growth (%)', val: wiGrowthPct, set: setWiGrowthPct },
                { label: 'Variable Cost Change (%)', val: wiCostPct, set: setWiCostPct },
              ].map((ctrl) => (
                <div key={ctrl.label} className="p-3 rounded-xl bg-[var(--card-subtle)] space-y-2">
                  <div className="flex justify-between font-semibold">
                    <span>{ctrl.label}</span>
                    <span className="tabular-nums text-[#258B87]">{ctrl.val > 0 ? `+${ctrl.val}%` : `${ctrl.val}%`}</span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={100}
                    step={1}
                    value={ctrl.val}
                    onChange={(e) => ctrl.set(Number(e.target.value))}
                    className="w-full accent-[#258B87]"
                  />
                </div>
              ))}
              <div className="p-3 rounded-xl bg-[var(--card-subtle)] space-y-1.5">
                <label className="block font-semibold">
                  Explicit Baseline Profit Margin % (optional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="Leave blank if cost/profit col exists"
                  value={wiExplicitMargin}
                  onChange={(e) => setWiExplicitMargin(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
                />
              </div>
            </div>

            {wiError && <div className="text-rose-600">{wiError}</div>}
            {wiLoading && !wiResult && <LoadingState message="Calculating scenario…" />}
            {wiResult && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)]">
                    <div className="text-[10px] uppercase text-[var(--text-muted)]">Baseline {wiResult.target_column}</div>
                    <div className="text-base font-bold tabular-nums">{wiResult.baseline_revenue.toLocaleString()}</div>
                  </div>
                  <div className="p-3 rounded-xl border border-[#258B87]/40 bg-[#258B87]/5">
                    <div className="text-[10px] uppercase text-[var(--text-muted)]">Simulated {wiResult.target_column}</div>
                    <div className="text-base font-bold tabular-nums text-[#258B87]">
                      {wiResult.simulated_revenue.toLocaleString()} ({wiResult.revenue_diff_pct}%)
                    </div>
                  </div>
                  {wiResult.profit_available ? (
                    <>
                      <div className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)]">
                        <div className="text-[10px] uppercase text-[var(--text-muted)]">Baseline Profit</div>
                        <div className="text-base font-bold tabular-nums">
                          {wiResult.baseline_profit?.toLocaleString()}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-[#6574D8]/40 bg-[#6574D8]/5">
                        <div className="text-[10px] uppercase text-[var(--text-muted)]">Simulated Profit</div>
                        <div className="text-base font-bold tabular-nums text-[#6574D8]">
                          {wiResult.simulated_profit?.toLocaleString()} ({wiResult.profit_diff_pct}%)
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="sm:col-span-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 flex items-center gap-2">
                      <Info className="w-4 h-4 shrink-0" />
                      <span>{wiResult.profit_note}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </GlassPanel>
        </div>
      )}

      {/* C. GROWTH OPPORTUNITY ANALYSIS */}
      {subTab === 'growth' && (
        <div className="space-y-4">
          <GlassPanel className="p-4 flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                Category / Product Column
              </label>
              <select
                value={goCatCol}
                onChange={(e) => setGoCatCol(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
              >
                {catCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                Target Metric
              </label>
              <select
                value={goTargetCol}
                onChange={(e) => setGoTargetCol(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
              >
                {numCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[var(--text-secondary)] mb-1">
                Forecast Horizon
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={goHorizon}
                onChange={(e) => setGoHorizon(Math.max(1, Math.min(12, Number(e.target.value) || 3)))}
                className="w-20 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleRunGrowth()}
              disabled={goLoading || catCols.length === 0}
              className="px-4 py-1.5 rounded-xl font-bold bg-[#202020] text-[#D2F45C] disabled:opacity-40 cursor-pointer"
            >
              {goLoading ? 'Ranking…' : 'Analyze Growth'}
            </button>
          </GlassPanel>

          {goError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700">
              {goError}
            </div>
          )}

          {goLoading && <LoadingState message="Ranking categories and forecasting growth…" />}

          {goResult && (
            <GlassPanel className="p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Growth Opportunity Rankings ({goResult.category_column})
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">{goResult.selection_criteria}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void downloadCustomPdfReport(activeDs.dataset_id, activeDs.filename, {
                      title: `QUERYON Growth Opportunities — ${goResult.category_column}`,
                      include_charts: true,
                      charts: [goResult.chart],
                      predictive_result: goResult as unknown as Record<string, unknown>,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C]"
                >
                  <Download className="w-3.5 h-3.5" /> Export Growth PDF
                </button>
              </div>

              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={goResult.chart.data} margin={{ top: 10, right: 16, left: 6, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,24,23,0.08)" />
                    <XAxis dataKey="x" tick={{ fontSize: 11, fill: '#3D6777' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#3D6777' }} />
                    <Tooltip />
                    <Bar dataKey="y" name={goResult.target_column} fill="#258B87" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[var(--card-subtle)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Total</th>
                      <th className="px-3 py-2">Share %</th>
                      <th className="px-3 py-2">Hist Growth</th>
                      <th className="px-3 py-2">Pred Growth</th>
                      <th className="px-3 py-2">Margin %</th>
                      <th className="px-3 py-2">CV</th>
                      <th className="px-3 py-2">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                    {goResult.rankings.map((r) => (
                      <tr key={r.category}>
                        <td className="px-3 py-2 font-semibold">{r.category}</td>
                        <td className="px-3 py-2">{r.historical_total.toLocaleString()}</td>
                        <td className="px-3 py-2">{r.revenue_share_pct}%</td>
                        <td className="px-3 py-2">
                          {r.historical_growth_pct !== null ? `${r.historical_growth_pct}%` : '—'}
                        </td>
                        <td className="px-3 py-2">
                          {r.predicted_growth_pct !== null ? `${r.predicted_growth_pct}%` : '—'}
                        </td>
                        <td className="px-3 py-2">
                          {r.margin_pct !== null ? `${r.margin_pct}%` : '—'}
                        </td>
                        <td className="px-3 py-2">{r.variability_cv ?? '—'}</td>
                        <td className="px-3 py-2 font-bold text-[#258B87]">{r.opportunity_score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassPanel>
          )}
        </div>
      )}
    </div>
  );
}
