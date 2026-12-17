import { useState } from 'react';
import { Check, Code2, Copy, Download, ShieldAlert } from 'lucide-react';
import type { QueryResponse } from '../types/api';

type CodeTab = 'sql' | 'python' | 'plan';

interface CodeInspectorProps {
  response: QueryResponse;
  compact?: boolean;
}

function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8;') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function CodeInspector({ response, compact = false }: CodeInspectorProps) {
  const hasSql = Boolean(response.sql);
  const hasPy = Boolean(response.python_code);
  const hasPlan = Boolean(response.query_plan);

  const defaultTab: CodeTab = hasSql ? 'sql' : hasPy ? 'python' : 'plan';
  const [tab, setTab] = useState<CodeTab>(defaultTab);
  const [copied, setCopied] = useState(false);

  if (!hasSql && !hasPy && !hasPlan) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-3 text-xs text-[var(--text-secondary)]">
        No executable SQL or QueryPlan was generated for this response ({response.analytical_method}).
      </div>
    );
  }

  const sqlFull = response.sql
    ? response.sql_params?.length
      ? `${response.sql}\n-- Bound parameters: ${JSON.stringify(response.sql_params)}`
      : response.sql
    : '-- No SQL executed (computed via Pandas)';

  const pyFull = response.python_code || '# Equivalent Python code unavailable for this operation.';
  const planFull = response.query_plan
    ? JSON.stringify(response.query_plan, null, 2)
    : '// No structured QueryPlan recorded.';

  const activeText = tab === 'sql' ? sqlFull : tab === 'python' ? pyFull : planFull;

  const handleCopy = () => {
    navigator.clipboard.writeText(activeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] overflow-hidden text-xs">
      <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--card-subtle)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Code2 className="w-3.5 h-3.5 text-[#258B87] mr-1" />
          {(
            [
              { id: 'sql' as CodeTab, label: 'SQL', show: true },
              { id: 'python' as CodeTab, label: 'Python', show: true },
              { id: 'plan' as CodeTab, label: 'Query Plan', show: !compact || hasPlan },
            ]
          )
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  tab === t.id
                    ? 'bg-[#202020] text-[#D2F45C]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-secondary)]"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          {tab === 'sql' && hasSql && (
            <button
              type="button"
              onClick={() => downloadText(`${response.filename}_query.sql`, sqlFull)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-secondary)]"
            >
              <Download className="w-3 h-3" />
              .sql
            </button>
          )}
          {tab === 'python' && hasPy && (
            <button
              type="button"
              onClick={() => downloadText(`${response.filename}_analysis.py`, pyFull)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-secondary)]"
            >
              <Download className="w-3 h-3" />
              .py
            </button>
          )}
        </div>
      </div>

      {tab === 'python' && response.python_code_label && (
        <div className="px-3.5 py-1.5 bg-[#258B87]/10 text-[11px] font-medium text-[#258B87] flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          {response.python_code_label} (read-only reproducibility; not executed in an arbitrary sandbox)
        </div>
      )}

      <pre className="p-3.5 bg-[#1B1D1F] text-[#E6ECEF] overflow-x-auto text-[11px] leading-relaxed">
        <code>{activeText}</code>
      </pre>
    </div>
  );
}
