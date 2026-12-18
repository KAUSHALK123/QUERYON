import type {
  AnalysisMode,
  AnomalyResponse,
  ChartContext,
  ChartRequest,
  ChartResponse,
  ChatWorkspace,
  CleaningSummary,
  CorrelationResponse,
  DashboardResponse,
  DataQualityResponse,
  DatasetIntelligenceProfile,
  DatasetProfile,
  InsightsResponse,
  LLMUsageSummary,
  PinnedItem,
  PreviewResponse,
  QueryResponse,
  SampleDatasetInfo,
  UploadResponse,
} from '../types/api';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
const SESSION_KEY = 'queryon_session_id';

let authTokenProvider: (() => string | null) | null = null;

export function setAuthTokenProvider(provider: (() => string | null) | null): void {
  authTokenProvider = provider;
}

export function getSessionId(): string {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = `sess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Session-ID', getSessionId());
  const token = authTokenProvider ? authTokenProvider() : null;
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error(
      'Unable to reach the QUERYON backend server. Make sure FastAPI is running on port 8000.'
    );
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body && typeof body.detail === 'string') {
        message = body.detail;
      }
    } catch {
      // keep default message
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export async function listDatasets(): Promise<DatasetProfile[]> {
  return apiFetch<DatasetProfile[]>('/api/datasets');
}

export async function listSampleDatasets(): Promise<SampleDatasetInfo[]> {
  return apiFetch<SampleDatasetInfo[]>('/api/datasets/samples');
}

export async function loadSampleDataset(filename: string): Promise<DatasetProfile> {
  return apiFetch<DatasetProfile>(`/api/datasets/samples/${encodeURIComponent(filename)}`, {
    method: 'POST',
  });
}

export async function uploadCsvFiles(
  files: File[],
  onProgress?: (percent: number) => void
): Promise<UploadResponse> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/api/datasets/upload`);
    xhr.setRequestHeader('X-Session-ID', getSessionId());

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as UploadResponse);
        } else {
          reject(new Error(parsed?.detail || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Unable to reach the QUERYON backend server. Make sure FastAPI is running on port 8000.'
        )
      );
    };

    xhr.send(formData);
  });
}

export async function deleteDataset(datasetId: string): Promise<void> {
  await apiFetch<{ status: string }>(`/api/datasets/${encodeURIComponent(datasetId)}`, {
    method: 'DELETE',
  });
}

export async function getDashboard(datasetId: string): Promise<DashboardResponse> {
  return apiFetch<DashboardResponse>(`/api/datasets/${encodeURIComponent(datasetId)}/dashboard`);
}

export async function getDataPreview(
  datasetId: string,
  params: {
    page?: number;
    page_size?: number;
    search?: string;
    sort_by?: string;
    sort_dir?: 'asc' | 'desc';
    filter_col?: string;
    filter_val?: string;
  }
): Promise<PreviewResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));
  if (params.search) qs.set('search', params.search);
  if (params.sort_by) qs.set('sort_by', params.sort_by);
  if (params.sort_dir) qs.set('sort_dir', params.sort_dir);
  if (params.filter_col) qs.set('filter_col', params.filter_col);
  if (params.filter_val) qs.set('filter_val', params.filter_val);
  return apiFetch<PreviewResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/preview?${qs.toString()}`
  );
}

export async function getDataQuality(datasetId: string): Promise<DataQualityResponse> {
  return apiFetch<DataQualityResponse>(`/api/datasets/${encodeURIComponent(datasetId)}/quality`);
}

export async function getAnomalies(datasetId: string): Promise<AnomalyResponse> {
  return apiFetch<AnomalyResponse>(`/api/datasets/${encodeURIComponent(datasetId)}/anomalies`);
}

export async function generateChart(
  datasetId: string,
  payload: ChartRequest
): Promise<ChartResponse> {
  return apiFetch<ChartResponse>(`/api/datasets/${encodeURIComponent(datasetId)}/chart`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function getInsights(datasetId: string): Promise<InsightsResponse> {
  return apiFetch<InsightsResponse>(`/api/datasets/${encodeURIComponent(datasetId)}/insights`);
}

export async function getDatasetIntelligence(
  datasetId: string
): Promise<DatasetIntelligenceProfile> {
  return apiFetch<DatasetIntelligenceProfile>(
    `/api/datasets/${encodeURIComponent(datasetId)}/intelligence`
  );
}

export async function getDatasetConversation(datasetId: string): Promise<ChatWorkspace> {
  return apiFetch<ChatWorkspace>(
    `/api/datasets/${encodeURIComponent(datasetId)}/conversation`
  );
}

export async function clearDatasetConversation(datasetId: string): Promise<ChatWorkspace> {
  return apiFetch<ChatWorkspace>(
    `/api/datasets/${encodeURIComponent(datasetId)}/conversation`,
    { method: 'DELETE' }
  );
}

export async function getDatasetSuggestions(datasetId: string): Promise<string[]> {
  return apiFetch<string[]>(`/api/datasets/${encodeURIComponent(datasetId)}/suggestions`);
}

export async function queryDataset(
  datasetId: string,
  question: string,
  options?: {
    mode?: AnalysisMode;
    chat_id?: string | null;
    scope?: 'entire' | 'filtered' | 'selected';
    selected_row_indices?: number[];
    selected_columns?: string[];
    active_filters?: { column: string; operator: string; value: string }[];
    chart_context?: ChartContext | null;
  }
): Promise<QueryResponse> {
  return apiFetch<QueryResponse>(`/api/datasets/${encodeURIComponent(datasetId)}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      mode: options?.mode ?? 'smart',
      chat_id: options?.chat_id ?? null,
      scope: options?.scope ?? 'entire',
      selected_row_indices: options?.selected_row_indices ?? [],
      selected_columns: options?.selected_columns ?? [],
      active_filters: options?.active_filters ?? [],
      chart_context: options?.chart_context ?? null,
    }),
  });
}

export async function getNlpUsage(): Promise<LLMUsageSummary> {
  return apiFetch<LLMUsageSummary>('/api/datasets/nlp/usage');
}

export async function listChats(): Promise<ChatWorkspace[]> {
  return apiFetch<ChatWorkspace[]>('/api/chats');
}

export async function createChat(payload: {
  dataset_id?: string | null;
  title?: string;
}): Promise<ChatWorkspace> {
  return apiFetch<ChatWorkspace>('/api/chats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function renameChat(chatId: string, title: string): Promise<ChatWorkspace> {
  return apiFetch<ChatWorkspace>(`/api/chats/${encodeURIComponent(chatId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
}

export async function attachDatasetToChat(
  chatId: string,
  datasetId: string
): Promise<ChatWorkspace> {
  return apiFetch<ChatWorkspace>(`/api/chats/${encodeURIComponent(chatId)}/dataset`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataset_id: datasetId }),
  });
}

export async function deleteChat(chatId: string): Promise<void> {
  await apiFetch<{ status: string }>(`/api/chats/${encodeURIComponent(chatId)}`, {
    method: 'DELETE',
  });
}

export async function getCorrelation(datasetId: string): Promise<CorrelationResponse> {
  return apiFetch<CorrelationResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/correlation`
  );
}

export async function downloadHtmlReport(datasetId: string, filename: string): Promise<void> {
  const headers: Record<string, string> = { 'X-Session-ID': getSessionId() };
  const tok = authTokenProvider ? authTokenProvider() : null;
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const res = await fetch(`${API_BASE}/api/datasets/${encodeURIComponent(datasetId)}/report`, {
    headers,
  });
  if (!res.ok) throw new Error('Failed to generate HTML report.');
  const html = await res.text();
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename.replace(/\.csv$/i, '')}_report.html`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadPdfReport(datasetId: string, filename: string): Promise<void> {
  const headers: Record<string, string> = { 'X-Session-ID': getSessionId() };
  const tok = authTokenProvider ? authTokenProvider() : null;
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const res = await fetch(`${API_BASE}/api/datasets/${encodeURIComponent(datasetId)}/report.pdf`, {
    headers,
  });
  if (!res.ok) throw new Error('Failed to generate PDF report.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename.replace(/\.csv$/i, '')}_report.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadCustomPdfReport(
  datasetId: string,
  filename: string,
  payload: {
    title?: string;
    scope?: string;
    include_charts?: boolean;
    include_quality?: boolean;
    include_anomalies?: boolean;
    charts?: ChartResponse[];
    comparison_result?: Record<string, unknown> | null;
    predictive_result?: Record<string, unknown> | null;
  }
): Promise<void> {
  const headers: Record<string, string> = {
    'X-Session-ID': getSessionId(),
    'Content-Type': 'application/json',
  };
  const tok = authTokenProvider ? authTokenProvider() : null;
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const res = await fetch(`${API_BASE}/api/datasets/${encodeURIComponent(datasetId)}/report.pdf`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to generate PDF report.' }));
    throw new Error(typeof err.detail === 'string' ? err.detail : 'Failed to generate PDF report.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename.replace(/\.csv$/i, '')}_report.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function compareCharts(charts: ChartResponse[]): Promise<import('../types/api').ChartComparisonResult> {
  return apiFetch('/api/datasets/compare-charts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ charts }),
  });
}

export async function runForecast(
  datasetId: string,
  payload: {
    date_column: string;
    target_column: string;
    filter_column?: string;
    filter_value?: string;
    granularity: import('../types/api').ForecastGranularity;
    horizon: number;
    method: import('../types/api').ForecastMethod;
  }
): Promise<import('../types/api').ForecastResponse> {
  return apiFetch(`/api/datasets/${encodeURIComponent(datasetId)}/forecast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function runWhatIf(
  datasetId: string,
  payload: {
    target_column?: string;
    volume_change_pct: number;
    price_change_pct: number;
    growth_change_pct: number;
    cost_column?: string;
    cost_change_pct: number;
    explicit_margin_pct?: number | null;
    filter_column?: string;
    filter_value?: string;
  }
): Promise<import('../types/api').WhatIfResponse> {
  return apiFetch(`/api/datasets/${encodeURIComponent(datasetId)}/what-if`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function runGrowthOpportunities(
  datasetId: string,
  payload: {
    category_column: string;
    target_column: string;
    date_column?: string;
    cost_column?: string;
    horizon?: number;
  }
): Promise<import('../types/api').GrowthOpportunityResponse> {
  return apiFetch(`/api/datasets/${encodeURIComponent(datasetId)}/growth-opportunities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function compareDatasets(datasetAId: string, datasetBId: string): Promise<Record<string, unknown>> {
  return apiFetch('/api/datasets/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataset_a_id: datasetAId, dataset_b_id: datasetBId }),
  });
}

export async function joinDatasets(payload: {
  left_dataset_id: string;
  right_dataset_id: string;
  left_column: string;
  right_column: string;
  join_type: 'inner' | 'left';
}): Promise<{ dataset: DatasetProfile; warnings: string[]; stats: Record<string, number> }> {
  return apiFetch('/api/datasets/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function cleanDataset(
  datasetId: string,
  payload: {
    drop_duplicates: boolean;
    trim_whitespace: boolean;
    fillna_numeric: 'mean' | 'median' | null;
    fillna_categorical_value: string | null;
    drop_columns: string[];
    preview_only: boolean;
  }
): Promise<{ preview_only: boolean; summary: CleaningSummary; dataset: DatasetProfile | null }> {
  return apiFetch(`/api/datasets/${encodeURIComponent(datasetId)}/clean`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function listPins(): Promise<PinnedItem[]> {
  return apiFetch<PinnedItem[]>('/api/pins');
}

export async function createPin(payload: {
  dataset_id: string;
  title: string;
  item_type: string;
  payload: Record<string, unknown>;
}): Promise<PinnedItem> {
  return apiFetch<PinnedItem>('/api/pins', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function deletePin(pinId: string): Promise<void> {
  await apiFetch<{ status: string }>(`/api/pins/${encodeURIComponent(pinId)}`, {
    method: 'DELETE',
  });
}

// --- Auth, RBAC Grants & Admin ---

export type UserRole = 'admin' | 'analyst' | 'viewer';

export interface AuthUser {
  user_id: string;
  email: string;
  name: string;
  role: UserRole;
  is_active: boolean;
  auth_mode: 'jwt' | 'legacy_session';
}

export interface AdminUserRecord extends AuthUser {
  created_at: string;
  last_seen_at: string;
}

export interface AuditEventRecord {
  event_id: string;
  actor_user_id: string | null;
  action: string;
  target: string | null;
  detail: string | null;
  created_at: string;
}

export interface AdminOverviewResponse {
  health: string;
  registered_users: number;
  active_users: number;
  active_datasets: number;
  analytical_requests: number;
  llm_requests: number;
  llm_tokens_used: number;
  audit_events: AuditEventRecord[];
}

export async function getAuthMe(): Promise<{ user: AuthUser; supabase_configured: boolean }> {
  return apiFetch('/api/auth/me');
}

export async function claimAnonymousSession(): Promise<{ moved_datasets: number; moved_records: number }> {
  return apiFetch('/api/auth/claim-session', { method: 'POST' });
}

export async function grantDatasetAccess(
  datasetId: string,
  granteeEmail: string
): Promise<{ dataset_id: string; grantee_user_id: string; permission: string }> {
  return apiFetch(`/api/datasets/${encodeURIComponent(datasetId)}/grants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grantee_email: granteeEmail, permission: 'read' }),
  });
}

export async function getAdminOverview(): Promise<AdminOverviewResponse> {
  return apiFetch('/api/admin/overview');
}

export async function listAdminUsers(): Promise<{ users: AdminUserRecord[] }> {
  return apiFetch('/api/admin/users');
}

export async function updateUserRole(userId: string, role: UserRole): Promise<{ user: AdminUserRecord }> {
  return apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
}

export async function updateUserStatus(userId: string, is_active: boolean): Promise<{ user: AdminUserRecord }> {
  return apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_active }),
  });
}

// --- Workflow Studio & Saved Prompts ---

import type {
  SavedPromptRecord,
  WorkflowDef,
  WorkflowRunResult,
  WorkflowStepDef,
} from '../types/api';

export async function listWorkflows(): Promise<{
  prebuilt: WorkflowDef[];
  custom: WorkflowDef[];
  allowed_step_types: string[];
}> {
  return apiFetch('/api/workflows');
}

export async function createCustomWorkflow(payload: {
  name: string;
  description: string;
  steps: WorkflowStepDef[];
}): Promise<WorkflowDef> {
  return apiFetch('/api/workflows', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function updateCustomWorkflow(
  workflowId: string,
  payload: { name: string; description: string; steps: WorkflowStepDef[] }
): Promise<WorkflowDef> {
  return apiFetch(`/api/workflows/${encodeURIComponent(workflowId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function deleteCustomWorkflow(workflowId: string): Promise<void> {
  await apiFetch(`/api/workflows/${encodeURIComponent(workflowId)}`, { method: 'DELETE' });
}

export async function runWorkflow(
  workflowId: string,
  payload: {
    dataset_id: string;
    secondary_dataset_id?: string | null;
    metric_override?: string | null;
    category_override?: string | null;
  }
): Promise<WorkflowRunResult> {
  return apiFetch(`/api/workflows/${encodeURIComponent(workflowId)}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function listWorkflowRuns(): Promise<{ runs: WorkflowRunResult[] }> {
  return apiFetch('/api/workflows/runs');
}

export async function listPrompts(): Promise<{
  templates: SavedPromptRecord[];
  saved: SavedPromptRecord[];
}> {
  return apiFetch('/api/prompts');
}

export async function createPrompt(payload: {
  title: string;
  prompt_text: string;
  category?: string;
}): Promise<SavedPromptRecord> {
  return apiFetch('/api/prompts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function updatePrompt(
  promptId: string,
  payload: { title: string; prompt_text: string; category?: string }
): Promise<SavedPromptRecord> {
  return apiFetch(`/api/prompts/${encodeURIComponent(promptId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function deletePrompt(promptId: string): Promise<void> {
  await apiFetch(`/api/prompts/${encodeURIComponent(promptId)}`, { method: 'DELETE' });
}
