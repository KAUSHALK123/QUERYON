# QUERYON — Complete Feature & Architecture Audit

> **Audit Scope:** Verified directly against the implemented codebase (`backend/app/`, `backend/tests/`, `frontend/src/`, `frontend/public/`).  
> **Phase Status:** Phase 1 (Deterministic CSV Analytics Platform) implemented; Phase 2–5 (NLP, LLM, Context, Evaluation, Submission Polish) not started.

---

## A. Implemented Features (Verified Against Code)

### 1. CSV Upload and Validation
- **What it does:** Accepts single or multiple `.csv` uploads via drag-and-drop, file browser, or bundled sample selection; rejects empty, non-CSV, binary, oversized (>10 MB), >100,000-row, blank-header, or duplicate-header files with clear messages.
- **Why it is useful:** Prevents silent column renaming or corrupt parses from poisoning downstream metrics.
- **How it works internally:** `validate_and_parse_csv` checks extension, byte size, and null bytes; decodes `utf-8-sig` / `utf-8` / `latin-1`; reads line 1 with Python `csv.reader` to catch blank/duplicate headers before `pd.read_csv` runs; preserves original cell values.
- **Technologies:** FastAPI `UploadFile`, Pandas `read_csv`, Python `csv`, frontend `XMLHttpRequest` progress.
- **Files:** `backend/app/services/csv_validator.py`, `backend/app/routes/datasets.py`, `frontend/src/components/UploadWorkspace.tsx`.
- **API Endpoints:** `POST /api/datasets/upload`, `GET /api/datasets/samples`, `POST /api/datasets/samples/{filename}`.
- **Functional & Tested:** Backend `TESTED` (valid, multi-file, and 6 invalid cases in `test_phase1.py`). Frontend built & typed; live browser E2E pending.
- **Limitations:** 10 MB / 100,000-row cap per file; comma-delimited CSVs assumed (custom delimiters like `;` or `\t` not auto-detected).

### 2. Dataset Management
- **What it does:** Lists uploaded datasets in the active session, shows row/column counts, switches the active dataset, and deletes datasets.
- **Why it is useful:** Lets users compare multiple CSVs (e.g., sales vs. students vs. healthcare) in one session without mixing data.
- **How it works internally:** `SessionStore` stores `{session_id: {dataset_id: StoredDataset}}` in memory under a `threading.Lock`, saving raw files under `data/uploads/<session_id>/`.
- **Technologies:** Python `threading.Lock`, `pathlib.Path`, React state, `DatasetSidebar.tsx`.
- **Files:** `backend/app/session_store.py`, `backend/app/routes/datasets.py`, `frontend/src/components/DatasetSidebar.tsx`, `frontend/src/App.tsx`.
- **API Endpoints:** `GET /api/datasets`, `GET /api/datasets/{dataset_id}/profile`, `DELETE /api/datasets/{dataset_id}`.
- **Functional & Tested:** Backend `TESTED` (`test_multi_csv_upload_and_session_isolation`). Frontend built.
- **Limitations:** Max 5 datasets per session; in-memory session index resets when the FastAPI server restarts.

### 3. Data Processing & Profiling
- **What it does:** Automatically detects each column's semantic type (`numeric`, `categorical`, `datetime`, `boolean`, `identifier`) and computes min, max, mean, median, std dev, unique counts, missing counts/%, and duplicate row counts.
- **Why it is useful:** Prevents IDs (`order_id`, `student_id`, `visit_id`) from being averaged or flagged as outliers, and avoids forcing plain text into dates.
- **How it works internally:** `detect_semantic_type` checks boolean sets (`true`/`false`/`yes`/`no`), ID regex patterns + monotonic integer keys, numeric dtypes, and conservative date parsing (>=80% valid dates with `-`, `/`, or `:`).
- **Technologies:** Pandas, NumPy, Pydantic v2.
- **Files:** `backend/app/services/profiler.py`, `backend/app/models.py`.
- **API Endpoints:** Returned on upload and via `GET /api/datasets/{dataset_id}/profile`.
- **Functional & Tested:** `TESTED` across `sales_data.csv`, `student_performance.csv`, and `healthcare_visits.csv`.
- **Limitations:** Purely numeric columns stored as strings with currency symbols (`$1,200`) are classified as `categorical` rather than silently stripped.

### 4. Automatic Analytics Overview
- **What it does:** Generates a schema-adaptive bento dashboard with KPIs (rows, completeness, duplicates, top numeric totals/averages), numerical summary table, category distributions, and monthly time trends (only when a date column exists).
- **Why it is useful:** Adapts automatically to any CSV domain (sales, education, healthcare) without assuming fixed column names.
- **How it works internally:** `build_adaptive_dashboard` registers the active DataFrame in an isolated in-memory DuckDB connection (`duckdb.connect(":memory:")`) to compute `SUM`, `AVG`, `COUNT`, and `GROUP BY` metrics, and aggregates dates into `YYYY-MM` buckets via Pandas.
- **Technologies:** DuckDB, Pandas, Recharts, React.
- **Files:** `backend/app/services/analytics.py`, `frontend/src/components/AnalyticsOverview.tsx`.
- **API Endpoints:** `GET /api/datasets/{dataset_id}/dashboard`.
- **Functional & Tested:** Backend `TESTED` (verified exact `Total revenue = 55390.0` on sales and `time_trends == []` on students). Frontend built.
- **Limitations:** Time trends group by month (`YYYY-MM`); daily/hourly granularity is not yet exposed in the overview.

### 5. Data Explorer
- **What it does:** Spreadsheet-style paginated table with global search, column sorting, exact-match column filtering, semantic type badges, row numbers, and `NULL` badges for missing cells.
- **Why it is useful:** Lets users inspect raw rows safely without freezing the browser on large CSVs.
- **How it works internally:** `get_data_preview` filters/searches/sorts the DataFrame server-side and returns only the requested page (`page_size` 1–100).
- **Technologies:** Pandas, FastAPI query parameters, React debounced search.
- **Files:** `backend/app/services/analytics.py`, `frontend/src/components/DataExplorer.tsx`.
- **API Endpoints:** `GET /api/datasets/{dataset_id}/preview`.
- **Functional & Tested:** Backend `TESTED` (`test_preview_pagination_search_sort_filter`). Frontend built.
- **Limitations:** Column filter currently performs case-insensitive exact match rather than range/contains operators.

### 6. Data Visualization & Chart Studio
- **What it does:** Interactive chart builder supporting **Bar**, **Line**, **Pie**, and **Scatter** charts with X-axis, Y-axis, aggregation (`sum`, `avg`, `count`, `min`, `max`), optional filter, validation errors, and sampling/truncation disclosure.
- **Why it is useful:** Prevents invalid charts (e.g., line chart on unordered text, pie chart on negative numbers) and caps oversized series.
- **How it works internally:** `generate_chart_data` validates column semantic compatibility, runs parameterized DuckDB `GROUP BY` SQL for Bar/Line/Pie (sorting dates chronologically), and samples Scatter plots above 500 points (`random_state=42`).
- **Technologies:** DuckDB, Pandas, Recharts (`BarChart`, `LineChart`, `PieChart`, `ScatterChart`).
- **Files:** `backend/app/services/charts.py`, `frontend/src/components/ChartStudio.tsx`.
- **API Endpoints:** `POST /api/datasets/{dataset_id}/chart`.
- **Functional & Tested:** Backend `TESTED` (all 4 types + invalid line chart rejection). Frontend built.
- **Limitations:** Pie/Bar charts cap at 25 categories; multi-series grouped bars are not yet supported.

### 7. Data Quality & Anomaly Detection
- **What it does:** Reports cell completeness, missing values per column, exact duplicate rows, constant columns, mixed text/number columns, and statistical outliers via the **1.5× IQR** rule.
- **Why it is useful:** Surfaces unreliable source data and unusual values with exact mathematical bounds before business decisions are made.
- **How it works internally:** `evaluate_data_quality` inspects missingness, duplicates, cardinality `<= 1`, and partial numeric coercion. `detect_iqr_anomalies` computes `Q1`, `Q3`, `IQR = Q3 - Q1`, `lower = Q1 - 1.5*IQR`, `upper = Q3 + 1.5*IQR` on eligible numeric columns (skipping IDs, constant `IQR == 0`, and `< 4` non-null rows).
- **Technologies:** Pandas, NumPy, React (`DataQualityView.tsx`).
- **Files:** `backend/app/services/data_quality.py`, `backend/app/services/anomaly.py`, `frontend/src/components/DataQualityView.tsx`.
- **API Endpoints:** `GET /api/datasets/{dataset_id}/quality`, `GET /api/datasets/{dataset_id}/anomalies`.
- **Functional & Tested:** Backend `TESTED` across all 3 sample CSVs. Frontend built.
- **Limitations:** Global univariate IQR may miss group-specific or seasonal time-series anomalies; plain-English AI explanations are deferred to Phase 3.

### 8. Frontend UI, Branding & Session Security
- **What it does:** Ocean-blue Liquid Glass desktop workspace (`Queryon` cursive wordmark + translucent liquid glass `Q` logo & favicon), light/dark ocean themes, loading/empty/error states, and per-session `X-Session-ID` isolation.
- **Why it is useful:** Delivers a custom, non-generic desktop analytics experience while keeping user sessions isolated.
- **How it works internally:** `localStorage` generates/persists `queryon_session_id` sent via `X-Session-ID`; FastAPI CORS restricts origins to localhost dev ports; `ocean-waves.svg` + CSS `backdrop-filter` create layered glass depth.
- **Technologies:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, CSS Glassmorphism.
- **Files:** `frontend/src/index.css`, `frontend/public/ocean-waves.svg`, `frontend/public/queryon-logo.svg`, `frontend/src/components/QueryonLogo.tsx`, `frontend/src/services/api.ts`.
- **Functional & Tested:** `tsc && vite build` passes; live HTTP `200`; visual browser verification blocked by inactive Chrome remote debugging.
- **Limitations:** No user authentication (demo session ID only); CORS currently lists local dev ports only.

---

## B. Assignment Requirement Coverage

### Mandatory Core Features (PDF Page 1)
| Requirement | Implementation status | Verified | Remaining work |
|---|---|---|---|
| **M01.** Upload & validate 1+ CSVs, preview, select active | COMPLETED AND TESTED (Backend) / IMPLEMENTED BUT NOT VERIFIED (Browser UI) | Backend pytest (13/13); Frontend build | Live browser visual & upload E2E check |
| **M02.** Natural-language question answering (DuckDB SQL) | NOT STARTED | No | Phase 2: deterministic planner + Pydantic plan + DuckDB SQL + LLM fallback |
| **M03.** Business insights & summaries | PARTIALLY IMPLEMENTED | Backend stats tested | Phase 1 computes stats/KPIs; Phase 3 adds AI narrative summary |
| **M04.** Chart generation (Bar, Line, Pie, Scatter) | COMPLETED AND TESTED (Backend) / IMPLEMENTED BUT NOT VERIFIED (Browser UI) | Backend pytest; Frontend build | Live browser visual check of Recharts |
| **M05.** Generate SQL (and/or Pandas) for analysis | NOT STARTED | No | Phase 2: expose compiled SQL + bound parameters |
| **M06.** Anomaly detection with explanations (IQR) | PARTIALLY IMPLEMENTED | Backend IQR math tested | IQR detection & bound reasons work; Phase 3 adds AI contextual explanations |
| **M07.** Explain reasoning behind responses | NOT STARTED | No | Phase 3: "How this was calculated" metadata + interpretation |
| **M08.** Session conversation context | NOT STARTED | No | Phase 3: bounded server-side chat/plan history |

### Mandatory Engineering & Submission (PDF Page 2)
| Requirement | Implementation status | Verified | Remaining work |
|---|---|---|---|
| **E01.** Modular React + FastAPI, limits, error/loading states | COMPLETED AND TESTED (Backend) / IMPLEMENTED BUT NOT VERIFIED (UI) | Backend pytest + `vite build` | Live browser E2E verification |
| **E02.** Pytest suite + manual E2E verification | PARTIALLY IMPLEMENTED | 13/13 backend tests pass | Phase 2–3 tests + full browser E2E walkthrough |
| **E03.** GitHub repo, README, diagram, samples, screenshots, video | PARTIALLY IMPLEMENTED | Samples + GitHub remote configured | Finalize README, screenshots, and 10–30s demo video in Phase 5 |

### Bonus (SHOULD) & Innovative (WOW) Features
| Requirement | Implementation status | Verified | Remaining work |
|---|---|---|---|
| **S01.** Data quality checks (missing, duplicates, constant, types) | COMPLETED AND TESTED (Backend) / IMPLEMENTED BUT NOT VERIFIED (UI) | Backend pytest; Frontend build | Live browser visual check |
| **S02.** Structured observability / logging | NOT STARTED | No | Phase 4 |
| **S03.** Lightweight evaluation framework | NOT STARTED | No | Phase 4 |
| **W01–W04.** Evidence drawer, clarification chips, starter questions, coverage warning | NOT STARTED | No | Phase 4 (optional) |

---

## C. Technology & Architecture Explanation (Beginner-Friendly)

- **React:** Builds the interactive browser interface (tabs, sidebar, tables, chart controls) out of reusable components without reloading the page.
- **FastAPI:** The Python web server that receives HTTP requests from React, validates inputs with Pydantic, and returns clean JSON responses.
- **Pandas:** Reads CSV files, inspects column types, detects missing/duplicate/constant values, and computes IQR quartiles (`Q1`, `Q3`).
- **DuckDB:** An embedded, zero-server SQL analytics engine that queries Pandas DataFrames directly in memory—ideal for fast `SUM`/`AVG`/`COUNT`/`GROUP BY` now and safe parameterized SQL in Phase 2.
- **Where CSVs are stored & persistence:** Raw uploaded CSVs are saved under `data/uploads/<session_id>/` on `D:`. There is **no persistent database** yet; the session index (`SessionStore`) lives in backend RAM and resets on server restart.
- **Frontend–Backend communication:** React sends `fetch` / `XMLHttpRequest` calls to `http://127.0.0.1:8000/api/datasets/...` with an `X-Session-ID` header stored in `localStorage`.
- **Complete Data Flow (CSV Upload → Chart):**
  1. User drops a CSV in React (`UploadWorkspace`) → `POST /api/datasets/upload` with `X-Session-ID`.
  2. FastAPI (`csv_validator.py`) validates format/headers/size and (`profiler.py`) detects semantic column types.
  3. `SessionStore` saves the DataFrame in RAM and raw file on disk, returning `DatasetProfile` JSON.
  4. In `ChartStudio`, user picks Bar/Line/Pie/Scatter + columns → `POST /api/datasets/{id}/chart`.
  5. `charts.py` checks column compatibility, runs DuckDB `GROUP BY` SQL, and returns `{ data: [{ x, y }] }`.
  6. Recharts renders the interactive SVG chart inside a Liquid Glass panel.

```mermaid
flowchart LR
    User["User (Browser)"] -->|Upload CSV / Select Chart| React["React + Recharts UI"]
    React -->|HTTP + X-Session-ID| API["FastAPI Backend"]
    API -->|Validate & Profile| Pandas["Pandas Engine"]
    API -->|Save Raw CSV| Disk["data/uploads/"]
    API -->|In-Memory State| Store["SessionStore"]
    API -->|SQL Aggregations| DuckDB["DuckDB (In-Memory)"]
    API -->|IQR Outliers| Anomaly["Anomaly Detector"]
    API -->|JSON Results| React
```

---

## D. Testing & Actual Functionality Report

- **Backend Unit & API Tests (`backend/tests/test_phase1.py`):**
  - **Total:** 13 | **Passed:** 13 | **Failed:** 0 | **Duration:** 2.58s.
- **Frontend Build (`npm run build`):** `tsc && vite build` passed in 910ms (0 errors; bundle chunk warning >500 kB due to Recharts).
- **Live Server Check:** `http://127.0.0.1:8000/api/health` (`200`) and `http://127.0.0.1:5173/` (`200`), `ocean-waves.svg` (`200`).
- **Untested / Unverified:** Live browser visual rendering and interactive click-through (`chrome_devtools` MCP could not connect because Chrome remote debugging `DevToolsActivePort` was not active).
- **Known Bugs / Limitations:**
  - Server restart clears in-memory session list (raw CSVs remain in `data/uploads/`).
  - Non-comma delimiters (TSV/semicolon) and currency-formatted numeric strings (`$1,200`) are not auto-parsed.
  - `X-Session-ID` is client-supplied (sufficient for local demo, not production auth).

---

## E. Interview Preparation (15 Key Questions & Simple Answers)

1. **Why use FastAPI + React instead of a single Streamlit app?** FastAPI + React separates the analytical API from the UI, giving full control over the custom Liquid Glass design and clean REST contracts.
2. **Why use DuckDB instead of PostgreSQL or SQLite?** DuckDB is an embedded OLAP engine that queries Pandas DataFrames directly in memory with zero database server setup.
3. **Why not let an LLM calculate sums and averages?** LLMs predict text tokens and can hallucinate numbers; deterministic SQL/Pandas guarantees 100% exact arithmetic.
4. **How do you prevent `pd.read_csv` from hiding duplicate headers?** We inspect the first line with Python's `csv.reader` before calling `pd.read_csv`, rejecting blank or duplicate headers explicitly.
5. **Why exclude `order_id` or `zip_code` from numeric stats?** They are identifiers, not quantities—averaging an order ID is meaningless and creates false outliers.
6. **How does your IQR anomaly detector work?** It computes `Q1` (25th percentile), `Q3` (75th percentile), and `IQR = Q3 - Q1`, flagging values below `Q1 - 1.5*IQR` or above `Q3 + 1.5*IQR`.
7. **When does IQR fail or get skipped?** When a column has `< 4` non-null values or `IQR == 0` (constant values), or when anomalies are seasonal/group-specific rather than global.
8. **Is every IQR anomaly an error or fraud?** No—it only means statistically unusual (e.g., a legitimate large enterprise order).
9. **How do you isolate users without a login system?** Each browser generates a random `X-Session-ID` stored in `localStorage`; `SessionStore` namespaces datasets by that ID under a `threading.Lock`.
10. **How do you prevent a user from plotting a nonsensical chart?** `charts.py` validates semantic types—for example, rejecting Line charts on unordered text or Pie charts on negative values.
11. **Why paginate Data Explorer instead of sending all rows to React?** Rendering 100,000 DOM rows freezes the browser; server-side pagination sends only 15–100 rows at a time.
12. **What is the difference between React props and state?** Props are read-only inputs passed from a parent component; state is mutable data owned inside a component that triggers re-renders when updated.
13. **How does CSS glassmorphism work without making text unreadable?** Semi-transparent backgrounds + `backdrop-filter: blur()` are applied only to containers (never `opacity` on the whole element), with higher opacity on tables/charts.
14. **Why is `ocean-waves.svg` better than WebGL shaders here?** An SVG wallpaper is lightweight, crisp at any resolution, and uses zero GPU shader overhead.
15. **How does Phase 1 prepare the app for Phase 2 NL querying?** `SessionStore`, `DatasetProfile`, `charts.py`, and DuckDB in-memory registration are already modular and ready for a structured query compiler.

---

## F. Phase 2 Readiness

- **Reusable Phase 1 Functions:**
  - `session_store.get_dataset(session_id, dataset_id)` for active DataFrame + `DatasetProfile` lookup.
  - `generate_chart_data` in `charts.py` for rendering NL-requested charts.
  - `detect_iqr_anomalies` and `evaluate_data_quality` for NL anomaly/quality questions.
- **Missing for Phase 2:**
  - Deterministic intent & column matcher (to answer common questions like "top 5 customers" or "highest revenue region" with zero LLM calls).
  - Pydantic `AnalysisPlan` schema + parameterized DuckDB SQL compiler + SQL/parameter display (`M05`).
  - LLM structured-plan fallback client + server-side `.env` API key handling.
- **Opportunities to Reduce LLM Usage:**
  - Route simple `SUM`/`AVG`/`COUNT`/`MIN`/`MAX` + `GROUP BY` + `ORDER BY` + `LIMIT` questions through deterministic keyword/fuzzy column matching first, reserving the LLM for ambiguous or complex phrasings.
- **Phase 1 Acceptance Criteria Status:**
  - Backend logic, 3-dataset validation, all 4 chart types, data quality, IQR anomalies, and frontend build are **complete**. Only **live browser visual verification** remains pending Chrome remote debugging.
