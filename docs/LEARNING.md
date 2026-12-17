# Learning & Interview Guide (`LEARNING.md`)

> Plain-English explanations of every Phase 1 component so you can explain the design, data flow, and math confidently in an interview.

---

## 1. CSV Upload & Validation (`backend/app/services/csv_validator.py`)
- **What it does:** Checks every uploaded file before accepting it into the app. Rejects non-CSV files, empty files, oversized files (>10 MB), binary files, blank headers, duplicate column names, and files with >100,000 rows.
- **Why it is needed:** Garbage-in means garbage-out. If Pandas silently renames duplicate headers (like `revenue`, `revenue.1`) or parses a corrupt file, later calculations would be wrong or misleading.
- **How it works:** `validate_and_parse_csv(filename, raw_bytes)` checks extension, size, and null bytes, decodes UTF-8 or Latin-1, uses Python's `csv.reader` on the first line to catch blank/duplicate headers, and then parses the full text into a Pandas DataFrame without mutating original cell values.
- **Interview Q&A:** *Why check headers with `csv.reader` before `pd.read_csv`?* Because `pd.read_csv` automatically renames duplicate headers (`col.1`) and blank headers (`Unnamed: 0`), which hides data errors from the user.

## 2. Session Isolation (`backend/app/session_store.py`)
- **What it does:** Keeps each user/browser session's uploaded CSVs separate using an `X-Session-ID` header.
- **Why it is needed:** If two users (or two browser tabs) upload different CSVs, one user must never see or accidentally query the other user's data.
- **How it works:** `SessionStore` uses a Python `threading.Lock` around a dictionary `{session_id: {dataset_id: StoredDataset}}` and stores raw files under `data/uploads/<session_id>/`.

## 3. Conservative Profiling & Type Detection (`backend/app/services/profiler.py`)
- **What it does:** Inspects each column and assigns a semantic type: `numeric`, `categorical`, `datetime`, `boolean`, or `identifier`.
- **Why it is needed:** Not every number is a metric! Averaging `order_id` or `zip_code` makes no sense. Also, random text should never be forced into a date.
- **How it works:** `detect_semantic_type` checks booleans first, then identifier patterns (`_id`, `phone`, `zip`, monotonic integer keys), then numeric dtypes, then dates (requiring at least 80% valid date-like strings with `-`, `/`, or `:`), and defaults to `categorical`.

## 4. Adaptive Dashboard & Data Preview (`backend/app/services/analytics.py`)
- **What it does:** Computes KPIs, numeric summaries, category distributions, and monthly time trends tailored to whatever CSV was uploaded, plus a paginated/searchable/sortable/filterable table preview.
- **Why it is needed:** A student marks CSV has no `revenue` or `order_date`, so the dashboard must adapt dynamically to the detected schema instead of assuming a sales schema.
- **How it works:** Registers the active DataFrame in an isolated in-memory **DuckDB** connection (`duckdb.connect(":memory:")`) to run fast SQL `SUM`, `AVG`, `COUNT`, and `GROUP BY` queries.

## 5. Validated Chart Builder (`backend/app/services/charts.py`)
- **What it does:** Generates real series data for Bar, Line, Pie, and Scatter charts while rejecting incompatible column combinations.
- **Why it is needed:** Prevents nonsensical charts (e.g., a Line chart over unordered text categories, or a Pie chart with negative numbers) and caps points/categories for browser performance.
- **How it works:** `generate_chart_data` validates X/Y semantic types, runs parameterized DuckDB SQL aggregations for Bar/Line/Pie, sorts dates chronologically (`YYYY-MM`), and samples Scatter plots above 500 points with an explicit disclosure message.

## 6. Data Quality & IQR Anomaly Detection (`data_quality.py`, `anomaly.py`)
- **What it does:** Reports missing values (count and %), exact duplicate rows, constant columns, mixed text/number columns, and statistical outliers using the Interquartile Range (IQR) rule.
- **How IQR works:**
  1. Sort non-null numeric values (excluding IDs).
  2. Find `Q1` (25th percentile) and `Q3` (75th percentile).
  3. `IQR = Q3 - Q1`.
  4. Flag values `< Q1 - 1.5 * IQR` or `> Q3 + 1.5 * IQR`.
  5. Skip columns with `< 4` non-null values or `IQR == 0`.
- **Interview note:** An IQR outlier is *statistically unusual*, not automatically an error or fraud (e.g., a legitimate huge enterprise order).

---

## 7. Frontend Architecture & Concepts (Phase 1)
- **React Components (`frontend/src/components/`):** Reusable UI building blocks (like `GlassPanel`, `KPICard`, `DataExplorer`, `ChartStudio`) that each take inputs called **props** and manage local interactive **state** (`useState`, `useEffect`).
- **Props vs. State:**
  - *Props* are passed down from a parent component (read-only, e.g., `profile` passed from `App.tsx` to `ChartStudio`).
  - *State* is owned and updated inside a component (e.g., `chartType`, `page`, `searchInput`), triggering a re-render when updated.
- **TypeScript Interfaces (`frontend/src/types/api.ts`):** Compile-time contracts matching our backend Pydantic models (`DatasetProfile`, `DashboardResponse`, `ChartResponse`, `AnomalyResponse`). If a field name is mistyped, `tsc` catches it before the code ever runs.
- **API Calls & Frontend-Backend Communication (`frontend/src/services/api.ts`):** Uses `fetch` (for JSON endpoints) and `XMLHttpRequest` (for file upload progress) against FastAPI on port `8000`. The frontend never calculates sums, means, or IQR bounds itself—it sends parameters and renders the backend's exact JSON results.
- **How Sessions Work:** `getSessionId()` generates a random ID stored in `localStorage` and sends it on every request in the `X-Session-ID` HTTP header so FastAPI isolates each user's uploaded CSVs.
- **How Chart Data is Received & Rendered:** `ChartStudio` sends `{ chart_type, x_column, y_column, aggregation }` to `POST /api/datasets/{id}/chart`. FastAPI validates compatibility, aggregates via DuckDB, and returns `{ data: [{ x, y }, ...] }`, which **Recharts** renders as responsive SVG Bar, Line, Pie, or Scatter charts.
- **How CSS Glassmorphism Works (`frontend/src/index.css`):** Combines a semi-transparent background (`rgba(255, 255, 255, 0.28)`), `backdrop-filter: blur(28px) saturate(165%)`, a subtle translucent border, and a soft inner highlight (`inset 0 1px 0 rgba(255,255,255,0.48)`), plus an `@supports not (backdrop-filter: blur(1px))` solid fallback over `ocean-waves.svg`.
- **Full Audit & Interview Prep:** See `docs/FEATURE_AUDIT.md` and `docs/INTERVIEW_PREP.md` for architecture diagrams, real-world validation benchmarks, and interview Q&As.

---

## 8. Dataset Intelligence, Hybrid NLP & Sticky Q Drawer (Phases 2–6)
- **Dataset Intelligence Profile (`backend/app/services/intelligence.py`):** Automatically built on CSV upload/load and cached per `(session_id, dataset_id, dataset_version)`. Stores inferred domain overview, row meaning, per-column semantics, derived metrics (`Quantity * UnitPrice`), quality warnings, and tailored starter questions so descriptive prompts like `"What is this report about?"` answer in ~20–35 ms with **0 LLM calls** instead of triggering false clarifications.
- **Metric & Dimension Ranking (`analytics.py`):** `rank_numeric_metrics` & `rank_categorical_dimensions` ensure discrete ordinal codes (`season`, `yr`, `mnth`, `hr`) and high-cardinality ID strings (`InvoiceNo`) do not outrank core continuous/volume metrics (`cnt`, `Quantity`) or business segments (`Country`).
- **Context Resolver & Broad Intents (`context_resolver.py`, `intent_parser.py`):** Fixes the `"this"` pronoun trap (only treats `it/its/that/those/them` as follow-up references unless no dataset noun is present), recognizes derived products (`Quantity * UnitPrice`), `total number of <metric>` vs `number of records`, plural `"quantities"`, chart explanations (`chart_context`), column definitions (`what does <col> mean?`), and out-of-scope redirects.
- **Sticky Bottom-Right Q Drawer (`FloatingAssistant.tsx`):** Persists one SQLite conversation per `(session_id, dataset_id)` in `data/db/queryon.db` and passes active workspace `selected_row_indices`, `selected_columns`, and live `ChartContext` directly into every query.
