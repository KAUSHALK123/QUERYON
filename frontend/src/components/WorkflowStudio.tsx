import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Play,
  Plus,
  SkipForward,
  Trash2,
  Workflow,
  XCircle,
} from 'lucide-react';
import {
  createCustomWorkflow,
  deleteCustomWorkflow,
  downloadPdfReport,
  listWorkflowRuns,
  listWorkflows,
  runWorkflow,
} from '../services/api';
import type { DatasetProfile, WorkflowDef, WorkflowRunResult, WorkflowStepDef } from '../types/api';

interface WorkflowStudioProps {
  activeDataset: DatasetProfile | null;
  datasets: DatasetProfile[];
  canWrite: boolean;
  onRunInChat?: (result: WorkflowRunResult) => void;
}

export function WorkflowStudio({ activeDataset, datasets, canWrite, onRunInChat }: WorkflowStudioProps) {
  const [prebuilt, setPrebuilt] = useState<WorkflowDef[]>([]);
  const [custom, setCustom] = useState<WorkflowDef[]>([]);
  const [allowedSteps, setAllowedSteps] = useState<string[]>([]);
  const [runs, setRuns] = useState<WorkflowRunResult[]>([]);
  const [latestRun, setLatestRun] = useState<WorkflowRunResult | null>(null);

  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(activeDataset?.dataset_id || '');
  const [secondaryDatasetId, setSecondaryDatasetId] = useState<string>('');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Custom workflow builder state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [wfName, setWfName] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [wfSteps, setWfSteps] = useState<WorkflowStepDef[]>([
    { type: 'profile_dataset', config: {} },
    { type: 'check_quality', config: {} },
  ]);

  useEffect(() => {
    if (activeDataset?.dataset_id) setSelectedDatasetId(activeDataset.dataset_id);
  }, [activeDataset?.dataset_id]);

  const loadAll = async () => {
    try {
      const [wfs, rns] = await Promise.all([listWorkflows(), listWorkflowRuns()]);
      setPrebuilt(wfs.prebuilt);
      setCustom(wfs.custom);
      setAllowedSteps(wfs.allowed_step_types);
      setRuns(rns.runs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workflows.');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleRun = async (workflowId: string) => {
    if (!selectedDatasetId) {
      setError('Select a dataset before running a workflow.');
      return;
    }
    setRunningId(workflowId);
    setError(null);
    try {
      const res = await runWorkflow(workflowId, {
        dataset_id: selectedDatasetId,
        secondary_dataset_id: workflowId === 'wf_comparison' ? secondaryDatasetId || null : null,
      });
      setLatestRun(res);
      await loadAll();
      if (onRunInChat) onRunInChat(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow execution failed.');
    } finally {
      setRunningId(null);
    }
  };

  const handleSaveCustom = async () => {
    if (!wfName.trim() || wfSteps.length === 0) return;
    setError(null);
    try {
      await createCustomWorkflow({
        name: wfName.trim(),
        description: wfDesc.trim() || 'Custom ordered analytical workflow',
        steps: wfSteps,
      });
      setWfName('');
      setWfDesc('');
      setBuilderOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save custom workflow.');
    }
  };

  const handleDuplicate = async (wf: WorkflowDef) => {
    await createCustomWorkflow({
      name: `${wf.name} (Copy)`,
      description: wf.description,
      steps: wf.steps,
    });
    await loadAll();
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const next = [...wfSteps];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setWfSteps(next);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold flex items-center gap-2">
            <Workflow className="w-5 h-5 text-[#258B87]" />
            Workflow Studio
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Run prebuilt or custom sequential analytical workflows with real execution traces.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedDatasetId}
            onChange={(e) => setSelectedDatasetId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2 text-xs font-semibold"
          >
            <option value="">Select target dataset...</option>
            {datasets.map((d) => (
              <option key={d.dataset_id} value={d.dataset_id}>
                {d.filename} ({d.row_count.toLocaleString()} rows)
              </option>
            ))}
          </select>

          {datasets.length >= 2 && (
            <select
              value={secondaryDatasetId}
              onChange={(e) => setSecondaryDatasetId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2 text-xs font-semibold"
            >
              <option value="">2nd dataset (for Comparison)...</option>
              {datasets
                .filter((d) => d.dataset_id !== selectedDatasetId)
                .map((d) => (
                  <option key={d.dataset_id} value={d.dataset_id}>
                    {d.filename}
                  </option>
                ))}
            </select>
          )}

          {canWrite && (
            <button
              type="button"
              onClick={() => setBuilderOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C]"
            >
              <Plus className="w-3.5 h-3.5" />
              New Custom Workflow
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-3.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Custom Workflow Builder */}
      {builderOpen && canWrite && (
        <div className="rounded-[22px] bg-[var(--card-bg)] border border-[var(--border-strong)] p-5 space-y-4">
          <div className="font-bold text-sm">Custom Reusable Workflow Builder</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              placeholder="Workflow name (e.g. Monthly Business Review)"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={wfDesc}
              onChange={(e) => setWfDesc(e.target.value)}
              placeholder="Short description"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              Ordered Steps ({wfSteps.length}/10)
            </div>
            {wfSteps.map((s, idx) => (
              <div key={idx} className="flex items-center gap-2 rounded-xl bg-[var(--card-subtle)] px-3 py-2 text-xs">
                <span className="font-bold text-[var(--text-muted)] w-5">0{idx + 1}</span>
                <select
                  value={s.type}
                  onChange={(e) => {
                    const next = [...wfSteps];
                    next[idx] = { type: e.target.value, config: {} };
                    setWfSteps(next);
                  }}
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)] px-2.5 py-1 text-xs font-semibold"
                >
                  {allowedSteps.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => moveStep(idx, -1)} className="p-1 hover:bg-black/5 rounded">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => moveStep(idx, 1)} className="p-1 hover:bg-black/5 rounded">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setWfSteps(wfSteps.filter((_, i) => i !== idx))}
                  className="p-1 text-red-500 hover:bg-black/5 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setWfSteps([...wfSteps, { type: allowedSteps[0] || 'profile_dataset', config: {} }])
              }
              className="text-xs font-semibold text-[#258B87] hover:underline"
            >
              + Add step
            </button>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="px-3.5 py-2 rounded-xl text-xs border border-[var(--border-subtle)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSaveCustom()}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C]"
            >
              Save Workflow
            </button>
          </div>
        </div>
      )}

      {/* Prebuilt Workflows */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-3">
          Prebuilt Analytical Workflows
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {prebuilt.map((wf) => (
            <div
              key={wf.workflow_id}
              className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{wf.name}</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--card-subtle)] text-[var(--text-secondary)]">
                    {wf.steps.length} steps
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                  {wf.description}
                </p>
              </div>
              <button
                type="button"
                disabled={runningId === wf.workflow_id}
                onClick={() => void handleRun(wf.workflow_id)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C] hover:opacity-90 disabled:opacity-50"
              >
                {runningId === wf.workflow_id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                Run workflow
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Saved Custom Workflows */}
      {custom.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-3">
            Your Custom Workflows
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {custom.map((wf) => (
              <div
                key={wf.workflow_id}
                className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold truncate">{wf.name}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--card-subtle)]">
                      {wf.steps.length} steps
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{wf.description}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={runningId === wf.workflow_id}
                    onClick={() => void handleRun(wf.workflow_id)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C]"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run
                  </button>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleDuplicate(wf)}
                        title="Duplicate"
                        className="p-2 rounded-xl border border-[var(--border-subtle)] hover:bg-[var(--card-subtle)]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteCustomWorkflow(wf.workflow_id).then(loadAll)}
                        title="Delete"
                        className="p-2 rounded-xl border border-[var(--border-subtle)] text-red-500 hover:bg-[var(--card-subtle)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Latest Execution Trace */}
      {latestRun && (
        <div className="rounded-[22px] bg-[var(--card-bg)] border border-[var(--border-strong)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-extrabold">{latestRun.workflow_name} — Execution Trace</div>
              <div className="text-xs text-[var(--text-secondary)]">{latestRun.summary}</div>
            </div>
            {latestRun.report_ready && activeDataset && (
              <button
                type="button"
                onClick={() => void downloadPdfReport(activeDataset.dataset_id, activeDataset.filename)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#D2F45C] text-[#202020]"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF Report
              </button>
            )}
          </div>

          <div className="space-y-2">
            {latestRun.trace.map((st) => (
              <div
                key={st.step_number}
                className="flex items-start justify-between gap-3 rounded-xl bg-[var(--card-subtle)] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  {st.status === 'completed' || st.status === 'requires_approval' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : st.status === 'skipped' ? (
                    <SkipForward className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold">
                      {st.step_number}. {st.tool_name}{' '}
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                        {st.status}
                      </span>
                    </div>
                    <div className="text-[var(--text-secondary)] mt-0.5">{st.summary}</div>
                  </div>
                </div>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                  {st.engine} · {st.duration_ms} ms
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Runs History */}
      {runs.length > 0 && (
        <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-5">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-3">
            Recent Workflow Executions
          </div>
          <div className="space-y-1.5 text-xs">
            {runs.slice(0, 6).map((r) => (
              <div
                key={r.run_id}
                onClick={() => setLatestRun(r)}
                className="flex items-center justify-between rounded-xl px-3 py-2 bg-[var(--card-subtle)] cursor-pointer hover:border hover:border-[#258B87]"
              >
                <span className="font-semibold">
                  {r.workflow_name} <span className="text-[var(--text-muted)]">on {r.dataset_filename}</span>
                </span>
                <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  {r.status} · {r.duration_ms} ms
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
