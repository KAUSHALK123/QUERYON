export type SemanticType = 'numeric' | 'categorical' | 'datetime' | 'boolean' | 'identifier';
export type ChartType = 'bar' | 'line' | 'pie' | 'scatter';
export type AggregationType = 'sum' | 'avg' | 'count' | 'min' | 'max';

export interface ColumnProfile {
  name: string;
  raw_dtype: string;
  semantic_type: SemanticType;
  missing_count: number;
  missing_pct: number;
  unique_count: number;
  min_value: string | number | null;
  max_value: string | number | null;
  mean: number | null;
  median: number | null;
  std: number | null;
  sample_values: (string | number | boolean | null)[];
}

export interface DatasetProfile {
  dataset_id: string;
  filename: string;
  file_size_bytes: number;
  row_count: number;
  column_count: number;
  created_at: string;
  columns: ColumnProfile[];
  numeric_columns: string[];
  categorical_columns: string[];
  datetime_columns: string[];
  boolean_columns: string[];
  identifier_columns: string[];
  duplicate_rows: number;
  total_missing_cells: number;
}

export interface UploadResponse {
  uploaded: DatasetProfile[];
  errors: { filename: string; error: string }[];
}

export interface SampleDatasetInfo {
  filename: string;
  description: string;
}

export interface PreviewResponse {
  dataset_id: string;
  filename: string;
  total_rows: number;
  filtered_rows: number;
  page: number;
  page_size: number;
  total_pages: number;
  columns: ColumnProfile[];
  rows: Record<string, string | number | boolean | null>[];
}

export interface KPICardData {
  label: string;
  value: string | number;
  subtitle?: string | null;
}

export interface CategoryDistribution {
  column: string;
  items: { label: string; count: number }[];
  total_categories: number;
  truncated: boolean;
}

export interface TimeTrend {
  date_column: string;
  metric_column: string;
  points: { period: string; value: number }[];
}

export interface DashboardResponse {
  dataset_id: string;
  filename: string;
  kpis: KPICardData[];
  numeric_summaries: ColumnProfile[];
  category_distributions: CategoryDistribution[];
  time_trends: TimeTrend[];
  duplicate_rows: number;
  total_missing_cells: number;
  completeness_pct: number;
}

export interface DataQualityIssue {
  column: string | null;
  issue_type: string;
  severity: 'info' | 'warning' | 'high';
  count: number;
  percentage: number | null;
  description: string;
}

export interface DataQualityResponse {
  dataset_id: string;
  filename: string;
  row_count: number;
  column_count: number;
  duplicate_rows: number;
  total_missing_cells: number;
  completeness_pct: number;
  issues: DataQualityIssue[];
}

export interface AnomalyItem {
  column: string;
  row_index: number;
  value: number;
  q1: number;
  q3: number;
  iqr: number;
  lower_bound: number;
  upper_bound: number;
  direction: 'high' | 'low';
  excess_amount?: number;
  excess_pct?: number | null;
  reason: string;
  implication?: string;
  limitation?: string;
  row_preview: Record<string, string | number | boolean | null>;
}

export interface InsightItem {
  title: string;
  category: 'performance' | 'trend' | 'concentration' | 'quality' | 'anomaly';
  summary: string;
  supporting_calculation: string;
  limitation?: string | null;
}

export interface InsightsResponse {
  dataset_id: string;
  filename: string;
  insights: InsightItem[];
  narrative_summary: string;
  llm_used: boolean;
}

export interface SkippedAnomalyColumn {
  column: string;
  reason: string;
}

export interface AnomalyResponse {
  dataset_id: string;
  filename: string;
  method: string;
  total_anomalies: number;
  anomalies: AnomalyItem[];
  skipped_columns: SkippedAnomalyColumn[];
  note: string;
}

export interface ChartRequest {
  chart_type: ChartType;
  x_column: string;
  y_column?: string;
  aggregation: AggregationType;
  filter_column?: string;
  filter_value?: string;
  limit?: number;
}

export interface ChartResponse {
  dataset_id: string;
  chart_type: ChartType;
  title: string;
  x_label: string;
  y_label: string;
  aggregation: string | null;
  data: { x: string | number; y: number }[];
  total_points: number;
  sampled_or_truncated: boolean;
  disclosure: string | null;
}

export interface ChartComparisonSummary {
  chart_index: number;
  title: string;
  chart_type: ChartType;
  y_label: string;
  points: number;
  highest_label: string;
  highest_value: number;
  lowest_label: string;
  lowest_value: number;
  total: number;
  average: number;
}

export interface ChartComparisonOverlapRow {
  category: string;
  chart_1_value: number;
  chart_2_value: number;
  abs_diff: number;
  pct_diff: number | null;
}

export interface ChartComparisonResult {
  compatible: boolean;
  reason: string | null;
  summary: string;
  chart_summaries: ChartComparisonSummary[];
  overlap_rows: ChartComparisonOverlapRow[];
}

export type AnalysisMode = 'local' | 'smart' | 'deep';

export interface QueryResponse {
  dataset_id: string;
  filename: string;
  question: string;
  route: 'deterministic' | 'llm' | 'clarification' | 'unsupported';
  mode?: AnalysisMode;
  scope?: string;
  answer: string;
  columns: string[];
  rows: Record<string, string | number | boolean | null>[];
  sql: string | null;
  sql_params: (string | number | boolean | null)[];
  analytical_method: string;
  chart: ChartResponse | null;
  charts?: ChartResponse[];
  data_quality_warnings: string[];
  assumptions: string[];
  clarification_options: string[];
  workflow_steps?: { tool: string; status: string; detail: string }[];
  provenance?: Record<string, unknown>;
  engine_used?: 'duckdb' | 'pandas' | 'hybrid';
  python_code?: string | null;
  python_code_label?: string | null;
  query_plan?: Record<string, unknown> | null;
  cache_hit?: boolean;
  llm_called: boolean;
  tokens_used: number;
  execution_ms: number;
}

export interface WorkflowStepDef {
  type: string;
  config: Record<string, unknown>;
}

export interface WorkflowDef {
  workflow_id: string;
  name: string;
  description: string;
  required_capabilities?: string[];
  steps: WorkflowStepDef[];
  created_at?: string;
  updated_at?: string;
}

export interface WorkflowStepTrace {
  step_number: number;
  tool_name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'requires_approval';
  engine: string;
  duration_ms: number;
  summary: string;
  error?: string | null;
}

export interface WorkflowRunResult {
  run_id: string;
  workflow_id?: string;
  workflow_name: string;
  dataset_id?: string;
  dataset_filename?: string;
  status: string;
  trace: WorkflowStepTrace[];
  charts?: ChartResponse[];
  tables?: { title: string; columns: string[]; rows: Record<string, unknown>[] }[];
  findings?: string[];
  summary: string;
  report_ready?: boolean;
  llm_calls: number;
  tokens_used: number;
  duration_ms: number;
  created_at?: string;
}

export interface SavedPromptRecord {
  prompt_id: string;
  title: string;
  prompt_text: string;
  category: string;
  created_at?: string;
  updated_at?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  response?: QueryResponse;
  created_at: string;
}

export interface ChatWorkspace {
  chat_id: string;
  dataset_id: string | null;
  dataset_filename: string | null;
  dataset_available?: boolean;
  title: string;
  messages: ChatMessage[];
  analytical_context: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface LLMUsageSummary {
  total_questions: number;
  deterministic_count: number;
  llm_assisted_count: number;
  clarification_count: number;
  llm_calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  cache_hits?: number;
  cache_misses?: number;
  llm_free_rate_pct: number;
}

export interface CorrelationResponse {
  dataset_id: string;
  columns: string[];
  matrix: Record<string, string | number | null>[];
  pairs: {
    col_a: string;
    col_b: string;
    r: number;
    strength: string;
    direction: string;
  }[];
  note: string;
}

export interface DatasetIntelligenceProfile {
  dataset_id: string;
  dataset_version: number;
  filename: string;
  status: 'processing' | 'ready' | 'semantic_unavailable' | 'failed';
  row_count: number;
  column_count: number;
  numeric_columns: string[];
  categorical_columns: string[];
  datetime_columns: string[];
  boolean_columns: string[];
  identifier_columns: string[];
  date_ranges: Record<string, { min: string; max: string }>;
  important_metrics: string[];
  derived_metrics: { name: string; formula: string; description: string }[];
  key_findings: string[];
  quality_warnings: string[];
  anomaly_count: number;
  top_relationships: {
    col_a: string;
    col_b: string;
    r: number;
    strength: string;
    direction: string;
  }[];
  dataset_overview: string;
  row_meaning: string;
  column_meanings: Record<string, string>;
  analytical_opportunities: string[];
  suggested_questions: string[];
  limitations: string[];
  semantic_source: 'deterministic_template' | 'llm_enriched';
}

export interface ChartContext {
  chart_type: ChartType;
  x_column: string;
  y_column?: string | null;
  aggregation?: string | null;
  title?: string | null;
  filter_column?: string | null;
  filter_value?: string | null;
  data: { x: string | number; y: number }[];
}

export interface PinnedItem {
  pin_id: string;
  dataset_id: string;
  title: string;
  item_type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface CleaningSummary {
  original_rows: number;
  cleaned_rows: number;
  original_missing: number;
  cleaned_missing: number;
  original_duplicates: number;
  cleaned_duplicates: number;
  actions_applied: string[];
}

export type ForecastMethod = 'moving_average' | 'linear_regression' | 'exponential_smoothing';
export type ForecastGranularity = 'daily' | 'weekly' | 'monthly';

export interface ForecastResponse {
  dataset_id: string;
  date_column: string;
  target_column: string;
  filter_column?: string | null;
  filter_value?: string | null;
  granularity: ForecastGranularity;
  horizon: number;
  method: ForecastMethod;
  periods_used: number;
  train_periods: number;
  test_periods: number;
  historical: { period: string; actual: number }[];
  forecast: { period: string; predicted: number; lower_bound: number; upper_bound: number }[];
  historical_growth_pct: number | null;
  predicted_growth_pct: number | null;
  metrics: {
    mae: number;
    rmse: number;
    baseline_mae: number;
    baseline_rmse: number;
    beats_naive_baseline: boolean;
  };
  assumptions: string[];
  limitations: string[];
}

export interface WhatIfResponse {
  scenario_type: string;
  target_column: string;
  baseline_revenue: number;
  simulated_revenue: number;
  revenue_diff: number;
  revenue_diff_pct: number | null;
  profit_available: boolean;
  baseline_profit: number | null;
  simulated_profit: number | null;
  profit_diff: number | null;
  profit_diff_pct: number | null;
  profit_note: string;
  assumptions: string[];
}

export interface GrowthOpportunityRow {
  category: string;
  orders_or_rows: number;
  historical_total: number;
  revenue_share_pct: number;
  historical_growth_pct: number | null;
  predicted_growth_pct: number | null;
  margin_pct: number | null;
  variability_cv: number | null;
  opportunity_score: number;
}

export interface GrowthOpportunityResponse {
  category_column: string;
  target_column: string;
  date_column: string | null;
  total_categories: number;
  rankings: GrowthOpportunityRow[];
  chart: ChartResponse;
  selection_criteria: string;
  uncertainty_notes: string[];
}
