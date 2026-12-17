import { useEffect, useState } from 'react';
import { AnalyticsOverview } from './components/AnalyticsOverview';
import { ChartStudio } from './components/ChartStudio';
import { DataExplorer } from './components/DataExplorer';
import { DataQualityView } from './components/DataQualityView';
import { FloatingAssistant } from './components/FloatingAssistant';
import { FloatingNavigation, type WorkspaceTab } from './components/FloatingNavigation';
import { EmptyState, ErrorState, LoadingState } from './components/StateViews';
import { UploadWorkspace } from './components/UploadWorkspace';
import { WorkspaceSidebarRail } from './components/WorkspaceSidebarRail';
import {
  deleteDataset,
  deletePin,
  downloadHtmlReport,
  getAnomalies,
  getCorrelation,
  getDashboard,
  getDataQuality,
  getDatasetIntelligence,
  getInsights,
  getNlpUsage,
  listDatasets,
  listPins,
} from './services/api';
import type {
  AnomalyResponse,
  ChartContext,
  CorrelationResponse,
  DashboardResponse,
  DataQualityResponse,
  DatasetIntelligenceProfile,
  DatasetProfile,
  InsightsResponse,
  LLMUsageSummary,
  PinnedItem,
} from './types/api';

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('upload');

  const [datasets, setDatasets] = useState<DatasetProfile[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [quality, setQuality] = useState<DataQualityResponse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyResponse | null>(null);
  const [insights, setInsights] = useState<InsightsResponse | null>(null);
  const [intelligence, setIntelligence] = useState<DatasetIntelligenceProfile | null>(null);
  const [correlation, setCorrelation] = useState<CorrelationResponse | null>(null);
  const [usage, setUsage] = useState<LLMUsageSummary | null>(null);
  const [pins, setPins] = useState<PinnedItem[]>([]);

  const [sharedFilter, setSharedFilter] = useState<{ column: string; value: string } | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<number[]>([]);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [chartContext, setChartContext] = useState<ChartContext | null>(null);

  const [assistantOpen, setAssistantOpen] = useState(false);
  const [queuedQuestion, setQueuedQuestion] = useState<string | null>(null);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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
          setActiveTab('charts');
        }
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to connect to backend.');
      })
      .finally(() => setLoadingInitial(false));
  }, []);

  // Fetch dashboard, intelligence, quality, anomalies, insights, correlation, pins, and usage
  useEffect(() => {
    if (!activeDatasetId) {
      setDashboard(null);
      setQuality(null);
      setAnomalies(null);
      setInsights(null);
      setIntelligence(null);
      setCorrelation(null);
      return;
    }

    let active = true;
    setLoadingAnalytics(true);
    setErrorMsg(null);
    setSharedFilter(null);
    setSelectedRowIds([]);
    setSelectedColumns([]);
    setChartContext(null);

    Promise.all([
      getDashboard(activeDatasetId),
      getDataQuality(activeDatasetId),
      getAnomalies(activeDatasetId),
      getInsights(activeDatasetId),
      getDatasetIntelligence(activeDatasetId),
      getCorrelation(activeDatasetId),
      getNlpUsage(),
      listPins(),
    ])
      .then(([dashRes, qualRes, anomRes, insRes, intelRes, corrRes, usageRes, pinsRes]) => {
        if (!active) return;
        setDashboard(dashRes);
        setQuality(qualRes);
        setAnomalies(anomRes);
        setInsights(insRes);
        setIntelligence(intelRes);
        setCorrelation(corrRes);
        setUsage(usageRes);
        setPins(pinsRes);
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
      return [...prev, ...added.filter((a) => !existingIds.has(a.dataset_id))];
    });
    const newest = added[added.length - 1];
    if (newest) {
      setActiveDatasetId(newest.dataset_id);
      setActiveTab('charts');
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

  function refreshPinsAndUsage(msg?: string) {
    listPins().then(setPins).catch(() => {});
    getNlpUsage().then(setUsage).catch(() => {});
    if (msg) setToast(msg);
  }

  async function handleDeletePin(pinId: string) {
    await deletePin(pinId);
    setPins((prev) => prev.filter((p) => p.pin_id !== pinId));
    setToast('Pinned item removed.');
  }

  return (
    <div className="queryon-canvas p-3 md:p-5">
      <div className="mx-auto max-w-[1560px] glass-shell rounded-3xl overflow-hidden">
        <FloatingNavigation
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          datasets={datasets}
          activeDatasetId={activeDatasetId}
          onSelectDataset={setActiveDatasetId}
          onDeleteDataset={(id) => void handleDeleteDataset(id)}
          onExportReport={() => {
            if (activeProfile) {
              void downloadHtmlReport(activeProfile.dataset_id, activeProfile.filename);
            }
          }}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        />

        <div className="p-3 md:p-4 flex flex-col lg:flex-row items-stretch gap-3.5">
          {/* Left Slim Workspace Icon Rail (Julius-inspired) */}
          <WorkspaceSidebarRail
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            hasDataset={Boolean(activeProfile)}
          />

          {/* Center Spacious Main Canvas ("White Space" hosting Chart Studio & active views) */}
          <main className="flex-1 min-w-0 canvas-workspace rounded-2xl p-4 md:p-5">
            {loadingInitial ? (
              <LoadingState message="Connecting to QUERYON workspace..." />
            ) : activeTab === 'upload' ? (
              <UploadWorkspace
                onDatasetsAdded={handleDatasetsAdded}
                existingCount={datasets.length}
                datasets={datasets}
              />
            ) : !activeProfile ? (
              <EmptyState
                title="No dataset selected"
                description="Upload a CSV file or load a bundled sample dataset to inspect Chart Studio, insights, and data quality."
                actionLabel="Go to Upload"
                onAction={() => setActiveTab('upload')}
              />
            ) : errorMsg ? (
              <ErrorState
                message={errorMsg}
                onRetry={() => setActiveDatasetId((id) => (id ? `${id}` : null))}
              />
            ) : activeTab === 'explorer' ? (
              <DataExplorer
                profile={activeProfile}
                onAnalyzeSelectedRows={(rowIds, cols) => {
                  setSelectedRowIds(rowIds);
                  setSelectedColumns(cols);
                  setAssistantOpen(true);
                }}
                onVisualizeSelected={(cols) => {
                  setSelectedColumns(cols);
                  setActiveTab('charts');
                }}
              />
            ) : activeTab === 'charts' ? (
              <ChartStudio
                profile={activeProfile}
                sharedFilter={sharedFilter}
                onApplySharedFilter={(flt) => {
                  setSharedFilter(flt);
                  if (flt) setToast(`Cross-filter: ${flt.column} = ${flt.value}`);
                }}
                onChartContextChange={setChartContext}
                onAskAboutChart={() => {
                  setQueuedQuestion('Explain the current chart.');
                  setAssistantOpen(true);
                }}
                onPinned={(msg) => refreshPinsAndUsage(msg)}
              />
            ) : loadingAnalytics || !dashboard || !quality || !anomalies ? (
              <LoadingState message={`Profiling ${activeProfile.filename}...`} />
            ) : activeTab === 'overview' ? (
              <AnalyticsOverview
                profile={activeProfile}
                dashboard={dashboard}
                anomalies={anomalies}
                insights={insights}
                intelligence={intelligence}
                correlation={correlation}
                usage={usage}
                pins={pins}
                onDeletePin={(pinId) => void handleDeletePin(pinId)}
                sharedFilter={sharedFilter}
                onApplySharedFilter={setSharedFilter}
                onAskQuestion={(q) => {
                  setQueuedQuestion(q);
                  setAssistantOpen(true);
                }}
                onNavigateTab={setActiveTab}
              />
            ) : (
              <DataQualityView
                quality={quality}
                anomalies={anomalies}
                onCleanedDatasetCreated={(cleanedProfile) => handleDatasetsAdded([cleanedProfile])}
              />
            )}
          </main>

          {/* Dedicated Right AI Rail / Adjacent AI Sidebar (Non-sticky, scrolls normally) */}
          <FloatingAssistant
            profile={activeProfile}
            open={assistantOpen}
            onToggleOpen={() => setAssistantOpen((o) => !o)}
            onClose={() => setAssistantOpen(false)}
            selectedRowIds={selectedRowIds}
            selectedColumns={selectedColumns}
            onClearSelection={() => {
              setSelectedRowIds([]);
              setSelectedColumns([]);
            }}
            chartContext={chartContext}
            onPinned={(msg) => refreshPinsAndUsage(msg)}
            queuedQuestion={queuedQuestion}
            onConsumeQueuedQuestion={() => setQueuedQuestion(null)}
          />
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 right-6 z-50 rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-4 py-2.5 text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
