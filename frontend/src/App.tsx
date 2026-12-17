import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { AnalyticsOverview } from './components/AnalyticsOverview';
import { AssistantPanel } from './components/AssistantPanel';
import { ChartStudio } from './components/ChartStudio';
import { DataExplorer } from './components/DataExplorer';
import { DataQualityView } from './components/DataQualityView';
import { DatasetSidebar } from './components/DatasetSidebar';
import { FloatingNavigation, type WorkspaceTab } from './components/FloatingNavigation';
import { EmptyState, ErrorState, LoadingState } from './components/StateViews';
import { UploadWorkspace } from './components/UploadWorkspace';
import {
  deleteDataset,
  getAnomalies,
  getDashboard,
  getDataQuality,
  getInsights,
  listDatasets,
} from './services/api';
import type {
  AnomalyResponse,
  DashboardResponse,
  DataQualityResponse,
  DatasetProfile,
  InsightsResponse,
} from './types/api';

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('upload');

  const [datasets, setDatasets] = useState<DatasetProfile[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [quality, setQuality] = useState<DataQualityResponse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyResponse | null>(null);
  const [insights, setInsights] = useState<InsightsResponse | null>(null);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dockInput, setDockInput] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Load any existing datasets for this browser session
  useEffect(() => {
    listDatasets()
      .then((list) => {
        setDatasets(list);
        if (list.length > 0) {
          setActiveDatasetId(list[0].dataset_id);
          setActiveTab('overview');
        }
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to connect to backend.');
      })
      .finally(() => setLoadingInitial(false));
  }, []);

  // Fetch dashboard, quality, and anomalies whenever active dataset changes
  useEffect(() => {
    if (!activeDatasetId) {
      setDashboard(null);
      setQuality(null);
      setAnomalies(null);
      return;
    }

    let active = true;
    setLoadingAnalytics(true);
    setErrorMsg(null);

    Promise.all([
      getDashboard(activeDatasetId),
      getDataQuality(activeDatasetId),
      getAnomalies(activeDatasetId),
      getInsights(activeDatasetId),
    ])
      .then(([dashRes, qualRes, anomRes, insRes]) => {
        if (!active) return;
        setDashboard(dashRes);
        setQuality(qualRes);
        setAnomalies(anomRes);
        setInsights(insRes);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load dataset analytics.');
      })
      .finally(() => {
        if (active) setLoadingAnalytics(false);
      });

    return () => {
      active = false;
    };
  }, [activeDatasetId]);

  const activeProfile = datasets.find((d) => d.dataset_id === activeDatasetId) ?? null;

  function handleDatasetsAdded(added: DatasetProfile[]) {
    setDatasets((prev) => {
      const existingIds = new Set(prev.map((p) => p.dataset_id));
      const merged = [...prev, ...added.filter((a) => !existingIds.has(a.dataset_id))];
      return merged;
    });
    const newest = added[added.length - 1];
    if (newest) {
      setActiveDatasetId(newest.dataset_id);
      setActiveTab('overview');
      setToast(`Loaded ${newest.filename} (${newest.row_count.toLocaleString()} rows)`);
    }
  }

  async function handleDeleteDataset(datasetId: string) {
    try {
      await deleteDataset(datasetId);
      setDatasets((prev) => {
        const remaining = prev.filter((d) => d.dataset_id !== datasetId);
        if (activeDatasetId === datasetId) {
          const next = remaining[0]?.dataset_id ?? null;
          setActiveDatasetId(next);
          if (!next) setActiveTab('upload');
        }
        return remaining;
      });
      setToast('Dataset removed from session.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove dataset.');
    }
  }

  return (
    <div className="queryon-canvas p-3 md:p-6">
      <div className="mx-auto max-w-[1440px] glass-shell rounded-3xl overflow-hidden">
        <FloatingNavigation
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          activeDatasetName={activeProfile?.filename}
          hasDataset={Boolean(activeProfile)}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        />

        <div className="p-4 md:p-6 flex flex-col lg:flex-row gap-5 items-start">
          <DatasetSidebar
            datasets={datasets}
            activeDatasetId={activeDatasetId}
            onSelectDataset={(id) => {
              setActiveDatasetId(id);
              if (activeTab === 'upload') setActiveTab('overview');
            }}
            onDeleteDataset={(id) => void handleDeleteDataset(id)}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          />

          <main className="flex-1 min-w-0 w-full">
            {loadingInitial ? (
              <LoadingState message="Connecting to QUERYON workspace..." />
            ) : activeTab === 'upload' ? (
              <UploadWorkspace
                onDatasetsAdded={handleDatasetsAdded}
                existingCount={datasets.length}
              />
            ) : !activeProfile ? (
              <EmptyState
                title="No dataset selected"
                description="Upload a CSV file or load a bundled sample dataset to inspect statistics, charts, and data quality."
                actionLabel="Go to Upload"
                onAction={() => setActiveTab('upload')}
              />
            ) : errorMsg ? (
              <ErrorState
                message={errorMsg}
                onRetry={() => setActiveDatasetId((id) => (id ? `${id}` : null))}
              />
            ) : activeTab === 'assistant' ? (
              <AssistantPanel
                profile={activeProfile}
                datasets={datasets}
                onSelectDataset={setActiveDatasetId}
                initialQuestion={pendingQuestion}
                onConsumeInitialQuestion={() => setPendingQuestion(null)}
              />
            ) : activeTab === 'explorer' ? (
              <DataExplorer profile={activeProfile} />
            ) : activeTab === 'charts' ? (
              <ChartStudio profile={activeProfile} />
            ) : loadingAnalytics || !dashboard || !quality || !anomalies ? (
              <LoadingState message={`Profiling ${activeProfile.filename}...`} />
            ) : activeTab === 'overview' ? (
              <AnalyticsOverview
                profile={activeProfile}
                dashboard={dashboard}
                anomalies={anomalies}
                insights={insights}
                onNavigateTab={setActiveTab}
              />
            ) : (
              <DataQualityView quality={quality} anomalies={anomalies} />
            )}
          </main>
        </div>

        {/* Compact Floating Liquid Glass Question Dock */}
        {activeProfile && activeTab !== 'assistant' && activeTab !== 'upload' && (
          <div className="px-4 pb-4 md:px-6 md:pb-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!dockInput.trim()) return;
                setPendingQuestion(dockInput.trim());
                setDockInput('');
                setActiveTab('assistant');
              }}
              className="glass-panel rounded-2xl px-3.5 py-2 flex items-center gap-2.5"
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ocean-blue)] shrink-0">
                Ask
              </span>
              <input
                type="text"
                value={dockInput}
                onChange={(e) => setDockInput(e.target.value)}
                placeholder={`Ask a question about ${activeProfile.filename} (e.g. "Which region has the highest revenue?")...`}
                aria-label="Quick question dock"
                className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!dockInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-3 py-1.5 text-xs font-semibold hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-3 h-3" />
                Ask
              </button>
            </form>
          </div>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-xl bg-[var(--charcoal)] text-[var(--ivory)] px-4 py-2.5 text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
