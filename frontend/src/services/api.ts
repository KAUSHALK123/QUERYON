import type {
  AnomalyResponse,
  ChartRequest,
  ChartResponse,
  DashboardResponse,
  DataQualityResponse,
  DatasetProfile,
  LLMUsageSummary,
  PreviewResponse,
  QueryResponse,
  SampleDatasetInfo,
  UploadResponse,
} from '../types/api';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
const SESSION_KEY = 'queryon_session_id';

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

export async function getDatasetSuggestions(datasetId: string): Promise<string[]> {
  return apiFetch<string[]>(`/api/datasets/${encodeURIComponent(datasetId)}/suggestions`);
}

export async function queryDataset(
  datasetId: string,
  question: string
): Promise<QueryResponse> {
  return apiFetch<QueryResponse>(`/api/datasets/${encodeURIComponent(datasetId)}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });
}

export async function getNlpUsage(): Promise<LLMUsageSummary> {
  return apiFetch<LLMUsageSummary>('/api/datasets/nlp/usage');
}
