import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Database,
  Download,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Table2,
  Trash2,
} from 'lucide-react';
import { AnalyticsOverview } from '../components/AnalyticsOverview';
import { CentralChatWorkspace, type ChatTurn } from '../components/CentralChatWorkspace';
import { ChartStudio } from '../components/ChartStudio';
import { DataExplorer } from '../components/DataExplorer';
import { DataQualityView } from '../components/DataQualityView';
import { QueryonLogo } from '../components/QueryonLogo';
import { RightContextPanel } from '../components/RightContextPanel';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { UploadWorkspace } from '../components/UploadWorkspace';
import { useAuth } from '../contexts/AuthContext';
import {
  createPin,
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
  listSampleDatasets,
  loadSampleDataset,
} from '../services/api';
import type {
  AnomalyResponse,
  ChartContext,
  ChartResponse,
  CorrelationResponse,
  DashboardResponse,
  DataQualityResponse,
  DatasetIntelligenceProfile,
  DatasetProfile,
  InsightsResponse,
  LLMUsageSummary,
  PinnedItem,
  QueryResponse,
  SampleDatasetInfo,
} from '../types/api';

type CenterView = 'chat' | 'playground' | 'charts' | 'explorer' | 'quality' | 'upload';

export function WorkspacePage() {
  const { user, signOut } = useAuth();
  const canWrite = user?.role !== 'viewer';

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [centerView, setCenterView] = useState<CenterView>('chat');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);

  const [datasets, setDatasets] = useState<DatasetProfile[]>([]);
  const [samples, setSamples] = useState<SampleDatasetInfo[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [datasetSearch, setDatasetSearch] = useState('');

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
  const [queuedQuestion, setQueuedQuestion] = useState<string | null>(null);
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [latestResponse, setLatestResponse] = useState<QueryResponse | null>(null);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const activeProfile = datasets.find((d) => d.dataset_id === activeDatasetId) ?? null;

  useEffect(() => {
    let active = true;
    Promise.all([listDatasets(), listPins(), getNlpUsage(), listSampleDatasets()])
      .then(([ds, pn, us, smp]) => {
        if (!active) return;
        setDatasets(ds);
        setPins(pn);
        setUsage(us);
        setSamples(smp);
        if (ds.length > 0) setActiveDatasetId(ds[0].dataset_id);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'Unable to connect to QUERYON API.');
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
    Promise.all([
      getDashboard(activeDatasetId),
      getDataQuality(activeDatasetId),
      getAnomalies(activeDatasetId),
      getInsights(activeDatasetId),
      getDatasetIntelligence(activeDatasetId),
      getCorrelation(activeDatasetId),
      getNlpUsage(),
    ])
      .then(([d, q, a, ins, intel, corr, us]) => {
        if (!active) return;
        setDashboard(d);
        setQuality(q);
        setAnomalies(a);
        setInsights(ins);
        setIntelligence(intel);
        setCorrelation(corr);
        setUsage(us);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'Failed to load analytics.');
      })
      .finally(() => {
        if (active) setLoadingAnalytics(false);
      });
    return () => {
      active = false;
    };
  }, [activeDatasetId]);

  const handleDatasetsAdded = (added: DatasetProfile[]) => {
    if (!added.length) return;
    setDatasets((prev) => {
      const ids = new Set(added.map((a) => a.dataset_id));
      return [...added, ...prev.filter((p) => !ids.has(p.dataset_id))];
    });
    setActiveDatasetId(added[0].dataset_id);
    setSharedFilter(null);
    setSelectedRowIds([]);
    setSelectedColumns([]);
    setCenterView('chat');
    setToast(`Loaded ${added[0].filename}`);
  };

  const handleLoadSample = async (filename: string) => {
    try {
      const prof = await loadSampleDataset(filename);
      handleDatasetsAdded([prof]);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to load sample dataset.');
    }
  };

  const handleDeleteDataset = async (datasetId: string) => {
    if (!canWrite) return;
    try {
      await deleteDataset(datasetId);
      setDatasets((prev) => {
        const next = prev.filter((d) => d.dataset_id !== datasetId);
        if (activeDatasetId === datasetId) {
          setActiveDatasetId(next[0]?.dataset_id ?? null);
        }
        return next;
      });
      setToast('Dataset removed.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to delete dataset.');
    }
  };

  const refreshPinsAndUsage = async (msg?: string) => {
    try {
      const [pn, us] = await Promise.all([listPins(), getNlpUsage()]);
      setPins(pn);
      setUsage(us);
      if (msg) setToast(msg);
    } catch {
      // ignore
    }
  };

  const handleDeletePin = async (pinId: string) => {
    if (!canWrite) return;
    await deletePin(pinId);
    setPins((prev) => prev.filter((p) => p.pin_id !== pinId));
    setToast('Pinned item removed.');
  };

  const handlePinFromChat = async (title: string, chart: ChartResponse) => {
    if (!activeProfile || !canWrite) return;
    await createPin({
      dataset_id: activeProfile.dataset_id,
      title,
      item_type: 'chart',
      payload: chart as unknown as Record<string, unknown>,
    });
    await refreshPinsAndUsage('Pinned chart to Playground');
  };

  const filteredDatasets = datasets.filter((d) =>
    d.filename.toLowerCase().includes(datasetSearch.trim().toLowerCase())
  );

  return (
    <div className="h-screen w-screen overflow-hidden bg-[var(--app-bg)] p-1.5 sm:p-2.5 flex">
      {/* Flux-inspired Rounded Outer Application Frame */}
      <div className="flex-1 flex min-w-0 min-h-0 rounded-[24px] sm:rounded-[28px] overflow-hidden border border-[var(--border-subtle)] bg-[var(--workspace-bg)] shadow-[var(--glass-shadow)]">
        {/* LEFT SIDEBAR (Dark Charcoal #202020, Julius structure) */}
        {leftOpen && (
          <aside className="w-[240px] lg:w-[255px] shrink-0 bg-[var(--sidebar-bg)] text-[var(--sidebar-text)] flex flex-col h-full border-r border-white/10">
            <div className="px-4 py-3.5 flex items-center justify-between border-b border-white/10">
              <Link to="/" className="flex items-center gap-2">
                <QueryonLogo className="w-7 h-7" />
                <span className="font-cursive text-xl font-bold text-white">Queryon</span>
              </Link>
              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                title="Collapse sidebar"
                className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            {canWrite && (
              <div className="p-3">
                <button
                  type="button"
                  onClick={() => setCenterView('upload')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition"
                >
                  <Plus className="w-4 h-4" />
                  New analysis
                </button>
              </div>
            )}

            <div className="px-3 space-y-1 text-xs">
              {[
                { id: 'chat' as CenterView, label: 'My analyses (Chat)', icon: MessageSquare },
                { id: 'playground' as CenterView, label: 'Playground', icon: LayoutDashboard },
                { id: 'charts' as CenterView, label: 'Chart Studio', icon: BarChart3 },
                { id: 'explorer' as CenterView, label: 'Data Explorer', icon: Table2 },
                { id: 'quality' as CenterView, label: 'Data Quality', icon: ShieldCheck },
              ].map((nav) => {
                const Icon = nav.icon;
                const active = centerView === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => setCenterView(nav.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-semibold transition ${
                      active
                        ? 'bg-white/12 text-[#D2F45C]'
                        : 'text-white/70 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{nav.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Dataset / Conversation Switcher */}
            <div className="mt-4 px-3 flex-1 min-h-0 flex flex-col">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/45 px-1 mb-2">
                My Datasets ({datasets.length})
              </div>
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={datasetSearch}
                  onChange={(e) => setDatasetSearch(e.target.value)}
                  placeholder="Search datasets..."
                  className="w-full rounded-lg bg-white/5 border border-white/10 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
                />
              </div>
              <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                {filteredDatasets.map((ds) => {
                  const isSel = ds.dataset_id === activeDatasetId;
                  return (
                    <div
                      key={ds.dataset_id}
                      className={`group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs cursor-pointer transition ${
                        isSel ? 'bg-white/12 text-white' : 'text-white/65 hover:bg-white/5 hover:text-white'
                      }`}
                      onClick={() => {
                        setActiveDatasetId(ds.dataset_id);
                        if (centerView === 'upload') setCenterView('chat');
                      }}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate flex items-center gap-1.5">
                          <Database className="w-3.5 h-3.5 shrink-0 text-[#52CBD8]" />
                          <span className="truncate">{ds.filename}</span>
                        </div>
                        <div className="text-[10px] text-white/45 tabular-nums pl-5">
                          {ds.row_count.toLocaleString()} × {ds.column_count}
                        </div>
                      </div>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteDataset(ds.dataset_id);
                          }}
                          title="Delete dataset"
                          className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/10 text-white/50 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Account & Controls */}
            <div className="p-3 border-t border-white/10 space-y-2 text-xs">
              {usage && (
                <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/5 text-[11px] text-white/70">
                  <span>LLM-free rate</span>
                  <span className="font-bold text-[#D2F45C] tabular-nums">
                    {usage.llm_free_rate_pct}%
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 px-1">
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{user?.name || 'Analyst'}</div>
                  <div className="text-[10px] text-white/50 uppercase tracking-wider">
                    {user?.role || 'analyst'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                  title="Toggle theme"
                  className="p-1.5 rounded-lg bg-white/5 text-white/75 hover:text-white"
                >
                  {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {user?.role === 'admin' && user.auth_mode === 'jwt' && (
                  <Link
                    to="/admin"
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white/10 py-1.5 text-[11px] font-semibold text-[#D2F45C] hover:bg-white/15"
                  >
                    <Shield className="w-3 h-3" />
                    Admin
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white/5 py-1.5 text-[11px] font-semibold text-white/75 hover:bg-white/10 hover:text-white"
                >
                  <LogOut className="w-3 h-3" />
                  Logout
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* CENTRAL WORKSPACE */}
        <div className="flex-1 min-w-0 flex flex-col h-full">
          {/* Compact Top Bar */}
          <header className="h-13 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--card-bg)] px-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {!leftOpen && (
                <button
                  type="button"
                  onClick={() => setLeftOpen(true)}
                  title="Open sidebar"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}
              <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                {activeProfile ? activeProfile.filename : 'QUERYON Workspace'}
              </span>
              {activeProfile && (
                <span className="hidden sm:inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--card-subtle)] text-[var(--text-secondary)] tabular-nums">
                  {activeProfile.row_count.toLocaleString()} rows
                </span>
              )}
            </div>

            {/* Compact View Switcher */}
            <div className="hidden md:flex items-center gap-1 rounded-xl bg-[var(--card-subtle)] p-1 text-xs font-semibold">
              {(
                [
                  { id: 'chat', label: 'Chat' },
                  { id: 'playground', label: 'Playground' },
                  { id: 'charts', label: 'Chart Studio' },
                  { id: 'explorer', label: 'Data Explorer' },
                  { id: 'quality', label: 'Data Quality' },
                ] as { id: CenterView; label: string }[]
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setCenterView(v.id)}
                  className={`px-3 py-1 rounded-lg transition ${
                    centerView === v.id
                      ? 'bg-[#202020] text-[#D2F45C]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {activeProfile && (
                <button
                  type="button"
                  onClick={() => void downloadHtmlReport(activeProfile.dataset_id, activeProfile.filename)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-subtle)] hover:border-[var(--border-strong)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Report</span>
                </button>
              )}
              {!rightOpen && (
                <button
                  type="button"
                  onClick={() => setRightOpen(true)}
                  title="Open context panel"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                >
                  <PanelRightOpen className="w-4 h-4" />
                </button>
              )}
            </div>
          </header>

          {/* Main View Content */}
          <main className="flex-1 min-h-0 overflow-hidden">
            {loadingInitial ? (
              <div className="p-6">
                <LoadingState message="Loading QUERYON workspace..." />
              </div>
            ) : centerView === 'upload' && canWrite ? (
              <div className="h-full overflow-y-auto p-6">
                <UploadWorkspace
                  onDatasetsAdded={handleDatasetsAdded}
                  existingCount={datasets.length}
                  datasets={datasets}
                />
              </div>
            ) : centerView === 'chat' ? (
              <CentralChatWorkspace
                dataset={activeProfile}
                intelligence={intelligence}
                samples={samples}
                canWrite={canWrite}
                selectedRowIds={selectedRowIds}
                selectedColumns={selectedColumns}
                chartContext={chartContext}
                queuedQuestion={queuedQuestion}
                onClearQueuedQuestion={() => setQueuedQuestion(null)}
                onClearSelection={() => {
                  setSelectedRowIds([]);
                  setSelectedColumns([]);
                }}
                onOpenUpload={() => setCenterView('upload')}
                onLoadSample={(fn) => void handleLoadSample(fn)}
                onOpenChartInStudio={(chart) => {
                  setChartContext({
                    chart_type: chart.chart_type,
                    x_column: chart.x_label,
                    y_column: chart.y_label,
                    data: chart.data,
                  });
                  setCenterView('charts');
                }}
                onPinChart={(title, chart) => void handlePinFromChat(title, chart)}
                onTurnsChange={setChatTurns}
                onLatestResponse={setLatestResponse}
              />
            ) : !activeProfile ? (
              <div className="p-6">
                <EmptyState
                  title="No dataset selected"
                  description="Upload a CSV or select a shared dataset to explore."
                  actionLabel={canWrite ? 'Upload CSV' : 'Back to Chat'}
                  onAction={() => setCenterView(canWrite ? 'upload' : 'chat')}
                />
              </div>
            ) : errorMsg ? (
              <div className="p-6">
                <ErrorState message={errorMsg} onRetry={() => setActiveDatasetId((id) => (id ? `${id}` : null))} />
              </div>
            ) : centerView === 'explorer' ? (
              <div className="h-full overflow-y-auto p-6">
                <DataExplorer
                  profile={activeProfile}
                  onAnalyzeSelectedRows={(rowIds, cols) => {
                    setSelectedRowIds(rowIds);
                    setSelectedColumns(cols);
                    setCenterView('chat');
                  }}
                  onVisualizeSelected={(cols) => {
                    setSelectedColumns(cols);
                    setCenterView('charts');
                  }}
                />
              </div>
            ) : centerView === 'charts' ? (
              <div className="h-full overflow-y-auto p-6">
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
                    setCenterView('chat');
                  }}
                  onPinned={(msg) => void refreshPinsAndUsage(msg)}
                />
              </div>
            ) : loadingAnalytics || !dashboard || !quality || !anomalies ? (
              <div className="p-6">
                <LoadingState message={`Profiling ${activeProfile.filename}...`} />
              </div>
            ) : centerView === 'playground' ? (
              <div className="h-full overflow-y-auto p-6">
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
                    setCenterView('chat');
                  }}
                  onNavigateTab={(t) => {
                    if (t === 'charts') setCenterView('charts');
                    else if (t === 'explorer') setCenterView('explorer');
                    else if (t === 'quality') setCenterView('quality');
                  }}
                />
              </div>
            ) : (
              <div className="h-full overflow-y-auto p-6">
                <DataQualityView
                  quality={quality}
                  anomalies={anomalies}
                  onCleanedDatasetCreated={(cleanedProfile) => handleDatasetsAdded([cleanedProfile])}
                />
              </div>
            )}
          </main>
        </div>

        {/* RIGHT CONTEXT PANEL (Outline | Files | Evidence) */}
        {rightOpen && (
          <RightContextPanel
            dataset={activeProfile}
            quality={quality}
            turns={chatTurns}
            latestResponse={latestResponse}
            canGrantAccess={Boolean(canWrite && user?.auth_mode === 'jwt')}
            onCollapse={() => setRightOpen(false)}
          />
        )}
      </div>

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#202020] text-[#D2F45C] px-4 py-2 text-xs font-bold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
