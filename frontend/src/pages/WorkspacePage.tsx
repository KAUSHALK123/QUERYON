import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Edit2,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Pin,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
  Trash2,
  User,
  Workflow,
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
import { WorkflowStudio } from '../components/WorkflowStudio';
import { useAuth } from '../contexts/AuthContext';
import {
  createPin,
  deleteChat,
  deleteDataset,
  deletePin,
  downloadPdfReport,
  getAnomalies,
  getCorrelation,
  getDashboard,
  getDataQuality,
  getDatasetIntelligence,
  getInsights,
  getNlpUsage,
  listChats,
  listDatasets,
  listPins,
  listSampleDatasets,
  loadSampleDataset,
  renameChat,
} from '../services/api';
import type {
  AnomalyResponse,
  ChartContext,
  ChartResponse,
  ChatWorkspace,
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
  WorkflowRunResult,
} from '../types/api';

type CenterView = 'chat' | 'playground' | 'charts' | 'explorer' | 'quality' | 'workflows' | 'upload';

function getDateBucketLabel(iso: string): 'Today' | 'Yesterday' | 'Earlier' {
  const d = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startYesterday = new Date(startToday);
  startYesterday.setDate(startYesterday.getDate() - 1);
  if (d >= startToday) return 'Today';
  if (d >= startYesterday) return 'Yesterday';
  return 'Earlier';
}

export function WorkspacePage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const canWrite = user?.role !== 'viewer';
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [centerView, setCenterView] = useState<CenterView>('chat');
  const [leftOpen, setLeftOpen] = useState(true);
  // Right panel collapsed by default so central conversation is clean & centered
  const [rightOpen, setRightOpen] = useState(false);

  const [datasets, setDatasets] = useState<DatasetProfile[]>([]);
  const [chats, setChats] = useState<ChatWorkspace[]>([]);
  const [expandedChats, setExpandedChats] = useState<Record<string, boolean>>({});
  const [samples, setSamples] = useState<SampleDatasetInfo[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState('');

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
  const [studioChartsQueue, setStudioChartsQueue] = useState<ChartResponse[] | null>(null);
  const [queuedQuestion, setQueuedQuestion] = useState<string | null>(null);
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [externalRightTurn, setExternalRightTurn] = useState<ChatTurn | null>(null);
  const [latestResponse, setLatestResponse] = useState<QueryResponse | null>(null);
  const [, setLatestWorkflowRun] = useState<WorkflowRunResult | null>(null);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    await signOut();
    setDatasets([]);
    setChats([]);
    setPins([]);
    setActiveDatasetId(null);
    setDashboard(null);
    setQuality(null);
    setAnomalies(null);
    setInsights(null);
    setIntelligence(null);
    setCorrelation(null);
    setLatestResponse(null);
    setChatTurns([]);
    navigate('/', { replace: true });
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const activeProfile = datasets.find((d) => d.dataset_id === activeDatasetId) ?? null;

  const refreshChats = async () => {
    try {
      const ch = await listChats();
      setChats(ch);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([listDatasets(), listChats(), listPins(), getNlpUsage(), listSampleDatasets()])
      .then(([ds, ch, pn, us, smp]) => {
        if (!active) return;
        setDatasets(ds);
        setChats(ch);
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
        void refreshChats();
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
    void refreshChats();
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
      await refreshChats();
      setToast('Dataset removed.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to delete dataset.');
    }
  };

  const handleRenameChat = async (chat: ChatWorkspace) => {
    const next = window.prompt('Rename analysis:', chat.title);
    if (!next || !next.trim()) return;
    await renameChat(chat.chat_id, next.trim());
    await refreshChats();
  };

  const handleDeleteChat = async (chatId: string) => {
    await deleteChat(chatId);
    await refreshChats();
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

  const q = sidebarSearch.trim().toLowerCase();
  const filteredChats = chats.filter(
    (c) =>
      c.title.toLowerCase().includes(q) ||
      (c.dataset_filename || '').toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
  );
  const groupedChats: Record<'Today' | 'Yesterday' | 'Earlier', ChatWorkspace[]> = {
    Today: [],
    Yesterday: [],
    Earlier: [],
  };
  for (const c of filteredChats) {
    groupedChats[getDateBucketLabel(c.updated_at)].push(c);
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[var(--sidebar-bg)] flex">
      <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden bg-[var(--sidebar-bg)]">
        {/* LEFT SIDEBAR: Branding, New analysis, Expandable Conversation Tree, Resources & Account */}
        {leftOpen && (
          <aside className="w-[245px] lg:w-[260px] shrink-0 bg-[var(--sidebar-bg)] text-[var(--sidebar-text)] flex flex-col h-full">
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
              <div className="p-3 pb-2">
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

            {/* Search */}
            <div className="px-3 pb-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Search analyses..."
                  className="w-full rounded-lg bg-white/5 border border-white/10 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
                />
              </div>
            </div>

            {/* Independently Scrollable Sidebar Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3 space-y-4 text-xs pb-3">
              {/* MY ANALYSES — Expandable Date-Grouped Conversation Tree */}
              <div>
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-white/45 mb-1.5 flex items-center gap-1.5">
                  <MessageSquare className="w-3 h-3" />
                  My analyses
                </div>

                {filteredChats.length === 0 ? (
                  <p className="px-2 text-[11px] text-white/40">
                    Upload or open a dataset to begin an analysis.
                  </p>
                ) : (
                  (['Today', 'Yesterday', 'Earlier'] as const).map((bucket) => {
                    const list = groupedChats[bucket];
                    if (!list.length) return null;
                    return (
                      <div key={bucket} className="mt-2">
                        <div className="px-2 text-[10px] font-semibold text-white/40 mb-1">
                          {bucket}
                        </div>
                        <div className="space-y-0.5">
                          {list.map((chat) => {
                            const isActive = chat.dataset_id === activeDatasetId;
                            const isExp = expandedChats[chat.chat_id] ?? isActive;
                            const userQuestions = chat.messages
                              .map((m, idx) => ({ m, idx }))
                              .filter(({ m }) => m.role === 'user');

                            return (
                              <div key={chat.chat_id}>
                                <div
                                  className={`group flex items-center justify-between rounded-xl px-2 py-1.5 cursor-pointer transition ${
                                    isActive
                                      ? 'bg-white/12 text-[#D2F45C]'
                                      : 'text-white/75 hover:bg-white/5 hover:text-white'
                                  }`}
                                  onClick={() => {
                                    if (chat.dataset_id) setActiveDatasetId(chat.dataset_id);
                                    setCenterView('chat');
                                  }}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedChats((prev) => ({
                                          ...prev,
                                          [chat.chat_id]: !isExp,
                                        }));
                                      }}
                                      className="p-0.5 text-white/45 hover:text-white"
                                    >
                                      {isExp ? (
                                        <ChevronDown className="w-3 h-3" />
                                      ) : (
                                        <ChevronRight className="w-3 h-3" />
                                      )}
                                    </button>
                                    <span title={chat.title} className="font-semibold truncate">
                                      {chat.title}
                                    </span>
                                  </div>
                                  {canWrite && (
                                    <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        title="Rename"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleRenameChat(chat);
                                        }}
                                        className="p-1 hover:text-white text-white/50"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Delete"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleDeleteChat(chat.chat_id);
                                        }}
                                        className="p-1 hover:text-red-400 text-white/50"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {/* Child questions inside expanded conversation */}
                                {isExp && userQuestions.length > 0 && (
                                  <div className="ml-5 pl-2.5 border-l border-white/10 space-y-0.5 my-1">
                                    {userQuestions.map(({ m, idx }) => (
                                      <button
                                        key={idx}
                                        type="button"
                                        title={m.content}
                                        onClick={() => {
                                          if (chat.dataset_id) setActiveDatasetId(chat.dataset_id);
                                          setCenterView('chat');
                                          setTimeout(() => {
                                            document
                                              .getElementById(`turn_${idx}`)
                                              ?.scrollIntoView({ behavior: 'smooth' });
                                          }, 120);
                                        }}
                                        className="w-full text-left truncate py-1 px-1.5 rounded-lg text-[11px] text-white/55 hover:text-white hover:bg-white/5"
                                      >
                                        {m.content}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* MY DATASETS */}
              <div>
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-white/45 mb-1.5 flex items-center gap-1.5">
                  <FolderOpen className="w-3 h-3" />
                  My datasets ({datasets.length})
                </div>
                <div className="space-y-0.5">
                  {datasets.map((ds) => (
                    <div
                      key={ds.dataset_id}
                      onClick={() => {
                        setActiveDatasetId(ds.dataset_id);
                        if (centerView === 'upload') setCenterView('chat');
                      }}
                      className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 cursor-pointer ${
                        ds.dataset_id === activeDatasetId
                          ? 'bg-white/10 text-white'
                          : 'text-white/65 hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate flex items-center gap-1.5">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#52CBD8] shrink-0" />
                          <span title={ds.filename} className="truncate">
                            {ds.filename}
                          </span>
                        </div>
                      </div>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteDataset(ds.dataset_id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 text-white/45 hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* RESOURCES: Saved charts, Reports, Workflows */}
              <div className="space-y-0.5 pt-1 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setCenterView('playground')}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-white/75 hover:bg-white/5 hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Pin className="w-3.5 h-3.5 text-[#B3A5ED]" />
                    Saved charts
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10">{pins.length}</span>
                </button>
                <button
                  type="button"
                  disabled={!activeProfile}
                  onClick={() =>
                    activeProfile &&
                    void downloadPdfReport(activeProfile.dataset_id, activeProfile.filename)
                  }
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-white/75 hover:bg-white/5 hover:text-white disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5 text-[#52CBD8]" />
                  PDF Reports
                </button>
                <button
                  type="button"
                  onClick={() => setCenterView('workflows')}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl ${
                    centerView === 'workflows'
                      ? 'bg-white/12 text-[#D2F45C] font-bold'
                      : 'text-white/75 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Workflow className="w-3.5 h-3.5 text-[#D2F45C]" />
                  Workflows
                </button>
              </div>
            </div>

            {/* Bottom Account, Settings & Logout */}
            <div className="p-3 border-t border-white/10 space-y-2 text-xs relative">
              {usage && (
                <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/5 text-[11px] text-white/70">
                  <span>LLM-free rate</span>
                  <span className="font-bold text-[#D2F45C] tabular-nums">
                    {usage.llm_free_rate_pct}%
                  </span>
                </div>
              )}

              {accountMenuOpen && (
                <div className="absolute bottom-full left-3 right-3 mb-2 rounded-xl bg-[#272727] border border-white/15 shadow-2xl p-2 space-y-1 z-30">
                  <div className="px-2 py-1.5 border-b border-white/10">
                    <div className="font-bold text-white truncate">{user?.name || 'Analyst'}</div>
                    {user?.email && (
                      <div className="text-[11px] text-white/60 truncate">{user.email}</div>
                    )}
                    <div className="text-[10px] text-[#D2F45C] uppercase tracking-wider mt-0.5">
                      Role: {user?.role || 'analyst'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTheme((t) => (t === 'light' ? 'dark' : 'light'));
                    }}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] text-white/80 hover:bg-white/10 hover:text-white"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Settings className="w-3.5 h-3.5" />
                      Theme ({theme === 'light' ? 'Light' : 'Dark'})
                    </span>
                    {theme === 'light' ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
                  </button>
                  {user?.role === 'admin' && user.auth_mode === 'jwt' && (
                    <Link
                      to="/admin"
                      onClick={() => setAccountMenuOpen(false)}
                      className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-[#D2F45C] hover:bg-white/10"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      Admin Console
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-expanded={accountMenuOpen}
                  aria-label="Account menu"
                  className="flex-1 min-w-0 flex items-center gap-2 text-left rounded-lg px-1.5 py-1 hover:bg-white/10 transition"
                >
                  <div className="w-6 h-6 rounded-full bg-[#D2F45C]/20 text-[#D2F45C] flex items-center justify-center shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-white truncate">{user?.name || 'Analyst'}</div>
                    <div className="text-[10px] text-white/50 uppercase tracking-wider truncate">
                      {user?.role || 'analyst'}
                    </div>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-white/50 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                  title="Settings: Toggle light/dark theme"
                  className="p-1.5 rounded-lg bg-white/5 text-white/75 hover:text-white shrink-0"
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
                  onClick={() => void handleSignOut()}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white/5 py-1.5 text-[11px] font-semibold text-white/75 hover:bg-white/10 hover:text-white"
                >
                  <LogOut className="w-3 h-3" />
                  Sign out
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* CENTRAL WORKSPACE + OPTIONAL RIGHT PANEL INSIDE ROUNDED INNER CONTAINER */}
        <div
          className={`flex-1 min-w-0 flex overflow-hidden bg-[var(--workspace-bg)] rounded-[24px] sm:rounded-[26px] ${
            leftOpen ? 'my-1.5 mr-1.5 sm:my-2 sm:mr-2' : 'm-1.5 sm:m-2'
          }`}
        >
        <div className="flex-1 min-w-0 flex flex-col h-full">
          {/* Compact Top Bar with Primary Analytical Views (No Duplicate Left-Sidebar Tabs) */}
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
              <Database className="w-4 h-4 text-[#258B87] shrink-0" />
              <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                {activeProfile ? activeProfile.filename : 'QUERYON Workspace'}
              </span>
            </div>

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
                  onClick={() => void downloadPdfReport(activeProfile.dataset_id, activeProfile.filename)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border-subtle)] bg-[var(--card-subtle)] hover:border-[var(--border-strong)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PDF Report</span>
                </button>
              )}
              {!rightOpen && (
                <button
                  type="button"
                  onClick={() => setRightOpen(true)}
                  title="Open Files, Evidence & Code panel"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--card-subtle)]"
                >
                  <PanelRightOpen className="w-4 h-4" />
                </button>
              )}
            </div>
          </header>

          {/* Main Central Area */}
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
            ) : centerView === 'workflows' ? (
              <div className="h-full overflow-y-auto p-6">
                <WorkflowStudio
                  activeDataset={activeProfile}
                  datasets={datasets}
                  canWrite={canWrite}
                  onRunInChat={(res) => setLatestWorkflowRun(res)}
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
                onNavigateView={(v) => setCenterView(v)}
                onOpenChartInStudio={(chart) => {
                  setChartContext({
                    chart_type: chart.chart_type,
                    x_column: chart.x_label,
                    y_column: chart.y_label,
                    data: chart.data,
                  });
                  setStudioChartsQueue([chart]);
                  setCenterView('charts');
                }}
                onOpenChartsInStudio={(chartList) => {
                  setStudioChartsQueue(chartList);
                  setCenterView('charts');
                }}
                onPinChart={(title, chart) => void handlePinFromChat(title, chart)}
                onTurnsChange={(t) => {
                  setChatTurns(t);
                  void refreshChats();
                }}
                externalTurn={externalRightTurn}
                onLatestResponse={setLatestResponse}
                onLatestWorkflowRun={setLatestWorkflowRun}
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
                  datasets={datasets}
                  userId={user?.email || user?.name}
                  initialStudioCharts={studioChartsQueue}
                  onConsumeInitialCharts={() => setStudioChartsQueue(null)}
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
                  onAskQuestion={(qText) => {
                    setQueuedQuestion(qText);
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

        {/* OPTIONAL RIGHT PANEL (Collapsed by default; zero space reserved when closed) */}
        {rightOpen && (
          <RightContextPanel
            dataset={activeProfile}
            quality={quality}
            turns={chatTurns}
            latestResponse={latestResponse}
            selectedRowIds={selectedRowIds}
            selectedColumns={selectedColumns}
            chartContext={chartContext}
            canGrantAccess={Boolean(canWrite && user?.auth_mode === 'jwt')}
            onTurnAdded={(turn) => {
              setExternalRightTurn(turn);
              setChatTurns((prev) => [...prev, turn]);
              void refreshChats();
            }}
            onLatestResponse={setLatestResponse}
            onCollapse={() => setRightOpen(false)}
          />
        )}
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#202020] text-[#D2F45C] px-4 py-2 text-xs font-bold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
