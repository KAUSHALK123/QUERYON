import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Filter,
  MessageSquare,
  Search,
  X,
} from 'lucide-react';
import { getDataPreview } from '../services/api';
import type { DatasetProfile, PreviewResponse } from '../types/api';
import { GlassPanel } from './GlassPanel';
import { ErrorState, LoadingState } from './StateViews';

interface DataExplorerProps {
  profile: DatasetProfile;
  onAnalyzeSelectedRows?: (rowIds: number[], cols: string[]) => void;
  onVisualizeSelected?: (cols: string[]) => void;
}

const SEMANTIC_BADGE: Record<string, string> = {
  numeric: 'bg-[var(--teal)]/12 text-[var(--teal)]',
  categorical: 'bg-[var(--sage)]/20 text-[var(--graphite)]',
  datetime: 'bg-[var(--amber)]/15 text-[var(--amber)]',
  boolean: 'bg-[var(--text-primary)]/10 text-[var(--text-secondary)]',
  identifier: 'bg-[var(--text-primary)]/8 text-[var(--text-muted)]',
};

export function DataExplorer({
  profile,
  onAnalyzeSelectedRows,
  onVisualizeSelected,
}: DataExplorerProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<string | undefined>(undefined);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [filterCol, setFilterCol] = useState('');
  const [filterVal, setFilterVal] = useState('');
  const [selectedRowIds, setSelectedRowIds] = useState<number[]>([]);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reset explorer state when dataset changes
  useEffect(() => {
    setPage(1);
    setSearchInput('');
    setDebouncedSearch('');
    setSortBy(undefined);
    setSortDir('asc');
    setFilterCol('');
    setFilterVal('');
    setSelectedRowIds([]);
    setSelectedColumns([]);
  }, [profile.dataset_id]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getDataPreview(profile.dataset_id, {
      page,
      page_size: pageSize,
      search: debouncedSearch || undefined,
      sort_by: sortBy,
      sort_dir: sortDir,
      filter_col: filterCol || undefined,
      filter_val: filterVal || undefined,
    })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load data preview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profile.dataset_id, page, pageSize, debouncedSearch, sortBy, sortDir, filterCol, filterVal]);

  function handleSort(columnName: string) {
    if (sortBy === columnName) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(columnName);
      setSortDir('asc');
    }
    setPage(1);
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <GlassPanel variant="solid" className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search across all columns..."
                aria-label="Search rows"
                className="w-full rounded-xl border border-[var(--glass-border-subtle)] bg-white/60 dark:bg-black/20 pl-8 pr-7 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--teal)]"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <select
                value={filterCol}
                onChange={(e) => {
                  setFilterCol(e.target.value);
                  setFilterVal('');
                  setPage(1);
                }}
                aria-label="Filter column"
                className="rounded-xl border border-[var(--glass-border-subtle)] bg-white/60 dark:bg-black/20 px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--teal)]"
              >
                <option value="">Filter column...</option>
                {profile.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              {filterCol && (
                <input
                  type="text"
                  value={filterVal}
                  onChange={(e) => {
                    setFilterVal(e.target.value);
                    setPage(1);
                  }}
                  placeholder={`Exact match for ${filterCol}`}
                  aria-label="Filter value"
                  className="rounded-xl border border-[var(--glass-border-subtle)] bg-white/60 dark:bg-black/20 px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--teal)]"
                />
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)] tabular-nums">
            <span className="rounded-full bg-[var(--ocean-blue)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ocean-blue)]">
              Scope:{' '}
              {selectedRowIds.length > 0
                ? `${selectedRowIds.length} rows`
                : debouncedSearch || (filterCol && filterVal)
                  ? 'Filtered'
                  : 'Entire dataset'}
              {selectedColumns.length > 0 ? ` · ${selectedColumns.length} cols` : ''}
            </span>
            {(selectedRowIds.length > 0 || selectedColumns.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAnalyzeSelectedRows?.(selectedRowIds, selectedColumns)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ocean-deep)] text-[var(--pearl)] px-3 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Ask Assistant
                </button>
                <button
                  type="button"
                  onClick={() => onVisualizeSelected?.(selectedColumns)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--glass-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  Visualize
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRowIds([]);
                    setSelectedColumns([]);
                  }}
                  className="rounded-lg border border-[var(--glass-border)] px-2 py-1 text-[11px] font-semibold cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
            {data && (
              <span>
                Showing <strong className="text-[var(--text-primary)]">{data.rows.length}</strong> of{' '}
                <strong className="text-[var(--text-primary)]">
                  {data.filtered_rows.toLocaleString()}
                </strong>{' '}
                {data.filtered_rows !== data.total_rows
                  ? `(filtered from ${data.total_rows.toLocaleString()})`
                  : 'rows'}
              </span>
            )}
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
              className="rounded-lg border border-[var(--glass-border-subtle)] bg-white/60 dark:bg-black/20 px-2 py-1 text-xs"
            >
              <option value={15}>15 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
          </div>
        </div>

        {/* Column Selection Bar */}
        <div className="mt-3 pt-2.5 border-t border-[var(--glass-border-subtle)] flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
            Select Columns:
          </span>
          {profile.columns.map((c) => {
            const active = selectedColumns.includes(c.name);
            return (
              <button
                key={c.name}
                type="button"
                onClick={() =>
                  setSelectedColumns((prev) =>
                    prev.includes(c.name) ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                  )
                }
                className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--ocean-deep)] text-[var(--pearl)] border-transparent'
                    : 'border-[var(--glass-border-subtle)] bg-white/40 dark:bg-black/20 text-[var(--text-secondary)]'
                }`}
              >
                {c.name}
              </button>
            );
          })}
        </div>
      </GlassPanel>

      {/* Table */}
      {loading && !data ? (
        <LoadingState message="Loading paginated preview..." />
      ) : error ? (
        <ErrorState message={error} />
      ) : data ? (
        <GlassPanel variant="solid" className="overflow-hidden">
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[var(--pearl)]/88 dark:bg-[#063B54]/92 backdrop-blur-md border-b border-[var(--glass-border-subtle)]">
                <tr>
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all rows on page"
                      checked={
                        data.rows.length > 0 &&
                        data.rows.every((r) => selectedRowIds.includes(Number(r._row_id)))
                      }
                      onChange={(e) => {
                        const pageIds = data.rows.map((r) => Number(r._row_id));
                        if (e.target.checked) {
                          setSelectedRowIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                        } else {
                          setSelectedRowIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                        }
                      }}
                    />
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-[var(--text-muted)] w-12 tabular-nums">
                    Row
                  </th>
                  {data.columns.map((col) => {
                    const isSorted = sortBy === col.name;
                    return (
                      <th key={col.name} className="py-2.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort(col.name)}
                          className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)] hover:text-[var(--teal)] cursor-pointer"
                        >
                          <span>{col.name}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              SEMANTIC_BADGE[col.semantic_type] || SEMANTIC_BADGE.categorical
                            }`}
                          >
                            {col.semantic_type}
                          </span>
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-[var(--teal)]" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-[var(--teal)]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-35" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--glass-border-subtle)] tabular-nums">
                {data.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={data.columns.length + 2}
                      className="py-10 text-center text-xs text-[var(--text-muted)]"
                    >
                      No rows match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  data.rows.map((row, idx) => {
                    const rowId = Number(row._row_id ?? (data.page - 1) * data.page_size + idx + 1);
                    const checked = selectedRowIds.includes(rowId);
                    return (
                      <tr
                        key={rowId}
                        className={`hover:bg-[var(--teal)]/[0.04] transition-colors ${
                          checked ? 'bg-[var(--ocean-blue)]/[0.08]' : ''
                        }`}
                      >
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Select row ${rowId}`}
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedRowIds((prev) => [...prev, rowId]);
                              } else {
                                setSelectedRowIds((prev) => prev.filter((id) => id !== rowId));
                              }
                            }}
                          />
                        </td>
                        <td className="py-2 px-3 text-[var(--text-muted)] font-mono text-[11px]">
                          {rowId}
                        </td>
                        {data.columns.map((col) => {
                          const val = row[col.name];
                          const isNull = val === null || val === undefined;
                          return (
                            <td
                              key={col.name}
                              className="py-2 px-3 whitespace-nowrap max-w-[240px] truncate"
                            >
                              {isNull ? (
                                <span className="inline-block rounded bg-[var(--coral)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--coral)]">
                                  NULL
                                </span>
                              ) : (
                                <span className="text-[var(--text-primary)]">{String(val)}</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--glass-border-subtle)] text-xs">
            <span className="text-[var(--text-secondary)] tabular-nums">
              Page <strong className="text-[var(--text-primary)]">{data.page}</strong> of{' '}
              <strong className="text-[var(--text-primary)]">{data.total_pages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border-subtle)] px-2.5 py-1 font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border-subtle)] px-2.5 py-1 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </GlassPanel>
      ) : null}
    </div>
  );
}
