import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { cleanDataset } from '../services/api';
import type {
  AnomalyResponse,
  CleaningSummary,
  DataQualityResponse,
  DatasetProfile,
} from '../types/api';
import { GlassPanel } from './GlassPanel';
import { KPICard } from './KPICard';

interface DataQualityViewProps {
  quality: DataQualityResponse;
  anomalies: AnomalyResponse;
  onCleanedDatasetCreated?: (profile: DatasetProfile) => void;
}

const SEVERITY_BADGE: Record<string, string> = {
  high: 'bg-[var(--coral)]/15 text-[var(--coral)]',
  warning: 'bg-[var(--amber)]/15 text-[var(--amber)]',
  info: 'bg-[var(--teal)]/12 text-[var(--teal)]',
};

export function DataQualityView({
  quality,
  anomalies,
  onCleanedDatasetCreated,
}: DataQualityViewProps) {
  const [dropDupes, setDropDupes] = useState(true);
  const [trimWs, setTrimWs] = useState(true);
  const [fillNum, setFillNum] = useState<'none' | 'mean' | 'median'>('none');
  const [cleanPreview, setCleanPreview] = useState<CleaningSummary | null>(null);
  const [cleaningBusy, setCleaningBusy] = useState(false);

  async function runCleaning(previewOnly: boolean) {
    setCleaningBusy(true);
    try {
      const res = await cleanDataset(quality.dataset_id, {
        drop_duplicates: dropDupes,
        trim_whitespace: trimWs,
        fillna_numeric: fillNum === 'none' ? null : fillNum,
        fillna_categorical_value: null,
        drop_columns: [],
        preview_only: previewOnly,
      });
      setCleanPreview(res.summary);
      if (!previewOnly && res.dataset) {
        onCleanedDatasetCreated?.(res.dataset);
      }
    } finally {
      setCleaningBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      {/* Top Health KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPICard
          label="Cell Completeness"
          value={`${quality.completeness_pct}%`}
          subtitle={`${quality.total_missing_cells} missing cells`}
          icon={CheckCircle2}
          accent="teal"
        />
        <KPICard
          label="Duplicate Rows"
          value={quality.duplicate_rows}
          subtitle="Exact row matches"
          icon={Copy}
          accent={quality.duplicate_rows > 0 ? 'amber' : 'sage'}
        />
        <KPICard
          label="Quality Findings"
          value={quality.issues.length}
          subtitle="Non-destructive checks"
          icon={ShieldAlert}
          accent="neutral"
        />
        <KPICard
          label="IQR Anomalies"
          value={anomalies.total_anomalies}
          subtitle={anomalies.method}
          icon={AlertTriangle}
          accent={anomalies.total_anomalies > 0 ? 'amber' : 'sage'}
        />
      </div>

      {/* Data Quality Issues */}
      <GlassPanel variant="solid" className="p-5">
        <div className="mb-3">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Data Quality Findings
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Original CSV rows are preserved. No missing values or duplicates were automatically removed.
          </p>
        </div>

        {quality.issues.length === 0 ? (
          <div className="rounded-xl bg-[var(--teal)]/8 p-4 text-xs text-[var(--teal)] font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            No missing values, duplicate rows, constant columns, or mixed types detected.
          </div>
        ) : (
          <div className="space-y-2.5">
            {quality.issues.map((issue, idx) => (
              <div
                key={`${issue.issue_type}-${issue.column ?? 'table'}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--glass-border-subtle)] p-3.5"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        SEVERITY_BADGE[issue.severity] || SEVERITY_BADGE.info
                      }`}
                    >
                      {issue.severity}
                    </span>
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      {issue.column ? `Column: ${issue.column}` : 'Dataset-level'}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      ({issue.issue_type.replace(/_/g, ' ')})
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{issue.description}</p>
                </div>

                <div className="text-right tabular-nums shrink-0">
                  <div className="text-sm font-bold text-[var(--text-primary)]">{issue.count}</div>
                  {issue.percentage !== null && (
                    <div className="text-[11px] text-[var(--text-muted)]">{issue.percentage}%</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassPanel>

      {/* IQR Anomaly Detection Table */}
      <GlassPanel variant="solid" className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Statistical Anomaly Detection ({anomalies.method})
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Flags values outside <code className="font-mono">[Q1 − 1.5×IQR, Q3 + 1.5×IQR]</code>.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl bg-[var(--text-primary)]/4 p-3 text-xs text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-[var(--teal)] shrink-0 mt-0.5" />
          <span>{anomalies.note}</span>
        </div>

        {anomalies.anomalies.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--text-muted)]">
            No statistical outliers detected in eligible numeric columns.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--glass-border-subtle)] text-[var(--text-muted)] uppercase tracking-wider text-[11px]">
                  <th className="py-2 pr-3 font-semibold">Column</th>
                  <th className="py-2 px-3 font-semibold text-right">Row #</th>
                  <th className="py-2 px-3 font-semibold text-right">Value</th>
                  <th className="py-2 px-3 font-semibold text-right">Lower Bound</th>
                  <th className="py-2 px-3 font-semibold text-right">Upper Bound</th>
                  <th className="py-2 pl-3 font-semibold">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--glass-border-subtle)] tabular-nums">
                {anomalies.anomalies.map((item, idx) => (
                  <tr key={`${item.column}-${item.row_index}-${idx}`}>
                    <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">
                      {item.column}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--text-secondary)]">
                      {item.row_index}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 font-bold ${
                          item.direction === 'high'
                            ? 'bg-[var(--amber)]/15 text-[var(--amber)]'
                            : 'bg-[var(--coral)]/15 text-[var(--coral)]'
                        }`}
                      >
                        {item.value}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-[var(--text-secondary)]">
                      {item.lower_bound}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[var(--text-secondary)]">
                      {item.upper_bound}
                    </td>
                    <td className="py-2.5 pl-3 text-[var(--text-secondary)] max-w-md space-y-1">
                      <div>{item.reason}</div>
                      {item.implication && (
                        <div className="text-[11px] text-[var(--text-muted)]">{item.implication}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {anomalies.skipped_columns.length > 0 && (
          <div className="pt-3 border-t border-[var(--glass-border-subtle)]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">
              Columns Excluded from IQR Detection
            </div>
            <div className="flex flex-wrap gap-2">
              {anomalies.skipped_columns.map((s) => (
                <span
                  key={s.column}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--text-primary)]/5 px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
                >
                  <strong className="text-[var(--text-primary)]">{s.column}:</strong> {s.reason}
                </span>
              ))}
            </div>
          </div>
        )}
      </GlassPanel>

      {/* Non-Destructive Data Cleaning Workspace */}
      <GlassPanel variant="solid" className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[var(--ocean-blue)]" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Non-Destructive Data Cleaning Workspace
          </h2>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          Preview transformations and save a separate cleaned dataset copy—your original CSV is never modified.
        </p>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-primary)]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={dropDupes}
              onChange={(e) => setDropDupes(e.target.checked)}
            />
            Remove duplicate rows
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={trimWs}
              onChange={(e) => setTrimWs(e.target.checked)}
            />
            Trim text whitespace
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Fill missing numbers:</span>
            <select
              value={fillNum}
              onChange={(e) => setFillNum(e.target.value as 'none' | 'mean' | 'median')}
              className="rounded-lg border border-[var(--glass-border-subtle)] bg-white/70 dark:bg-black/25 px-2 py-1 text-xs"
            >
              <option value="none">Keep missing</option>
              <option value="mean">Column Mean</option>
              <option value="median">Column Median</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={cleaningBusy}
            onClick={() => void runCleaning(true)}
            className="rounded-xl border border-[var(--glass-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--ocean-blue)]/10 cursor-pointer"
          >
            Preview Changes
          </button>
          <button
            type="button"
            disabled={cleaningBusy}
            onClick={() => void runCleaning(false)}
            className="rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            Save Cleaned Copy
          </button>
        </div>

        {cleanPreview && (
          <div className="rounded-xl bg-[var(--text-primary)]/[0.04] p-3 text-xs space-y-1 text-[var(--text-secondary)]">
            <div>
              Rows: <strong>{cleanPreview.original_rows}</strong> →{' '}
              <strong>{cleanPreview.cleaned_rows}</strong> · Missing cells:{' '}
              <strong>{cleanPreview.original_missing}</strong> →{' '}
              <strong>{cleanPreview.cleaned_missing}</strong> · Duplicates:{' '}
              <strong>{cleanPreview.original_duplicates}</strong> →{' '}
              <strong>{cleanPreview.cleaned_duplicates}</strong>
            </div>
            {cleanPreview.actions_applied.length > 0 && (
              <div>Actions: {cleanPreview.actions_applied.join(' | ')}</div>
            )}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
