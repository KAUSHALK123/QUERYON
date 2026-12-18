# 05 — Component Guide (Interview-Ready)

> **Rule:** After building each feature/component, document **what it does** and **how it works** here in simple, plain English so you can explain it clearly in an interview.

---

## 1. Environment & Storage Isolation (`env.ps1`)
- **What it does:** Makes sure every tool, package cache, temporary file, database, and uploaded CSV stays inside `D:\PROJECTS\DIGI-BACK-assignment` and never touches the `C:` drive.
- **How it works:** Before running any install or app command, running `. .\env.ps1` sets PowerShell environment variables (`VIRTUAL_ENV`, `PIP_CACHE_DIR`, `npm_config_cache`, `TEMP`, `TMP`, `HF_HOME`, `DATA_DIR`, etc.) to point to local folders (`.venv/`, `.cache/`, `.tmp/`, `data/`).

## 2. CSV Validator & Session Store (`backend/app/services/csv_validator.py`, `backend/app/session_store.py`)
- **What it does:** Validates uploaded `.csv` files (non-empty, <=10 MB, <=100,000 rows, valid UTF-8/Latin-1 text, no blank or duplicate headers) and isolates datasets per user session (`X-Session-ID`).
- **How it works:** Inspects the raw header row with Python's `csv.reader` before loading into Pandas so silent header renaming never happens, then stores the DataFrame in a thread-safe per-session dictionary and saves the raw CSV under `data/uploads/<session_id>/`.

## 3. Dataset Profiler (`backend/app/services/profiler.py`)
- **What it does:** Automatically detects each column's semantic type (`numeric`, `categorical`, `datetime`, `boolean`, `identifier`) and computes min, max, mean, median, standard deviation, unique counts, and missingness.
- **How it works:** Uses conservative rules so IDs (`order_id`, `student_id`, `visit_id`) are never treated as numeric metrics, and plain text is never forced into dates.

## 4. Adaptive Dashboard, Preview & Chart Engine (`backend/app/services/analytics.py`, `charts.py`)
- **What it does:** Builds schema-adaptive KPIs, category distributions, monthly time trends, paginated/searchable/sortable previews, and validated Bar, Line, Pie, and Scatter chart data.
- **How it works:** Registers only the active session's DataFrame inside an in-memory DuckDB connection per query, validates axis compatibility (e.g., no line chart on unordered text, no pie chart on negative values), and caps large outputs with explicit disclosures.

## 5. Data Quality & IQR Anomaly Detector (`backend/app/services/data_quality.py`, `anomaly.py`)
- **What it does:** Flags missing values, exact duplicate rows, constant columns, mixed text/number columns, and statistical numeric outliers.
- **How it works:** Computes `Q1`, `Q3`, and `IQR = Q3 - Q1` on suitable numeric columns (skipping IDs, constant columns, and columns with `< 4` values) and flags values outside `[Q1 - 1.5*IQR, Q3 + 1.5*IQR]`.

## 6. Liquid Glass Frontend (`frontend/src/`)
- **What it does:** Provides a Julius-inspired 3-zone QUERYON layout: clean horizontal top header, slim left `WorkspaceSidebarRail.tsx` (`Chart Studio`, `Overview`, `Data Explorer`, `Data Quality`, `Upload CSV`), spacious bright center canvas (defaulting to Chart Studio), and a non-sticky right-edge `Q` toggle opening a dedicated adjacent Right AI Sidebar (`FloatingAssistant.tsx`) with light/dark ocean glass contrast (`@custom-variant dark` on `[data-theme="dark"]`).
- **How it works:** Uses React + TypeScript + Tailwind CSS v4 + Recharts + Lucide React, communicating with FastAPI via `frontend/src/services/api.ts` using `X-Session-ID`. Zero client-side math and zero fixed/sticky overlay blocking.

## 7. Hybrid NLP, Dataset Intelligence & Sticky Conversation Memory (`backend/app/nlp/`, `intelligence.py`, `chat_store.py`)
- **What it does:** Answers descriptive, chart-aware, statistical, and natural-language SQL queries using deterministic rules + RapidFuzz + cached `DatasetIntelligenceProfile` first (`0` LLM calls), falling back to an OpenAI-compatible structured tool-calling planner only when needed, with 1 SQLite-persisted conversation per `(session_id, dataset_id)`.
- **How it works:** Builds & caches `DatasetIntelligenceProfile` on upload (`intelligence.py`), resolves pronouns without intercepting global questions like `"What is this report about?"` (`context_resolver.py`), ranks true metrics ahead of discrete codes (`analytics.py`), validates `QueryPlan` via Pydantic (`query_validator.py`), and executes parameterized DuckDB SQL (`sql_builder.py`, `query_executor.py`).

## 8. Conversational Memory, Multi-Chat SQLite & Controlled Workflows (`backend/app/chat_store.py`, `context_resolver.py`, `agent_workflow.py`, `services/insights.py`)
- **What it does:** Persists independent chat sessions in SQLite (`data/db/queryon.db`), resolves pronoun follow-ups (`"its monthly trend"`, `"compare it with South"`), computes automated insights/diagnostics, and runs bounded multi-tool Deep workflows with `Local / Smart / Deep` modes.
- **How it works:** Saves compact `AnalyticalContext` JSON per chat (resetting on dataset change), runs deterministic stats before optional LLM narration, and caps Deep workflows at 4 validated tool calls.

## 9. Interactive BI, Joins, Cleaning, Caching & Report Export (`joiner.py`, `cleaner.py`, `exporter.py`, `cache.py`, `logging_config.py`)
- **What it does:** Enables multi-file DuckDB joins, non-destructive Pandas cleaning copies, drag-and-drop charting, `_row_id` scoped queries, SQLite dashboard pinning, Pearson correlations, self-contained HTML print-to-PDF reports, versioned query caching, and safe structured logging.
- **How it works:** Isolates every dataset/pin/cache entry by `X-Session-ID`, preserves original uploaded CSVs on join/clean, and logs timing/route metadata without storing raw CSV rows or API keys.

## 10. Production Audit Remediation Safeguards (`SEC-001..003`, `BUG-001`, `AI-001..005`, `CHART-001`, `PERF-001`)
- **What it does:** Hardens session isolation, upload filename sanitization, CSV formula export neutralization, leading-zero preservation, word-boundary column matching, full-column categorical & discrete-numeric filter extraction with a completeness gate, scatter cap (`500`), wide-dataset column search, and fast-path non-date profiling.
- **How it works:** `_require_session` rejects missing `X-Session-ID` with HTTP `400`; `csv_validator.py` pre-scans 200 rows for `^0\d+$` tokens and passes `dtype={col: str}`; `column_matcher.py` uses `\b` word boundaries; `intent_parser.py` extracts/strips filter clauses (`=`, `!=`, `>`, `>=`, `<`, `<=`, `have/with`, `for <val>` via `_find_value_owner_columns`, multi-word `excluding`) before metric selection and blocks unparsed filter queries; `profiler.py` skips `pd.to_datetime` when `< 80%` of values contain digits.

## 11. Final Productization: Landing Page, Supabase Auth, RBAC & 3-Panel Workspace
- **What it does:** Adds a public parallax landing page (`/`), Supabase Auth (`/login`, `/register`), backend-enforced RBAC (`admin`, `analyst`, `viewer`) with explicit `dataset_grants`, a Julius-style 3-panel central chat workspace (`/app`), and a protected Admin console (`/admin`).
- **How it works:** `backend/app/auth.py` verifies Supabase JWTs via `PyJWT` (`HS256` or `JWKS`), resolves roles from SQLite `users` (never trusting client metadata), and isolates datasets by `user_id` + `dataset_grants`. `WorkspacePage.tsx` pairs a dark charcoal `#202020` left sidebar with `CentralChatWorkspace.tsx` (inline Recharts + sticky composer) and `RightContextPanel.tsx` (`Outline`, `Files`, `Evidence`).

## 12. Reproducible Code Inspector, Workflow Studio & Saved Prompts
- **What it does:** Exposes executed DuckDB SQL, equivalent reproducible Pandas code, and validated `QueryPlan` JSON (`CodeInspector.tsx`); provides a 7-workflow prebuilt library + custom step builder (`WorkflowStudio.tsx`) with real step traces; and persists user `SavedPrompts` (`SavedPromptsPanel.tsx`).
- **How it works:** `code_generator.py` deterministically renders Pandas code from `QueryPlan` (zero `eval()`/`exec()`); `workflow_engine.py` executes up to 10 allowlisted steps sequentially with prerequisite checks (`skipped` / `requires_approval` / `failed`), saving runs and prompts in SQLite `chat_store.py` isolated by `owner_id`.

## 13. Side-by-Side Multi-CSV Comparison & ReportLab PDF Reports
- **What it does:** Compares two authorized datasets side-by-side (`comparator.py`, `POST /api/datasets/compare`) and generates multi-page PDF reports with embedded Matplotlib charts (`pdf_reporter.py`, `GET /api/datasets/{id}/report.pdf` and `POST /api/datasets/{id}/report.pdf`).
- **How it works:** `comparator.py` aligns shared non-ID numeric metrics and computes sums, averages, % differences, quality deltas, and category/trend series; `pdf_reporter.py` renders headless Matplotlib (`Agg`) PNGs (Bar, Line, Pie, Scatter) into a ReportLab `SimpleDocTemplate` with styled tables, optional comparison tables, and stats-only (`include_charts=False`) support.

## 14. Multi-Chart Workspace & Chart Comparator (`ChartStudio.tsx`, `chart_comparator.py`)
- **What it does:** Lets analysts build, duplicate, reorder, and configure multiple independent charts in 1/2/3-column responsive grids (both in Chart Studio and inline in Central Chat), compare selected charts quantitatively, and export custom or comparison PDFs.
- **How it works:** Each chart card maintains its own dataset, chart type, searchable column drag-and-drop/dropdown axes, aggregation, and filter persisted per `(user, dataset_id)` in `localStorage`. `chart_comparator.py` (`POST /api/datasets/compare-charts`) validates chart type & aggregation compatibility before computing highest/lowest, totals, averages, and overlapping `abs_diff`/`pct_diff` values.
