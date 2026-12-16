import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderOpen,
  UploadCloud,
} from 'lucide-react';
import {
  listSampleDatasets,
  loadSampleDataset,
  uploadCsvFiles,
} from '../services/api';
import type { DatasetProfile, SampleDatasetInfo } from '../types/api';
import { GlassPanel } from './GlassPanel';

interface UploadWorkspaceProps {
  onDatasetsAdded: (profiles: DatasetProfile[]) => void;
  existingCount: number;
}

export function UploadWorkspace({
  onDatasetsAdded,
  existingCount,
}: UploadWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<{ filename: string; error: string }[]>([]);
  const [samples, setSamples] = useState<SampleDatasetInfo[]>([]);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  useEffect(() => {
    listSampleDatasets()
      .then(setSamples)
      .catch(() => setSamples([]));
  }, []);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setErrorMsg(null);
    setPartialErrors([]);
    setUploading(true);
    setProgress(10);

    try {
      const res = await uploadCsvFiles(files, (pct) => setProgress(pct));
      if (res.errors.length > 0) {
        setPartialErrors(res.errors);
      }
      if (res.uploaded.length > 0) {
        onDatasetsAdded(res.uploaded);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload CSV file(s).');
    } finally {
      setUploading(false);
      setProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleLoadSample(filename: string) {
    setErrorMsg(null);
    setPartialErrors([]);
    setLoadingSample(filename);
    try {
      const profile = await loadSampleDataset(filename);
      onDatasetsAdded([profile]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to load ${filename}.`);
    } finally {
      setLoadingSample(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Intro + Dropzone Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <GlassPanel variant="hero" className="lg:col-span-5 p-6 flex flex-col justify-between gap-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-wide uppercase text-white/80">
              <Database className="w-3 h-3 text-[var(--sage)]" />
              QUERYON · Phase 1 Analytics
            </span>
            <h1 className="mt-4 text-2xl md:text-3xl font-extrabold tracking-tight leading-tight">
              Upload CSV data. Explore real numbers.
            </h1>
            <p className="mt-2.5 text-sm text-white/75 leading-relaxed">
              Inspect schemas, profile numerical & categorical columns, build interactive charts,
              and flag statistical IQR anomalies — computed deterministically with Pandas and DuckDB.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="hero-subcard rounded-xl p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider opacity-70">
                Max File
              </div>
              <div className="mt-1 text-base font-bold tabular-nums">10 MB</div>
            </div>
            <div className="hero-subcard rounded-xl p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider opacity-70">
                Max Rows
              </div>
              <div className="mt-1 text-base font-bold tabular-nums">100,000</div>
            </div>
            <div className="hero-subcard rounded-xl p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider opacity-70">
                Session
              </div>
              <div className="mt-1 text-base font-bold tabular-nums">{existingCount} / 5</div>
            </div>
          </div>
        </GlassPanel>

        <GlassPanel
          variant="glass"
          className={`lg:col-span-7 p-6 flex flex-col justify-center border-2 border-dashed transition-colors ${
            dragging
              ? 'border-[var(--teal)] bg-[var(--teal)]/8'
              : 'border-[var(--text-primary)]/18'
          }`}
        >
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className="flex flex-col items-center justify-center text-center py-8 px-4"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--charcoal)] text-[var(--ivory)] mb-4">
              <UploadCloud className="w-6 h-6" strokeWidth={1.8} />
            </div>

            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Drag & drop one or more CSV files here
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-md">
              Supports UTF-8 and Latin-1 encoded <code className="font-mono">.csv</code> files with
              unique, non-empty column headers. Original values are preserved.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              multiple
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--charcoal)] text-[var(--ivory)] px-5 py-2.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" strokeWidth={1.8} />
              {uploading ? 'Uploading & Profiling...' : 'Browse CSV Files'}
            </button>

            {uploading && (
              <div className="w-full max-w-xs mt-5">
                <div className="flex justify-between text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  <span>Processing CSV...</span>
                  <span className="tabular-nums">{progress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--text-primary)]/10 overflow-hidden">
                  <div
                    className="h-full bg-[var(--teal)] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </GlassPanel>
      </div>

      {/* Validation Errors */}
      {errorMsg && (
        <GlassPanel variant="solid" className="p-4 border border-[var(--coral)]/45">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[var(--coral)] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-[var(--text-primary)]">Upload rejected</div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">{errorMsg}</p>
            </div>
          </div>
        </GlassPanel>
      )}

      {partialErrors.length > 0 && (
        <GlassPanel variant="solid" className="p-4 border border-[var(--amber)]/45">
          <div className="text-xs font-bold text-[var(--text-primary)] mb-1">
            Some files were skipped
          </div>
          <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
            {partialErrors.map((e) => (
              <li key={e.filename}>
                <span className="font-semibold text-[var(--text-primary)]">{e.filename}:</span>{' '}
                {e.error}
              </li>
            ))}
          </ul>
        </GlassPanel>
      )}

      {/* Bundled Sample Datasets */}
      {samples.length > 0 && (
        <GlassPanel variant="glass" className="p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Bundled Sample Datasets
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Load a verified sample CSV directly from the backend to test adaptive profiling.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {samples.map((sample) => {
              const isLoading = loadingSample === sample.filename;
              return (
                <button
                  key={sample.filename}
                  type="button"
                  disabled={loadingSample !== null}
                  onClick={() => void handleLoadSample(sample.filename)}
                  className="text-left rounded-xl p-3.5 border border-[var(--glass-border-subtle)] bg-[var(--text-primary)]/[0.02] hover:bg-[var(--teal)]/8 hover:border-[var(--teal)]/35 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                      <FileSpreadsheet className="w-4 h-4 text-[var(--teal)]" />
                      {sample.filename}
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--teal)]">
                      {isLoading ? 'Loading...' : 'Load'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {sample.description}
                  </p>
                </button>
              );
            })}
          </div>
        </GlassPanel>
      )}

      {existingCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] px-1">
          <CheckCircle2 className="w-4 h-4 text-[var(--teal)]" />
          <span>
            {existingCount} dataset{existingCount > 1 ? 's' : ''} loaded in this session. Select any
            dataset from the sidebar to explore.
          </span>
        </div>
      )}
    </div>
  );
}
