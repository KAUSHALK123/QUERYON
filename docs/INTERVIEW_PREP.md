# QUERYON — Interview Preparation & Technical Walkthrough

> **Last Updated:** Phase 1 (Deterministic CSV Analytics Platform)  
> **Rule:** Update this document after every completed phase so you can explain every feature, technology choice, data flow, and limitation in an interview without relying on AI.

---

## 1. What Have We Actually Built?

- **What QUERYON is:** A desktop-first CSV data analytics web application (Phase 1) built with React + FastAPI + Pandas + DuckDB.
- **What problem it solves:** Non-technical and technical users can upload raw CSV files and immediately get clean statistics, interactive charts, a searchable table, data quality warnings, and statistical anomaly detection—without writing Python or SQL.
- **Who can use it:** Students, analysts, or business users who want quick, verifiable insights from CSV files.
- **What a user can currently do:**
  1. Upload one or more CSV files (or load 3 bundled sample CSVs).
  2. Switch between uploaded datasets in a session-isolated sidebar.
  3. View an automatic, schema-adaptive analytics dashboard.
  4. Search, sort, filter, and paginate raw rows in Data Explorer.
  5. Build Bar, Line, Pie, and Scatter charts in Chart Studio.
  6. Inspect missing values, duplicates, constant columns, mixed types, and IQR outliers in Data Quality.
- **Fully functional (backend tested + frontend built):** CSV upload/validation, dataset management, profiling, adaptive dashboard, Data Explorer, Chart Studio, Data Quality, IQR anomaly detection, and Ocean Liquid Glass UI. *(Automated browser screenshot verification is pending Chrome remote debugging.)*
- **Partially implemented:** Business summaries (KPIs/stats work; AI narrative summaries are Phase 3) and anomaly explanations (IQR math + bound reasons work; AI explanations are Phase 3).
- **Not implemented yet:** Natural-language chat (Phase 2), SQL code display (Phase 2), conversation context (Phase 3), caching/cost tracker/evaluation runner (Phase 4).
- **Does it use AI or an LLM right now?** **No.** Phase 1 makes **zero** AI or LLM calls. Every number and chart is calculated deterministically by Python, Pandas, and DuckDB.

---

## 2. Features and Technologies Used

| Feature | Technology / Library | Function or Method Used | How It Works in Simple Words |
|---|---|---|---|
| **CSV upload** | FastAPI + `python-multipart` + browser `XMLHttpRequest` | `upload_csv_files()` in `datasets.py`; `uploadCsvFiles()` in `api.ts` | Browser packs files into `FormData` and sends them over HTTP; `XMLHttpRequest` tracks upload `%` progress. |
| **CSV validation** | Python `csv` + Pandas | `validate_and_parse_csv()` in `csv_validator.py` | Checks `.csv` extension, <=10 MB size, no null bytes, UTF-8/Latin-1 decoding, and uses `csv.reader` to reject blank or duplicate headers before Pandas loads the data. |
| **Multiple dataset management** | Python `threading.Lock` + `pathlib` | `SessionStore.add_dataset()`, `list_datasets()`, `delete_dataset()` in `session_store.py` | Stores up to 5 datasets per `session_id` in RAM and saves raw CSVs under `data/uploads/<session_id>/`. |
| **Data parsing** | Pandas (`2.2.3`) | `pd.read_csv(io.StringIO(text), ...)` | Converts raw CSV text into a 2D table (DataFrame) while treating `""`, `NA`, `null`, `None` as missing values. |
| **Data type detection** | Pandas + Python `re` | `detect_semantic_type()` in `profiler.py` | Classifies each column as `boolean`, `identifier`, `numeric`, `datetime`, or `categorical` using conservative rules. |
| **Missing value detection** | Pandas | `series.isna().sum()` in `profiler.py` | Counts empty/null cells per column and calculates missing percentage. |
| **Duplicate detection** | Pandas | `df.duplicated().sum()` in `profiler.py` | Counts rows that are 100% identical across every column. |
| **Statistical calculations** | Pandas + NumPy | `min()`, `max()`, `mean()`, `median()`, `std()` in `profiler.py` | Calculates summary statistics for `numeric` columns (skipping IDs). |
| **Automatic dashboard** | DuckDB (`1.2.1`) + Pandas | `build_adaptive_dashboard()` in `analytics.py` | Runs `SUM`/`AVG`/`COUNT`/`GROUP BY` in DuckDB and monthly `YYYY-MM` grouping in Pandas based on detected column types. |
| **Data filtering, search, sort** | Pandas | `get_data_preview()` in `analytics.py` | Filters exact column matches, searches substring across all columns, and calls `sort_values()`. |
| **Pagination** | Pandas + FastAPI `Query` | `working.iloc[start:end]` in `analytics.py` | Slices only 15–100 rows for the requested page so the browser never freezes. |
| **Chart generation** | DuckDB + Recharts (`3.11.3`) | `generate_chart_data()` in `charts.py`; `<BarChart>`, `<LineChart>`, `<PieChart>`, `<ScatterChart>` in `ChartStudio.tsx` | Backend validates column types and aggregates via DuckDB SQL; frontend draws responsive SVG charts with Recharts. |
| **Anomaly detection** | Pandas | `detect_iqr_anomalies()` in `anomaly.py` | Uses `quantile(0.25)` (`Q1`) and `quantile(0.75)` (`Q3`) to flag values outside `[Q1 - 1.5*IQR, Q3 + 1.5*IQR]`. |
| **Session management** | FastAPI `Header` + `localStorage` | `_require_session()` in `datasets.py`; `getSessionId()` in `api.ts` | Browser generates a random `X-Session-ID` once; backend keeps each session's datasets separate. |
| **Frontend-backend communication** | REST JSON + `fetch` + Pydantic (`2.10.6`) | `apiFetch()` in `api.ts`; `BaseModel` schemas in `models.py` | React sends HTTP requests; FastAPI validates inputs/outputs with Pydantic and returns JSON. |
| **Liquid Glass UI** | React (`19.3.1`) + TypeScript + Tailwind CSS (`4.3.5`) + Lucide React (`1.93.0`) | `GlassPanel.tsx`, `index.css`, `ocean-waves.svg`, `queryon-logo.svg` | Uses CSS `backdrop-filter: blur(...)` over a fixed ocean wave SVG wallpaper with crisp Lucide icons. |
| **Testing** | Pytest (`8.3.4`) + HTTPX (`0.28.1`) | `TestClient(app)` in `test_phase1.py` | Simulates real HTTP uploads, queries, and error cases against FastAPI without needing a live browser. |

---

## 3. Complete Architecture

```mermaid
flowchart LR
    U["User"] --> B["Browser (React + Recharts UI)"]
    B -->|"HTTP / JSON / FormData + X-Session-ID"| API["FastAPI Backend (main.py + datasets.py)"]
    API --> V["CSV Validator (Pandas)"]
    API --> S["Session Store (RAM + data/uploads/)"]
    API --> P["Profiler (Pandas)"]
    API --> A["Analytics & Preview (DuckDB + Pandas)"]
    API --> C["Chart Generator (DuckDB + Pandas)"]
    API --> Q["Data Quality & IQR Anomaly (Pandas)"]
    API -->|"JSON Response"| B
```

- **Why separate frontend and backend?** React handles layout, colors, and clicks; Python handles heavy data math, SQL, and security. They talk only through clean REST endpoints, so either side can be updated or replaced independently.
- **Storage model:** QUERYON currently uses **three** kinds of storage together:
  1. **Disk file storage (`data/uploads/<session_id>/`):** Stores the raw uploaded CSV files on `D:`.
  2. **In-memory Python store (`SessionStore`):** Keeps active DataFrames and profiles in RAM for fast access. *(If the backend restarts, RAM resets.)*
  3. **In-memory per-query DuckDB (`duckdb.connect(":memory:")`):** Created fresh for each analytical/chart query, registers only that user's DataFrame, runs SQL, and closes immediately. There is **no persistent database** in Phase 1.

---

## 4. Complete CSV Upload Journey (Step by Step)

Suppose you upload `sales.csv`:
```csv
Product,Region,Revenue
Laptop,South,50000
Phone,North,20000
Laptop,South,40000
Phone,West,15000
```

1. **Browser receives file:** You drop `sales.csv` onto the dropzone or pick it via `<input type="file">` in `UploadWorkspace.tsx`. The browser gives React a `FileList` object.
2. **React handles event:** `handleFiles()` converts `FileList` to a `File[]` array and calls `uploadCsvFiles(files, onProgress)` in `frontend/src/services/api.ts`.
3. **Packing into `FormData`:** `FormData` is a browser container for sending files + key-value pairs. We append each file under the key `"files"`.
4. **HTTP Request:** Browser sends `POST http://127.0.0.1:8000/api/datasets/upload` carrying the `X-Session-ID` header and the `FormData` body.
5. **FastAPI receives it:** `upload_csv_files()` in `backend/app/routes/datasets.py` reads the raw bytes (`await file.read()`).
6. **Validation (`csv_validator.py`):** `validate_and_parse_csv()` checks `.csv` extension, size <=10 MB, no null bytes, decodes text (`utf-8-sig`/`utf-8`/`latin-1`), and uses `csv.reader` on line 1 to confirm `["Product", "Region", "Revenue"]` has no blank or duplicate names.
7. **Text -> Pandas DataFrame:** `pd.read_csv(io.StringIO(text))` turns the CSV string into a 4-row, 3-column DataFrame.
8. **Type detection (`profiler.py`):** `profile_dataframe()` classifies `Product` (`categorical`), `Region` (`categorical`), `Revenue` (`numeric`).
9. **Missing values & duplicates:** `df.isna().sum()` finds `0` missing cells; `df.duplicated().sum()` finds `0` duplicate rows.
10. **Storage (`session_store.py`):** `session_store.add_dataset()` saves the raw bytes to `data/uploads/<session_id>/ds_<id>_sales.csv` and stores the DataFrame + `DatasetProfile` in RAM under your `session_id`.
11. **Backend returns JSON:** FastAPI serializes the Pydantic `UploadResponse` into JSON (`200 OK`).
12. **React updates state & requests dashboard:** `App.tsx` sets `activeDatasetId` and switches to `overview`. `useEffect` calls `GET /api/datasets/{id}/dashboard`, `/quality`, and `/anomalies`.
13. **DuckDB calculates analytics (`analytics.py`):** DuckDB opens `:memory:`, runs `con.register("dataset", df)`, executes `SELECT SUM("Revenue"), AVG("Revenue") FROM dataset` -> `(125000, 31250)`, and closes.
14. **React + Recharts render:** `AnalyticsOverview.tsx` displays `Total Revenue: 125,000`, `Avg: 31,250`, and passes category counts into Recharts `<BarChart>` to draw SVG bars.

---

## 5. How Analytics Actually Works (Using the 4-Row Example)

- **Total revenue (`125,000`) & Average revenue (`31,250`):** DuckDB (`analytics.py` -> `build_adaptive_dashboard`): `SELECT SUM("Revenue") AS total_val, AVG("Revenue") AS avg_val FROM dataset WHERE "Revenue" IS NOT NULL`.
- **Revenue by region / product:** DuckDB (`charts.py` -> `generate_chart_data`): `SELECT CAST("Region" AS VARCHAR) AS x, SUM("Revenue") AS y FROM dataset WHERE "Region" IS NOT NULL GROUP BY "Region" ORDER BY y DESC LIMIT ?`.
- **Min (`15,000`) & Max (`50,000`) revenue:** Pandas (`profiler.py`): `non_null.min()` and `non_null.max()`.
- **Number of rows (`4`) & Unique products (`2`):** Pandas (`profiler.py`): `len(df)` and `series.nunique(dropna=True)`.
- **Missing values (`0`) & Duplicate rows (`0`):** Pandas (`profiler.py`): `df.isna().sum().sum()` and `df.duplicated().sum()`.

---

## 6. Pandas vs. DuckDB

- **Pandas:** Python library for in-memory DataFrames (CSV parsing, type profiling, row slicing, quartiles).
- **DuckDB:** Embedded analytical (OLAP) SQL database optimized for column-wise aggregations (`SUM`, `AVG`, `COUNT`, `GROUP BY`).
- **Does DuckDB store data permanently?** No—`duckdb.connect(":memory:")` runs per query and reads the Pandas DataFrame via `con.register("dataset", df)`.
- **Honest note:** In Phase 1 alone, Pandas *could* do these aggregations without DuckDB. We included DuckDB intentionally for **Phase 2**, where natural-language questions compile into parameterized SQL.

---

## 7. How the Dashboard Understands Different CSV Files

QUERYON uses **deterministic heuristics** in `profiler.py` -> `detect_semantic_type()`:
1. **Boolean:** Strictly `{true, false, yes, no}`.
2. **Identifier:** Name matches `id`, `_id`, `phone`, `zip`, `postal`, `code`, or monotonic integer key.
3. **Numeric:** `int`/`float` not caught above.
4. **Datetime:** >=80% strings with `-`, `/`, or `:` that parse via `pd.to_datetime`.
5. **Categorical:** Everything else.

- **Adaptive behavior:** With a date column (`sales_data.csv`), Overview shows a **Monthly Trend Line Chart**. Without a date column (`student_performance.csv`), it shows a **Category Distribution Bar Chart**.
- **Limitation:** Currency-formatted text (`$1,200`) is classified as `categorical`, and numeric IDs with non-standard names (e.g., `account_ref`) could be treated as `numeric`.

---

## 8. How Chart Generation Works

Every chart change sends `POST /api/datasets/{id}/chart` to `charts.py` -> `generate_chart_data()`. **The frontend never calculates chart numbers.**
- **Bar:** Categorical/datetime X + numeric Y (or `count`), capped at 25 categories.
- **Line:** Requires `datetime` or `numeric` X (rejects unordered text with HTTP `400`); dates sorted `YYYY-MM`.
- **Pie:** Categorical X + non-negative Y (rejects negative values with HTTP `400`).
- **Scatter:** Two `numeric` columns, sampled at 500 points max with disclosure.

---

## 9. Anomaly Detection & Data Quality

- **Data Quality (`data_quality.py`):** Reports missing counts/%, exact duplicate rows, constant columns, mixed text/number columns, and outlier counts—without modifying original CSV rows.
- **IQR Anomaly Detection (`anomaly.py`):** Statistical **1.5× Interquartile Range** rule: `Q1` (25th percentile), `Q3` (75th percentile), `IQR = Q3 - Q1`, `Lower = Q1 - 1.5*IQR`, `Upper = Q3 + 1.5*IQR`.
- **Why IQR over Isolation Forest / DBSCAN?** Fast, deterministic, zero training, and gives exact human-readable bounds.
- **Limitations:** Global univariate IQR misses seasonal/group-specific anomalies and can flag valid large values; columns with `< 4` rows or `IQR == 0` are skipped.

---

## 10. Frontend Development Concepts in QUERYON

- **React Components:** Reusable UI blocks (`KPICard.tsx`, `GlassPanel.tsx`).
- **Props:** Read-only inputs passed from parent to child (`profile={activeProfile}`).
- **State (`useState`) & Hooks (`useEffect`):** Local mutable state and lifecycle data fetching.
- **TypeScript (`types/api.ts`):** Compile-time API contracts matching Pydantic schemas.
- **Tailwind CSS v4, `fetch`/`XMLHttpRequest`, JSON, Recharts, `backdrop-filter` Glassmorphism:** Utility styling, REST calls with `X-Session-ID` and upload progress, SVG charts, and translucent frosted glass over `ocean-waves.svg`.

---

## 11. Backend Development Concepts in QUERYON

- **FastAPI, Endpoints (`GET`/`POST`/`DELETE`), Pydantic, CORS, `X-Session-ID`, `pathlib`, Custom Exceptions (`CSVValidationError`, `ChartValidationError`), Modular Services, `env.ps1`, Pytest (`TestClient`).**

---

## 12. QUERYON vs. Power BI and Other Tools

- **Today (Phase 1):** Power BI/Tableau have 100+ connectors, DAX, and enterprise publishing; Excel is best for manual cell editing; Jupyter+Pandas gives code flexibility. QUERYON is lightweight, zero-install, and pairs instant adaptive profiling with transparent IQR anomaly bounds.
- **After All Planned Phases *(Future)*:** Deterministic-first NL planning + DuckDB SQL + LLM fallback + evidence drawer + cost tracker will differentiate QUERYON as a verifiable, cost-optimized hybrid AI analyst.

---

## 13. Important Engineering Decisions & Honest Weaknesses

- **Strengths:** Analytics before AI, deterministic math, raw CSV preservation, strict upload validation, session isolation.
- **Weaknesses:** In-memory `SessionStore` resets on server restart; `X-Session-ID` is client-supplied; comma-only CSVs; live browser visual verification pending Chrome remote debugging.

---

## 14. 20 Interview Questions & Beginner-Friendly Answers (Phase 1)

1. **Why did you build QUERYON?** Let users explore CSVs with trustworthy, verifiable calculations (Python/DuckDB) instead of manual SQL or error-prone LLM math. *(Keywords: Deterministic analytics, FastAPI, React)* — *Follow-up: What will Phase 2 add?*
2. **What happens when a CSV is uploaded?** React sends `FormData` + `X-Session-ID` to `POST /api/datasets/upload`; FastAPI validates size/headers, parses with Pandas, profiles types, stores in `SessionStore`, and returns JSON. *(Keywords: `FormData`, `csv.reader`, `pd.read_csv`)* — *Follow-up: Why check headers before Pandas?*
3. **Why FastAPI?** Fast, typed with Pydantic for automatic validation, and native Python integration with Pandas/DuckDB. *(Keywords: ASGI, Pydantic, OpenAPI)* — *Follow-up: How does Pydantic handle bad requests?*
4. **Why Pandas and DuckDB?** Pandas handles CSV parsing, profiling, and quartiles; DuckDB runs fast in-memory SQL aggregations and prepares the SQL engine for Phase 2. *(Keywords: DataFrame, OLAP, zero-copy registration)* — *Follow-up: Could Phase 1 work without DuckDB?*
5. **How do you detect anomalies?** 1.5× IQR on eligible numeric columns (excluding IDs and constant columns), flagging values outside `[Q1 - 1.5*IQR, Q3 + 1.5*IQR]`. *(Keywords: Quartiles, IQR, outliers)* — *Follow-up: When does IQR fail?*
6. **How do you generate dashboards dynamically?** `profiler.py` detects semantic types and `analytics.py` adapts KPIs, category bars, and monthly trends (skipping trends if no date column exists). *(Keywords: Schema-adaptive, heuristics)* — *Follow-up: What happens with no date column?*
7. **How do you handle different dataset structures?** Zero hardcoded column names; types and metrics are discovered dynamically on upload. *(Keywords: Semantic types, dynamic profiling)* — *Follow-up: How can heuristics misclassify?*
8. **How do you prevent invalid uploads?** Rejects non-`.csv`, >10 MB, >100k rows, null bytes, empty files, and blank/duplicate headers. *(Keywords: Input validation, `CSVValidationError`)* — *Follow-up: Why not let Pandas rename duplicates?*
9. **How do you isolate users' datasets?** `X-Session-ID` header from `localStorage` namespaces both RAM and `data/uploads/<session_id>/`. *(Keywords: Session isolation, `threading.Lock`)* — *Follow-up: Is this production auth?*
10. **How is QUERYON different from Power BI?** Power BI is an enterprise BI suite; QUERYON is a lightweight web workspace focused on instant CSV profiling, IQR bounds, and upcoming verifiable NL querying. *(Keywords: Scope, MVP, verifiability)* — *Follow-up: Where is Power BI better?*
11. **What are the current limitations?** RAM session resets on restart, 10 MB / 100k row cap, comma-only CSVs, no NL chat yet. *(Keywords: Single-process, Phase 1 scope)* — *Follow-up: How would you add persistence?*
12. **Where is AI used right now?** Nowhere yet—Phase 1 uses zero LLM calls by design. *(Keywords: Deterministic baseline)* — *Follow-up: Why not start with an LLM wrapper?*
13. **Why exclude ID columns from numeric stats?** Averaging IDs or flagging zip codes as outliers is meaningless. *(Keywords: Identifier detection, semantic types)* — *Follow-up: What if a metric is named `code`?*
14. **How do you prevent SQL injection in DuckDB?** Column names are allowlisted and double-quote escaped (`_quote_ident`); values use `?` bound parameters. *(Keywords: Parameterized queries, allowlisting)* — *Follow-up: Why not f-strings for values?*
15. **How do you ensure chart compatibility?** `charts.py` rejects Line charts on text, Pie charts on negative values, and Scatter on non-numeric columns. *(Keywords: Axis validation, `ChartValidationError`)* — *Follow-up: How do you handle 10k scatter points?*
16. **Why paginate Data Explorer on the server?** Rendering 100k DOM rows freezes the browser; server-side slicing sends 15–100 rows. *(Keywords: Server-side pagination, `iloc`)* — *Follow-up: How does search interact with pagination?*
17. **What is CORS?** Cross-Origin Resource Sharing lets React (`:5173`) call FastAPI (`:8000`) in the browser. *(Keywords: Same-origin policy, `CORSMiddleware`)* — *Follow-up: What happens in production?*
18. **How does Liquid Glass stay readable?** `backdrop-filter: blur()` on containers only; higher-opacity frosted pearl (`0.54`) with `#102D38` dark text for tables/KPIs. *(Keywords: `backdrop-filter`, contrast)* — *Follow-up: Why not `opacity: 0.5` on the card?*
19. **How did you test correctness?** 3 sample CSVs with manually verified totals and outliers asserted in 13 `pytest` cases. *(Keywords: Known-answer fixtures, `TestClient`)* — *Follow-up: What is untested?*
20. **How is Phase 1 ready for Phase 2?** Modular `SessionStore`, `DatasetProfile`, DuckDB execution, and `charts.py` are ready for a structured query compiler. *(Keywords: Modular services, LLM-free routing)* — *Follow-up: How will you prevent LLM hallucinations?*


---

# PHASE 2 — Hybrid NLP, LLM & Analytical Query Engine

> **Phase 2 Summary:** Adds natural-language querying using a **deterministic-first** NLP engine (0 LLM calls for common analytical questions) with an **OpenAI-compatible structured tool-calling LLM fallback** for complex phrasing. All calculations still run in DuckDB and Pandas.

---

## A. Feature and Technology Mapping

| Feature | Library / Technology | Important Function | How It Works | Why We Use It |
|---|---|---|---|---|
| **Question normalization** | Python `re` | `normalize_question()` (`normalizer.py`) | Cleans whitespace/punctuation, preserves quoted strings, turns number words (`"five"`) into digits (`5`). | Lightweight, zero external NLP model overhead. |
| **Intelligent column matching** | `rapidfuzz` (`3.12.2`) + `re` | `match_column_phrase()` (`column_matcher.py`) | Checks exact -> normalized -> word overlap -> synonyms -> RapidFuzz `WRatio`/`token_sort_ratio` (`>= 78.0`). | Handles typos (`revnue` -> `revenue`) and flags ambiguity (`gross_revenue` vs `net_revenue`). |
| **Intent & rule planning** | Python `re` + heuristics | `parse_deterministic_intent()` (`intent_parser.py`) | Maps phrases ("top 5", "monthly trend", "missing values", "anomalies") to a `QueryPlan`. | Answers standard questions in ~5–38 ms with 0 LLM cost. |
| **Shared query plan & validation** | `pydantic` (`2.10.6`) | `QueryPlan`, `validate_query_plan()` (`query_plan.py`, `query_validator.py`) | Enforces allowed aggregations, column existence, numeric-only `SUM`/`AVG`, and chart compatibility. | Same safety gate protects both deterministic and LLM plans. |
| **Safe SQL compilation** | Python string templates + DuckDB params | `compile_plan_to_sql()` (`sql_builder.py`) | Quotes allowlisted column names (`"region"`) and binds filter/limit values with `?`. | Prevents SQL injection and arbitrary code execution. |
| **Execution & answer templates** | DuckDB (`1.2.1`) + Pandas | `execute_query_plan()`, `build_natural_answer()` (`query_executor.py`, `answer_builder.py`) | Runs SQL in `:memory:` DuckDB or delegates to Phase 1 services; formats factual answers. | Guarantees 100% real calculated numbers. |
| **LLM fallback & tool calling** | Official `openai` SDK (`1.66.3`) | `OpenAILLMPlanner.plan_query()` (`llm_provider.py`) | Sends **schema-only** prompt + `submit_query_plan` tool schema (`max_tokens=350`, `timeout=15s`). | Handles complex phrasings without sending raw CSV rows. |
| **Usage & cost tracking** | Python `threading.Lock` | `LLMUsageTracker` (`router.py`) | Counts deterministic vs. LLM queries, API calls, tokens, and `llm_free_rate_pct`. | Proves cost optimization with real numbers. |
| **Assistant UI** | React + Recharts + Lucide | `AssistantPanel.tsx` + quick dock (`App.tsx`) | Shows route badge, starter questions, clarification chips, tables, charts, and copyable SQL. | Makes every answer transparent and auditable. |

---

## B. Complete User Query Journey

Suppose a user asks: **"Which region generated the highest revenue?"**

1. **User enters question:** Types it in `AssistantPanel.tsx` (or the floating dock in `App.tsx`).
2. **React sends HTTP POST:** `queryDataset(datasetId, question)` in `frontend/src/services/api.ts` sends `POST /api/datasets/{id}/query` with `X-Session-ID`.
3. **Backend locates dataset:** `query_dataset_nl()` in `routes/datasets.py` fetches `(df, profile)` from `SessionStore`.
4. **Normalization (`normalizer.py`):** `normalize_question()` outputs `cleaned: "which region generated the highest revenue"`, `tokens: ["which", "region", "generated", "the", "highest", "revenue"]`.
5. **Intent & Column Matching (`intent_parser.py` + `column_matcher.py`):**
   - `"highest"` triggers `is_top_or_bottom = True` with `limit = 1`, `direction = "desc"`.
   - `find_columns_in_question` matches `"revenue"` (`numeric`) and `"region"` (`categorical`).
6. **Query Plan Created (`QueryPlan`):**
   ```json
   {
     "analysis_type": "top_n",
     "metric": "revenue",
     "aggregation": "sum",
     "group_by": ["region"],
     "sort": { "field": "aggregated_value", "direction": "desc" },
     "limit": 1
   }
   ```
7. **Pydantic Validation (`query_validator.py`):** Confirms `"revenue"` is `numeric` and `"region"` exists in `profile.columns`.
8. **SQL Generation (`sql_builder.py`):**
   - SQL: `SELECT "region", SUM("revenue") AS aggregated_value FROM dataset WHERE "revenue" IS NOT NULL AND "region" IS NOT NULL GROUP BY "region" ORDER BY aggregated_value DESC LIMIT ?`
   - Params: `[1]`
9. **DuckDB Execution (`query_executor.py`):** Registers `df` in `:memory:` DuckDB and returns `[{"region": "North", "aggregated_value": 47100.0}]`.
10. **Answer Generation (`answer_builder.py`):** `"North has the highest sum of revenue: 47,100."`
11. **Frontend Displays Result:** `AssistantPanel.tsx` renders the `Deterministic Analysis` badge, answer text, table, and expandable SQL + bound parameters.

---

## C. Traditional NLP Concepts

- **NLP (Natural Language Processing):** Teaching software to understand human text.
- **Tokenization:** Splitting a sentence into words/tokens (`"top 5 customers"` -> `["top", "5", "customers"]`).
- **Regular Expressions (`re`):** Pattern-matching rules (e.g., catching `"top 5"` or `"where region = North"`).
- **Intent Recognition:** Identifying *what* the user wants (`sum`, `top_n`, `trend`, `anomalies`).
- **Synonym Mapping:** Mapping business words (`"sales"`, `"turnover"`) to real column names (`"revenue"`).
- **Fuzzy Matching (`RapidFuzz`):** Measuring character similarity between `"revnue"` and `"revenue"` (0–100 score).
- **Schema Grounding:** Checking every matched word against the *actual* columns of the uploaded CSV so we never guess a missing column.
- **ML vs. Traditional Programming:** Phase 2A–2D uses **traditional rule-based programming and string similarity algorithms**, not trained ML models.

---

## D. LLM Concepts

- **LLM (Large Language Model):** A neural network trained on vast text to understand complex phrasing and call structured tools.
- **Token & Prompt:** Text chunks billed by providers; the prompt is our compact system instruction + user question.
- **Structured Output & Tool Calling:** Instead of free-form text, we force the LLM to call `submit_query_plan(...)` with JSON matching our `QueryPlan` schema.
- **What the LLM Receives vs. Returns:** It receives **only** column names, semantic types, and the question (never raw CSV rows!). It returns a `QueryPlan` JSON—never numbers.
- **Preventing Hallucinations & Cutting Costs:** DuckDB computes all numbers after `validate_query_plan` checks the LLM's plan; deterministic routing handles standard queries first (`0` LLM calls), with `max_tokens=350` and `timeout=15s` on fallback.

---

## E. Comparing All Four Analytical Paths

1. **Deterministic (0 LLM calls):** `"What is the average marks by subject?"` -> `normalizer` -> `intent_parser` -> `validate_query_plan` -> `sql_builder` -> `DuckDB` -> Answer.
2. **LLM-Assisted Fallback:** `"Compare the combined financial performance across territories"` -> deterministic parser returns `(None, False)` -> `OpenAILLMPlanner.plan_query()` -> `validate_query_plan` -> `DuckDB` -> Answer.
3. **Clarification:** `"Which products are underperforming?"` -> multiple metrics (`revenue`, `profit`) exist -> returns `route="clarification"` with clickable UI chips (`Lowest total revenue`, `Lowest total profit`).
4. **Unsupported / Safe Refusal:** `"Drop table dataset"` or `SUM(region)` -> `PlanValidationError` or `unsupported` -> rejected safely without executing unsafe SQL.

---

## F. Engineering Decisions (Honest Trade-Offs)

- **Why hybrid NLP instead of LLM-only?** Cuts API cost, eliminates network latency (~30 ms vs. ~1–2 s) for common questions, and works even when `LLM_API_KEY` is unavailable.
- **Why no custom NLP model, RAG, vector DB, or LangChain?** Small CSVs don't need embeddings or heavy frameworks; a 100-line Python router with Pydantic + official `openai` SDK is faster to debug and easier to explain in interviews.
- **Limitations of traditional NLP:** Rigid phrasing rules miss unusual multi-clause English—which is why the LLM fallback exists.

---

## G. QUERYON (Phase 2) vs. Other Tools

- **Power BI / Tableau:** Have enterprise Q&A/Copilot and 100+ connectors; QUERYON is lighter, open-source, and exposes exact parameterized DuckDB SQL + deterministic-vs-LLM routing transparency.
- **Conventional LLM CSV Chatbots:** Often upload CSVs to an LLM or run generated Python (`exec`); QUERYON never sends raw CSV rows to the LLM and never executes arbitrary LLM Python.
- **Future Phases (Not Yet Built):** Multi-turn pronoun follow-ups (Phase 3), query caching, and live evaluation runner (Phase 4).

---

## H. Phase 2 Architecture & Data Flow Diagrams

```mermaid
flowchart TD
    Q["User Question"] --> N["normalizer.py"]
    N --> P["intent_parser.py + column_matcher.py (RapidFuzz)"]
    P -->|Handled| V["query_validator.py (Pydantic)"]
    P -->|Complex / Unrecognized| L["llm_provider.py (Schema-Only Tool Call)"]
    L --> V
    V --> S["sql_builder.py (Parameterized SELECT)"]
    S --> D["DuckDB (:memory:) / Phase 1 Services"]
    D --> A["answer_builder.py -> JSON + SQL + Chart"]
```

---

## I. 20 Phase 2 Interview Questions & Answers

1. **What makes QUERYON a "hybrid" NLP system?** It runs deterministic rules + RapidFuzz first (0 LLM calls) and calls an LLM only when deterministic parsing cannot understand the question. *(Keywords: Hybrid NLP, deterministic-first, cost optimization)*
2. **Why not send the whole CSV to the LLM?** Cost, token limits, privacy, and hallucination risk; sending only column names and types keeps prompts tiny and safe. *(Keywords: Schema grounding, data privacy)*
3. **How do you stop the LLM from inventing numbers?** The LLM only outputs a `QueryPlan` (columns + aggregation); DuckDB calculates the actual numbers. *(Keywords: Separation of planning and execution)*
4. **What is RapidFuzz and how do you use it?** A fast string-similarity library used in `column_matcher.py` to match typos like `revnue` to `revenue` above a `78.0` threshold. *(Keywords: Fuzzy matching, `token_sort_ratio`, threshold)*
5. **How do you handle ambiguous columns like `gross_revenue` vs `net_revenue`?** If two columns score within `AMBIGUITY_GAP` (8 points) or both contain the matched word, QUERYON returns `clarification` chips instead of guessing. *(Keywords: Ambiguity detection, clarification)*
6. **How does `sql_builder.py` prevent SQL injection?** Column names are allowlisted against `DatasetProfile` and double-quote escaped, while filter/limit values are bound as `?` parameters. *(Keywords: Parameterized SQL, allowlisting)*
7. **Why use the same `QueryPlan` Pydantic model for both rules and the LLM?** One validator (`validate_query_plan`) enforces security and type rules regardless of whether a rule or an LLM created the plan. *(Keywords: Single source of truth, Pydantic)*
8. **What happens if the LLM tries to `SUM` a text column?** `validate_query_plan` raises `PlanValidationError` because `sum`/`avg`/`median` require `semantic_type == "numeric"`. *(Keywords: Semantic validation)*
9. **What happens if `LLM_API_KEY` is missing or the API is down?** `OpenAILLMPlanner` raises `LLMUnavailableError`; deterministic queries keep working normally and fallback queries show a clear unavailability message. *(Keywords: Graceful degradation)*
10. **Why did you avoid LangChain and vector databases?** Structured CSV queries are exact SQL aggregations, not document similarity search; direct SDK + Pydantic is simpler and faster. *(Keywords: KISS principle, no over-engineering)*
11. **What is tool calling in an LLM API?** Giving the model a JSON function schema (`submit_query_plan`) so it returns structured arguments instead of prose. *(Keywords: Tool calling, structured output)*
12. **How do you measure LLM cost savings?** `LLMUsageTracker` counts deterministic vs. LLM queries and computes `llm_free_rate_pct = (deterministic / total) * 100`. *(Keywords: LLM-free rate, observability)*
13. **How does QUERYON answer "Show monthly sales trends"?** `intent_parser.py` detects `"monthly"`/`"trends"` + date column, compiles `STRFTIME(TRY_CAST(...), '%Y-%m')` in DuckDB, and attaches a `line` chart. *(Keywords: Time bucketing, Recharts)*
14. **How do you handle `"Which products are underperforming?"`?** Since "underperforming" is subjective when both `revenue` and `profit` exist, it asks the user to pick the metric via clarification chips. *(Keywords: Subjective metric clarification)*
15. **How are Phase 1 features reused in Phase 2?** Questions about `"anomalies"`, `"missing values"`, `"duplicates"`, or `"summarize"` delegate directly to Phase 1's `detect_iqr_anomalies`, `evaluate_data_quality`, and `build_adaptive_dashboard`. *(Keywords: Code reuse, modularity)*
16. **How did you test LLM fallback without spending API credits?** Using a `MockLLMProvider` implementing `LLMPlannerProtocol` alongside `UnavailableProvider` in `test_phase2.py`—and clearly distinguishing mocked vs. live tests. *(Keywords: Dependency injection, test double)*
17. **What does the frontend show for answer trust?** A route badge (`Deterministic Analysis` vs `LLM-Assisted Analysis`), data quality warnings, result table, and copyable DuckDB SQL + bound parameters. *(Keywords: Transparency, auditability)*
18. **What are the current limitations of Phase 2?** No multi-turn pronoun resolution yet (e.g., `"What about its monthly trend?"` is Phase 3), and live LLM calls require a user-supplied `.env` key. *(Keywords: Phase 3 scope)*
19. **How do you protect against prompt injection inside CSV data?** Only schema names/types go to the LLM—never cell values—and user text is never interpolated into SQL. *(Keywords: Untrusted input, schema-only grounding)*
20. **What is next in Phase 3?** Adding bounded session conversation context, follow-up resolution, and grounded AI business insight summaries. *(Keywords: Session context, Phase 3)*


---

# PHASE 3 — Conversational Intelligence & Grounded AI Reasoning

> **Phase 3 Summary:** Adds SQLite-persisted multi-chat workspaces, structured conversational memory (`it`, `that`, comparisons, chart switches), automated statistical insights, grounded entity diagnostics, enhanced IQR anomaly explanations, "How this was calculated" provenance, Local/Smart/Deep analysis modes, and a bounded multi-tool workflow engine.

---

## A. Feature and Technology Mapping

| Feature | Library / Technology | Important Function | How It Works | Why We Use It |
|---|---|---|---|---|
| **Multi-chat workspaces** | Python `sqlite3` (`data/db/queryon.db`) | `ChatStore` (`chat_store.py`), `routes/chats.py` | Stores session-owned chats (`chat_id`, `dataset_id`, `messages`, `analytical_context`) in SQLite. | Persists chats without PostgreSQL or Redis. |
| **Structured conversation memory** | Pydantic `AnalyticalContext` + `re` | `resolve_follow_up()`, `update_context_from_result()` (`context_resolver.py`) | Saves last plan/metric/top entity and resolves `"its monthly trend"`, `"compare it with X"`, `"as a bar chart"`, `"only for 2025"`. | Avoids sending full chat history to an LLM. |
| **Automated business insights** | DuckDB + Pandas | `generate_dataset_insights()` (`services/insights.py`) | Computes top/bottom groups, % share, concentration, monthly change, missingness, and outlier summary. | Delivers immediate conclusions backed by real math. |
| **Grounded entity diagnostics** | DuckDB + Pandas + optional LLM | `diagnose_entity_performance()` (`services/insights.py`) | Compares entity averages/totals/margins against dataset averages and explicitly notes non-causal limits. | Prevents inventing unverified causes like "poor marketing". |
| **Anomaly explanations** | Pandas IQR | `detect_iqr_anomalies()` (`services/anomaly.py`) | Adds `excess_amount`, `excess_pct`, `implication`, and `limitation` to every flagged outlier. | Explains *how far* outside bounds a record fell and what it means. |
| **Analysis modes & workflows** | Python bounded orchestrator | `run_controlled_workflow()` (`agent_workflow.py`) | Supports `local` (0 LLM), `smart` (hybrid), and `deep` (<=4 validated tools + visible tool trace). | Balances zero-cost speed with multi-step deep audits. |
| **Explainable provenance UI** | React + Lucide | `AssistantPanel.tsx` | Expandable "How this was calculated" panel showing dataset, scope, columns, filters, SQL, timing, and CSV export. | Builds user trust and reproducibility. |

---

## B. Complete Phase 3 User Journeys

### Journey 1: Resolving Contextual Follow-Ups
1. **User asks:** *"Which region generated the highest revenue?"* -> `North` (`47,100`). `update_context_from_result()` stores `last_top_entity="North"`, `last_top_group_column="region"`, `last_metric="revenue"`.
2. **User follows up:** *"Show its monthly trend"* -> `resolve_follow_up()` detects `"its"` + `"monthly trend"`, builds a `trend` `QueryPlan` with `filters=[region = 'North']`, compiles parameterized DuckDB SQL, and renders a Recharts line chart.
3. **User follows up:** *"Compare it with South"* -> `resolve_follow_up()` builds `filters=[region IN ('North', 'South')]` and renders a 2-bar comparison chart.
4. **Dataset switch:** Attaching a new dataset calls `set_chat_dataset()`, resetting `analytical_context_json = '{}'` so old filters never leak.

### Journey 2: Controlled Multi-Step Workflow (`Deep` Mode)
1. **User asks:** *"Run dataset health check"* in `Deep` mode.
2. `router.py` invokes `run_controlled_workflow()` (`agent_workflow.py`).
3. It executes `get_dataset_summary` -> `get_data_quality` -> `detect_anomalies` (bounded by `MAX_TOOL_EXECUTIONS = 4`).
4. `AssistantPanel.tsx` displays the exact `Executed Tools:` badges alongside calculated findings and limitations.

---

## C. Phase 3 Architecture Diagrams

```mermaid
flowchart TD
    Q["User Question + mode + chat_id"] --> CS["SQLite ChatStore (Load AnalyticalContext)"]
    CS --> M{"mode == 'deep' or Workflow?"}
    M -->|Yes| WF["agent_workflow.py (<=4 Validated Tools)"]
    M -->|No| CR["context_resolver.py (Follow-up?)"]
    CR -->|Yes| EX["validate + DuckDB Execute"]
    CR -->|No| DET["Phase 2 Deterministic NLP"]
    DET -->|No + mode != 'local'| LLM["OpenAILLMPlanner (Schema-Only)"]
    WF --> SAVE["Save Messages + Updated Context to SQLite"]
    EX --> SAVE
    LLM --> SAVE
```

---

## D. Phase 3 Technical Concepts

- **Structured Conversation Memory:** Storing compact JSON metadata (`last_metric`, `last_top_entity`, `last_plan`) instead of sending long chat transcripts saves tokens and keeps follow-ups deterministic.
- **Query-Plan Inheritance:** Cloning `last_plan` and modifying only `chart_type` or `filters` ensures `"Display that as a pie chart"` runs exact SQL without re-guessing columns.
- **Grounded Generation:** Computing numbers in DuckDB/Pandas *before* optional LLM narration ensures the LLM interprets facts rather than inventing statistics.
- **Controlled Agentic Workflow:** A bounded tool-execution loop (`MAX_TOOL_EXECUTIONS = 4`) with explicit schema validation and visible tool traces—not an unconstrained autonomous agent.
- **SQLite Persistence:** `sqlite3` stores chat metadata and history in `data/db/queryon.db` while DuckDB remains the in-memory SQL analytics engine.

---

## E. Phase 3 Comparison vs. Existing Tools

- **Power BI / Tableau:** Offer enterprise semantic models and cross-filtering; QUERYON focuses on conversational multi-chat CSV workspaces with transparent provenance, SQLite chat isolation, and explicit `Local / Smart / Deep` cost controls.
- **Standard LLM Chatbots:** Often lose track of filters or hallucinate explanations; QUERYON resets context cleanly per dataset and restricts diagnostics to observed metrics.

---

## F. 15 Phase 3 Interview Questions & Answers

1. **Why use SQLite for chats and DuckDB for queries?** SQLite is built for small row-based metadata/history persistence on disk; DuckDB is optimized for fast in-memory column aggregations over DataFrames. *(Keywords: OLTP vs OLAP, separation of concerns)*
2. **How does `"Show its monthly trend"` know what `"its"` means?** `AnalyticalContext` stores `last_top_entity="North"` and `last_top_group_column="region"`; `resolve_follow_up()` turns `"its"` into `WHERE region = 'North'`. *(Keywords: Pronoun resolution, structured memory)*
3. **What happens if the user asks `"Show its monthly trend"` with no prior question?** `resolve_follow_up()` returns `route="clarification"` instead of guessing. *(Keywords: Ambiguity handling)*
4. **How do you prevent filters from leaking across datasets?** Switching datasets on a chat resets `analytical_context_json = '{}'`, and `AnalyticalContext.from_dict()` verifies `ctx.dataset_id == active_dataset_id`. *(Keywords: Context isolation)*
5. **What is the difference between `Local`, `Smart`, and `Deep` modes?** `Local` enforces 0 LLM calls; `Smart` uses deterministic NLP first with LLM fallback; `Deep` runs a bounded multi-tool workflow. *(Keywords: Analysis modes, cost control)*
6. **How does QUERYON answer `"Why is Mouse underperforming?"` safely?** `diagnose_entity_performance()` computes entity averages/totals/margins vs. dataset averages and explicitly notes that external causes (like marketing) are not in the CSV. *(Keywords: Grounded reasoning, causal discipline)*
7. **How did you improve IQR anomaly explanations in Phase 3?** Every outlier now includes `excess_amount`, `excess_pct` beyond the bound, plain-English `implication`, and `limitation`. *(Keywords: Explainable statistics)*
8. **What is shown in `"How this was calculated"`?** Source dataset, scope, columns used, filters, aggregation, grouping, SQL + bound parameters, route, LLM calls, and execution time—never private chain-of-thought. *(Keywords: Provenance, auditability)*
9. **How do you bound your agentic workflow so it doesn't loop forever?** `MAX_TOOL_EXECUTIONS = 4` caps tool steps, and `OpenAILLMPlanner` has `timeout=15s` and `max_tokens=350`. *(Keywords: Bounded workflow, guardrails)*
10. **What happens if a user opens an old chat whose dataset was deleted?** `chats.py` annotates `dataset_available: false` so the UI handles it gracefully without crashing. *(Keywords: Graceful degradation)*
11. **How are multiple chats isolated between users?** Every SQLite query filters by `WHERE chat_id = ? AND session_id = ?` using `X-Session-ID`. *(Keywords: Session ownership)*
12. **How do automated insights avoid misleading percentages?** `insights.py` checks `grand_total > 0` and `v0 != 0` before computing shares or % changes. *(Keywords: Zero-denominator guard)*
13. **Why did you avoid LangChain/CrewAI for workflows?** A small Python orchestrator (`agent_workflow.py`) gives full transparency, predictable tool limits, and zero heavy dependencies. *(Keywords: Simplicity, control)*
14. **Can `Local` mode ever secretly call an external API?** No—`router.py` explicitly returns an `unsupported` message before touching `OpenAILLMPlanner` when `mode == "local"`. *(Keywords: Strict mode enforcement)*
15. **What is the limitation of browser `X-Session-ID` persistence?** Clearing `localStorage` creates a new session ID; real multi-device user accounts require authentication (`HOLD` in Phase 4). *(Keywords: Prototype boundary)*


---

# PHASE 4 — Interactive Analytics, Bonus Features & Optimization

> **Phase 4 Summary:** Adds Power BI-style drag-and-drop Chart Studio, stable `_row_id` row selection in Data Explorer, interactive chart cross-filtering, SQLite dashboard pinning, Multi-File DuckDB Join Builder, Non-Destructive Data Cleaning, self-contained HTML/SVG/CSV exports, session-scoped query caching, structured logging, Pearson correlation analysis, and a 30-question NLP evaluation suite.

---

## A. Feature and Technology Mapping

| Feature | Library / Technology | Important Function | How It Works | Why We Use It |
|---|---|---|---|---|
| **Drag-and-drop Chart Studio** | Native HTML5 Drag & Drop + React | `handleDrop()` in `ChartStudio.tsx` | Column pills (`draggable`) drop into X, Y, or Filter zones alongside accessible dropdowns. | Zero extra DnD dependencies. |
| **Selected row analysis** | Pandas `iloc` + backend `_row_id` | `_serialize_rows()`, `_apply_scope_to_dataframe()` | Preserves original 1-based `_row_id` across sorting/pagination and scopes `/query` to selected rows. | Prevents analyzing the wrong rows. |
| **Cross-filtering** | React shared state + DuckDB | `sharedFilter` in `App.tsx`, `AnalyticsOverview.tsx`, `ChartStudio.tsx` | Clicking a category bar/slice applies a filter across views with a removable chip. | Fast interactive drill-down. |
| **Custom dashboard pinning** | SQLite (`pinned_items` table) | `ChatStore.add_pin()`, `routes/pins.py` | Saves pinned answers/charts per session ID in `data/db/queryon.db`. | Lightweight persistence across reloads. |
| **Multi-file DuckDB join** | DuckDB SQL | `join_dataframes()` (`services/joiner.py`), `POST /api/datasets/join` | Runs `INNER`/`LEFT JOIN` over two session DataFrames, warns on duplicate keys, saves new CSV. | Preserves both original CSVs. |
| **Non-destructive cleaning** | Pandas | `apply_cleaning_operations()` (`services/cleaner.py`) | Previews/applies `drop_duplicates`, `strip`, `fillna` mean/median into a new dataset copy. | Never overwrites user raw uploads. |
| **HTML/CSV/SVG exports** | Python HTML template + `XMLSerializer` | `generate_html_report()` (`services/exporter.py`) | Reuses computed KPIs/insights/anomalies into a print-to-PDF HTML report (0 LLM calls). | Auditable offline sharing. |
| **Query caching** | Python `OrderedDict` + `Lock` | `QueryCache` (`nlp/cache.py`) | Keys by `(session_id, dataset_id, version, question, mode, scope)` and invalidates on delete/clean. | Eliminates redundant SQL/LLM calls. |
| **Observability & telemetry** | Python `logging` + `LLMUsageTracker` | `log_event()` (`logging_config.py`), `GET /api/datasets/nlp/usage` | Logs event metadata (never CSV rows or keys) to `data/logs/queryon.log` + UI telemetry panel. | Proves cost optimization & aids debugging. |
| **Correlation analysis** | Pandas `.corr()` | `compute_correlation_matrix()` (`analytics.py`) | Computes Pearson `r` across numeric pairs with explicit non-causation disclaimer. | Highlights linear relationships safely. |

---

## B. Complete Phase 4 User Journeys

1. **Selected Rows Scope:** In `DataExplorer.tsx`, checkboxes track stable `_row_id`s returned by the backend. Clicking `Analyze Selected` switches to `Ask Queryon`, where `POST /api/datasets/{id}/query` slices `df.iloc[valid_idx]` before running DuckDB SQL.
2. **Multi-File Join:** In `UploadWorkspace.tsx`, choosing `orders.csv` + `customers.csv` on `customer_id` calls `POST /api/datasets/join`. DuckDB executes the join, checks duplicate keys, warns on potential row multiplication, and adds the joined dataset to `SessionStore`.
3. **Query Cache Hit:** Asking `"What is the total revenue?"` twice hits `QueryCache` on the second request (`cache_hit=True`), skipping DuckDB re-execution and incrementing `cache_hits` in `LLMUsageTracker`.

---

## C. Phase 4 Architecture Diagram

```mermaid
flowchart LR
    UI["React Interactive Views (DnD, Selection, Cross-Filter, Pins)"] --> API["FastAPI Routes"]
    API --> CACHE["QueryCache (Session + Version Keyed)"]
    CACHE -->|Miss| ENGINE["NLP + DuckDB + Pandas Services"]
    CACHE -->|Hit| RESP["Cached QueryResponse"]
    API --> JOIN["joiner.py (DuckDB JOIN)"]
    API --> CLEAN["cleaner.py (Pandas Copy)"]
    API --> EXP["exporter.py (HTML Report)"]
    API --> LOG["logging_config.py -> data/logs/queryon.log"]
```

---

## D. Phase 4 Technical Concepts

- **Stable Row Identifiers (`_row_id`):** Using original DataFrame indices instead of page row positions prevents selecting the wrong records after sorting or filtering.
- **Cache Invalidation:** Keying cache entries with `dataset_version` and calling `invalidate_dataset()` on clean/delete prevents stale answers.
- **Pearson Correlation (`r`):** Measures linear association from `-1` to `+1` on complete pairs—and never implies causation.
- **Explicit `HOLD` Scope:** Forecasting, genuine semantic search (embeddings), enterprise auth, SSE streaming, and email automation remain `HOLD` so core reliability and submission quality come first.

---

## E. Phase 4 Comparison vs. Existing Tools

- **Power BI / Excel:** Offer far richer DAX measures, power query M scripts, and multi-page canvas layouts; QUERYON implements clean lightweight versions of drag-and-drop charting, cross-filtering, joins, cleaning, and HTML export while keeping verifiable SQL + LLM-free telemetry front and center.

---

## F. 15 Phase 4 Interview Questions & Answers

1. **Why use `_row_id` instead of React array index for row selection?** Sorting or paginating changes array positions; `_row_id` ties back to the exact original DataFrame row. *(Keywords: Stable identifiers, pagination)*
2. **How do you prevent query cache leaks across users or modified data?** Every key includes `session_id` + `dataset_id` + `dataset_version`, and `invalidate_dataset()` clears entries on clean/delete. *(Keywords: Cache isolation, invalidation)*
3. **Why skip the query cache on pronoun follow-ups like `"Show its trend"`?** Follow-ups depend on mutable chat context (`"its"` could mean North in one chat and South in another). *(Keywords: Context-dependent state)*
4. **How does `joiner.py` protect against bad joins?** It validates column existence, checks semantic type compatibility, warns when duplicate keys exist (many-to-many multiplication), and caps output rows. *(Keywords: Join validation, row multiplication)*
5. **Why does Data Cleaning save a new dataset instead of modifying the original?** Preserving raw user uploads guarantees auditability and prevents accidental irreversible data loss. *(Keywords: Immutability, non-destructive cleaning)*
6. **What is inside `data/logs/queryon.log`—and what is intentionally excluded?** Event type, dataset ID, route, duration, and LLM flags are logged; API keys and raw CSV rows are strictly excluded. *(Keywords: Structured logging, privacy)*
7. **Why did you choose native HTML5 Drag & Drop over a heavy library?** Native `draggable`/`onDrop` adds zero bundle weight while keeping accessible select dropdowns as a fallback. *(Keywords: Simplicity, accessibility)*
8. **How does the HTML report avoid extra LLM costs?** `exporter.py` compiles already-computed deterministic dashboard KPIs, insights, quality issues, and IQR outliers into a self-contained print-to-PDF HTML file. *(Keywords: Zero-LLM export)*
9. **What does Pearson `r = 0.85` tell you—and what does it NOT tell you?** Strong positive linear relationship between two numeric columns—NOT that one column caused the other. *(Keywords: Correlation vs causation)*
10. **How did you evaluate Phase 4 NLP performance?** With a 30-question automated benchmark (`test_phase4.py`) across all 3 sample CSVs testing aggregations, typos, filters, workflows, and clarifications. *(Keywords: Evaluation benchmark)*
11. **Why is RapidFuzz NOT labeled "semantic search"?** RapidFuzz compares character spelling similarity (e.g. `revnue` vs `revenue`), not conceptual meaning via embeddings—so genuine semantic search stays marked `HOLD`. *(Keywords: Honest terminology)*
12. **Why did you place Forecasting and Streaming on `HOLD`?** Forecasting requires chronological validation/baselines and streaming adds complexity without improving numeric accuracy, so keeping them `HOLD` protects mandatory deliverables. *(Keywords: Scope control)*
13. **How does switching chart types on an assistant answer work without an LLM?** The answer already holds calculated `{x, y}` series; Recharts simply re-renders the same data as Bar, Line, or Pie. *(Keywords: Client re-visualization)*
14. **How are pinned dashboard widgets stored?** In a `pinned_items` SQLite table in `data/db/queryon.db`, scoped by `session_id`. *(Keywords: SQLite persistence)*
15. **What is your LLM-free rate metric?** `(deterministic_count / total_questions) * 100`, tracked in `LLMUsageTracker` alongside separate `llm_calls` and `cache_hits` counters. *(Keywords: Cost telemetry)*


---

# PHASE 5 — Production Readiness & Final Architecture

> **Phase 5 Summary:** Finalized security verification, full regression & 30-question evaluation testing, honest PDF requirements audit (`docs/FEATURE_AUDIT.md`), production `README.md`, Docker files, and demo video recording script.

---

## A. Final System Architecture Overview

```mermaid
flowchart TB
    Browser["React 19 + TypeScript + Recharts (Ocean Liquid Glass UI)"] -->|REST + X-Session-ID| FastAPI["FastAPI Backend"]
    FastAPI --> Datasets["/api/datasets/* (Upload, Profile, Preview, Charts, Insights, Quality, Anomalies, Join, Clean, Report, Query)"]
    FastAPI --> Chats["/api/chats/* (SQLite Multi-Chat Workspaces)"]
    FastAPI --> Pins["/api/pins/* (SQLite Pinned Dashboard)"]
    Datasets --> Store["SessionStore (RAM + data/uploads/)"]
    Datasets --> Cache["QueryCache (Session + Version)"]
    Datasets --> Router["Hybrid NLP Router (Local / Smart / Deep)"]
    Router --> DuckDB["DuckDB (:memory:) Parameterized SQL"]
    Router --> Pandas["Pandas Profiling / IQR / Cleaning"]
    Chats --> SQLite["SQLite (data/db/queryon.db)"]
    Pins --> SQLite
```

---

## B. Production & Security Checklist (How to Defend It in Interviews)

1. **Zero Arbitrary Code Execution:** Never `eval()` or `exec()` LLM output. Only Pydantic-validated `QueryPlan` objects compile into parameterized DuckDB `SELECT` SQL.
2. **Schema-Only LLM Prompts:** `build_schema_prompt()` sends only column names and semantic types (`revenue (numeric)`), never raw CSV cell rows.
3. **Session Isolation Everywhere:** Datasets, SQLite chats, SQLite pins, and `QueryCache` keys are all scoped by `X-Session-ID`.
4. **Honest Limitations:** Browser `localStorage` session IDs are a demo mechanism (not enterprise auth), RAM `SessionStore` resets on server restart, and live LLM verification requires a user-supplied `.env` key.

---

## C. 10 Final Interview Wrap-Up Questions

1. **Walk me through QUERYON end-to-end in 60 seconds.** User uploads CSVs -> Pandas validates & profiles semantic types -> Adaptive dashboard & Recharts explore data -> Ask Queryon routes questions through deterministic NLP + RapidFuzz + DuckDB SQL first (`0` LLM calls), falling back to schema-only tool calling only when needed, with SQLite chat memory and copyable SQL provenance.
2. **How do you prove QUERYON doesn't hallucinate numbers?** Every numeric result comes from DuckDB SQL or Pandas (`build_adaptive_dashboard`, `detect_iqr_anomalies`, `execute_query_plan`), and the user can inspect the exact executed SQL and parameters.
3. **What was your biggest engineering trade-off for the 2-day deadline?** Deferring Forecasting, Genuine Semantic Search, SSE Streaming, and Auth as `HOLD` so core reliability, testing, and explainability stayed rock-solid.
4. **How do you ensure a 30-question benchmark actually means something?** We explicitly distinguish deterministic, clarification, and mocked-LLM behavior across 3 structurally different CSVs rather than claiming an invented universal accuracy percentage.
5. **If you had 2 more weeks, what would you add first?** Durable dataset storage (Persisting DuckDB/Parquet files alongside SQLite metadata), real user auth, and a live LLM evaluation suite with `.env` keys.
6. **Why Dockerfiles when `env.ps1` uses D: drive?** `env.ps1` keeps local Windows development strictly on `D:`, while `docker-compose.yml` lets any Linux/Mac reviewer spin up QUERYON cleanly.
7. **How does QUERYON handle prompt injection inside a CSV?** CSV cell values are never sent in the LLM system prompt and never interpolated into SQL; filter inputs use `?` parameter binding.
8. **How do you keep UI glassmorphism accessible and readable?** Higher opacity (`0.54`) on tables/KPI panels, `#102D38` high-contrast text, reduced-motion media queries, and `@supports` fallbacks.
9. **What happens if the LLM provider times out?** `OpenAILLMPlanner` enforces a 15-second timeout and 1 retry, raising `LLMUnavailableError` while keeping all deterministic queries and Phase 1 tools fully operational.
10. **What are you most proud of in QUERYON?** Clean separation between deterministic calculation and AI language planning—resulting in fast (~25 ms), auditable, cost-optimized answers wrapped in a cohesive Liquid Glass workspace.

---

# Phase 6 — UX Streamlining, Dataset Intelligence & Real-World Validation

## 1. Plain-English Walkthrough of Every Recent Fix

### A. Why `"What is this report about?"` previously triggered clarification — and how we fixed it
- **What went wrong:** In `backend/app/nlp/context_resolver.py`, the follow-up detector checked for `"this"` inside the sentence and assumed `"What is this report about?"` (`5` tokens) was an unclear follow-up pronoun (`"this"`), while `intent_parser.py` only knew how to build SQL aggregation queries (expecting a numeric column and an aggregation like `SUM` or `AVG`).
- **How we fixed it:**
  1. `context_resolver.py` now checks `"it"`, `"its"`, `"that"`, `"those"`, `"them"` for follow-up references instead of indiscriminately intercepting `"this report"` / `"this dataset"`, and explicitly routes chart references (`"explain this graph"`, `"explain the current chart"`) to `chart_explanation`.
  2. `intent_parser.py` adds dedicated deterministic intents for `dataset_description`, `important_metrics`, `chart_explanation`, `correlation`, `conceptual_help` (including column questions like `"What does workingday mean?"`), `derived_multiply` (`Quantity * UnitPrice`), and `out_of_scope` redirects.

### B. Simplified Single-Dataset Workspace & Sticky Bottom-Right `Q` Assistant
- **What changed:** Removed the redundant left sidebar (`DatasetSidebar.tsx`) and standalone `Ask Queryon` full page (`AssistantPanel.tsx`). Moved dataset switching (`<select>`), dataset deletion, `Add CSV`, workspace tabs (`Overview`, `Data Explorer`, `Data Quality`), contextual `Chart Studio` & `Export`, and theme toggle into the compact top floating bar (`FloatingNavigation.tsx`).
- **Floating Assistant (`FloatingAssistant.tsx`):** Sits globally at the bottom-right corner with a custom `Q` logo + red accent indicator. Clicking it opens a right-side floating glass drawer without leaving your current dashboard, Explorer table, or Chart Studio chart. Pressing `Escape`, clicking Minimize, clicking Close, or clicking the `Q` button dismisses the drawer without erasing messages.
- **1 Conversation per Dataset (`chat_store.py`):** Conversations are stored in SQLite (`data/db/queryon.db`) keyed by `(session_id, dataset_id)` — NOT by filename — so switching from `online_retail_50k.csv` to `bike_sharing_hour.csv` and back automatically restores each dataset's independent chat thread and analytical context.

### C. Automatic Dataset Intelligence Profile (`services/intelligence.py`)
- When a CSV is uploaded or loaded, `build_dataset_intelligence()` runs once using Pandas and DuckDB and caches a compact `DatasetIntelligenceProfile` by `(session_id, dataset_id, dataset_version)`.
- It separates **verified facts** (row counts, column types, missingness, date ranges, correlations, IQR anomalies) from **inferred semantics** (domain classification like retail line items vs hourly bike rentals, derived metric detection like `Quantity * UnitPrice`, `[0,1]` normalized weather flags, negative returns warnings).
- Result: Asking `"What is this report about?"` answers in ~`18–36 ms` with **0 LLM calls**, and if a complex query ever falls back to the LLM, only compact intelligence metadata + schema (never raw CSV rows) is included.

### D. Real-World Bugs Uncovered & Fixed by Testing Real UCI Datasets
Testing against two real public benchmarks immediately caught four subtle engineering flaws that synthetic toy CSVs hid:
1. **`season` / `yr` ranking ahead of real metrics:** In Bike Sharing (`17,379 × 17`), `season` (integer codes `1–4`) came earlier in column order than `cnt` (total rentals), causing the dashboard/insights to report monthly sums of season codes (`688` to `2,182`)! Fixed via shared `rank_numeric_metrics()` and `rank_categorical_dimensions()` helpers in `analytics.py`.
2. **`"total number of rentals"`:** Previously matched `"number of"` (`COUNT("cnt") = 17,379` hours) instead of summing rentals (`SUM("cnt") = 3,292,679`). Fixed in `intent_parser.py` so `"total"` + a summation metric maps to `SUM` while `"total number of records"` stays `COUNT(*)`.
3. **Plural `"quantities"` missing `Quantity`:** RapidFuzz gave `77.8` against a `78.0` threshold, falling back to `COUNT(*)`. Added plural stem normalization + explicit `quantity` / `unitprice` synonyms in `column_matcher.py`.
4. **`"most important metric over time"` picking `MAX`:** `"most"` in `"most important"` triggered `_MAX_WORDS`, plotting `MAX(cnt)` instead of `SUM(cnt)`. Discarding `"most"` when paired with `"important"` solved trend aggregation cleanly.

---

## 2. User Action -> Component -> Backend -> Output Mapping

| User Action in UI | Frontend File & State | Backend API Endpoint & Service | What Returns & Displays |
|---|---|---|---|
| Drop/select CSV (`Add CSV`) | `UploadWorkspace.tsx` (`uploadFiles`) | `POST /api/datasets/upload` -> `csv_validator.py`, `profiler.py`, `intelligence.py` | Validated `DatasetProfile` + cached `DatasetIntelligenceProfile` -> jumps to `Overview` |
| Open `Overview` | `AnalyticsOverview.tsx` | `GET /{id}/dashboard`, `GET /{id}/intelligence`, `GET /{id}/insights` | Bento KPIs, trends, category distributions, domain overview & clickable starter chips |
| Switch active dataset | `FloatingNavigation.tsx` | `GET /{id}/dashboard`, `GET /{id}/conversation` | Restores that `dataset_id`'s SQLite chat thread & context automatically |
| Select rows & columns in Explorer | `DataExplorer.tsx` (`selectedRows`, `selectedCols`) | Passed on `POST /{id}/query` & Chart Studio state | Visible `Scope: selected rows` badge; restricts DuckDB DataFrame slice |
| Drag columns into `Chart Studio` | `ChartStudio.tsx` (`onChartContextChange`) | `POST /{id}/chart` -> `charts.py` (DuckDB SQL) | Live Recharts SVG + synced `ChartContext` sent to `FloatingAssistant` |
| Click bottom-right sticky `Q` & ask question | `FloatingAssistant.tsx` | `POST /{id}/query` -> `router.py` -> `context_resolver` / `intent_parser` / `sql_builder` | Grounded answer, chart preview, copyable DuckDB SQL & provenance drawer |

---

## 3. Architecture & Decision Diagrams (Updated)

### Workspace Layout Flow
```mermaid
flowchart TB
    TopBar["Top Bar: Q Logo + Wordmark | Dataset Dropdown | Add CSV | Tabs: Overview, Data Explorer, Data Quality | Chart Studio & Export | Theme"]
    TopBar --> Main["Main Workspace (Full Width — No Duplicate Sidebar)"]
    Main --> Overview["Overview (KPIs + Dataset Intelligence + Bento Charts)"]
    Main --> Explorer["Data Explorer (Row & Column Selection Scope)"]
    Main --> Quality["Data Quality (Completeness + IQR Anomalies + Cleaning + Correlation)"]
    Main --> Studio["Chart Studio (Drag-and-Drop Bar/Line/Pie/Scatter)"]
    StickyQ["Sticky Bottom-Right Q Button + Indicator"] -.->|"Opens Over Any Screen"| Drawer["Floating Assistant Drawer (1 Persistent Chat per dataset_id)"]
```

### Dataset Intelligence Upload & Caching Lifecycle
```mermaid
sequenceDiagram
    participant U as Browser
    participant API as FastAPI Upload Route
    participant P as Pandas Profiler
    participant D as DuckDB + Analytics/IQR
    participant C as IntelligenceCache
    U->>API: POST /api/datasets/upload (X-Session-ID)
    API->>P: Validate CSV headers/types -> profile_dataframe()
    API->>D: build_adaptive_dashboard + insights + anomalies + correlation
    API->>C: Cache DatasetIntelligenceProfile by (session_id, dataset_id, version)
    API-->>U: Return DatasetProfile (ready for instant Overview & 0-LLM descriptions)
```

### Hybrid Question Routing Pipeline
```mermaid
flowchart TD
    Q["User Question + ChartContext + Selected Scope"] --> Norm["Normalizer + AnalyticalContext (SQLite)"]
    Norm --> Follow["Context Resolver (it/that/chart explanation/previous period)"]
    Follow -->|Resolved| Exec["QueryPlan Validator -> DuckDB SQL / Chart / Intel"]
    Follow -->|Standalone| Rules["Deterministic Intent Parser + RapidFuzz + Derived Metrics"]
    Rules -->|Handled Deterministically| Exec
    Rules -->|"Ambiguous (e.g. two revenue columns)"| Clarify["Ask Specific Clarification"]
    Rules -->|"Unrecognized & LLM Allowed (Smart/Deep)"| LLM["OpenAI Schema-Only Tool Calling (Blocked if no API Key)"]
    LLM -->|Validated Plan| Exec
```

### 1-Chat-per-Dataset Switching & Persistence
```mermaid
flowchart LR
    Switch["Switch Active Dataset in Top Dropdown"] --> Key["Lookup (session_id, dataset_id) in SQLite chat_store"]
    Key -->|"Dataset A (online_retail_50k.csv)"| ThreadA["Restore Retail Chat History + AnalyticalContext"]
    Key -->|"Dataset B (bike_sharing_hour.csv)"| ThreadB["Restore Bike Chat History + AnalyticalContext"]
    Delete["Delete Dataset"] --> Clean["Drop from SessionStore + Invalidate IntelligenceCache & QueryCache"]
```

---

## 4. Real-World Validation Summary (Verified Numbers)

| Dataset | Rows × Cols | Upload + Profile | Cached Intel | Key Verified Outputs (0 LLM Calls) |
|---|---|---|---|---|
| **UCI Online Retail (`online_retail_50k.csv`)** | `50,000 × 8` (`4.28 MB`) | `3,280.7 ms` | `5.1 ms` | `15,996` unique invoices; Top country: UK (`389,003` qty); Top customer value via `SUM(Quantity * UnitPrice)`: `15098.0` (`39,267`); `CustomerID` missing `12,231` (`24.46%`); Chart explained (`United Kingdom` `389,003.00` vs `Belgium` `2,129.00`) |
| **UCI Bike Sharing (`bike_sharing_hour.csv`)** | `17,379 × 17` (`1.10 MB`) | `1,152.0 ms` | `5.8 ms` | Total rentals `SUM(cnt)` = `3,292,679`; Peak hour `17` (`461.45` avg); Working day avg `193.21` vs non-working `181.41`; Season `3` highest avg (`236.02`); Temp-rental `r = 0.405`; 6-turn contextual chat passed cleanly |

> **Honest Status:** All 35 automated pytest cases (`test_phase1.py`–`test_phase6_realworld.py`) and `tsc && vite build` pass locally. **Live LLM verification remains `BLOCKED`** (`.env` has no `LLM_API_KEY`) and **automated Chrome DevTools screenshots remain `BLOCKED`** (`DevToolsActivePort` not active).

---

## 5. Additional Interview Q&As (UX Redesign, Context Bugs & Real-World Data)

1. **Why did `"What is this report about?"` previously ask for clarification?**
   `context_resolver.py` saw the word `"this"` in a short query and treated it as a dangling follow-up pronoun while `intent_parser.py` only planned SQL aggregations. Separating `dataset_description` intent and excluding dataset-reference phrases (`"this report"`, `"this dataset"`) from pronoun rewriting fixed it with 0 LLM calls.
2. **Why cache a `DatasetIntelligenceProfile` at upload time?**
   So descriptive questions, suggested questions, domain hints (like `[0,1]` normalized weather scales or derived `Quantity * UnitPrice`), and quality caveats are precomputed once and served in ~5 ms instead of repeatedly prompting an LLM or re-scanning 50,000 rows.
3. **Why key conversations by `(session_id, dataset_id)` rather than filename?**
   Two uploaded files can share a filename like `sales.csv`. Keying SQLite conversations by `dataset_id` guarantees chat isolation per exact dataset upload.
4. **What subtle problem did Bike Sharing reveal in metric ranking?**
   Discrete integer columns (`season`, `yr`, `mnth`, `hr`) appear before `cnt` in column order. Treating them identically to continuous metrics caused dashboards to sum `season` codes over time. Our `rank_numeric_metrics()` prioritizes continuous/count metrics (`cnt`, `Quantity`) ahead of discrete integer codes and IDs.
5. **How did you validate derived revenue in Online Retail safely without arbitrary Python `eval()`?**
   Instead of letting an LLM generate free-form expressions, our `QueryPlan` exposes an allowlisted `derived_multiply: (col_a, col_b)` tuple validated against numeric columns in Pydantic (`query_validator.py`) and compiled into `SUM("Quantity" * "UnitPrice")` in DuckDB SQL (`sql_builder.py`).


---

## PRODUCTION AUDIT — REMEDIATION & VERIFICATION (PHASE 7)

> **Interview Story:** After an independent 160-question benchmark across 6 real-world and adversarial datasets exposed subtle gaps that unit tests missed, we implemented 5 remediation batches (`SEC-001/002/003`, `BUG-001`, `AI-001..005`, `CHART-001`, `UX-001..003`, `PERF-001`), added 7 regression tests (`43/43` pytest passing), raised strict 160Q accuracy from `83/160` (`51.9%`) to `112/160` (`70.0%` strict / `154/160` = `96.25%` classified), cut LLM tokens by `73%` (`21,337 -> 5,848`), and scored `50/50` (`100%`) on a fresh held-out evaluation.

### Key Engineering Lessons (Beginner-Friendly)

1. **Substring Column Trap (`AI-001`):** `"What is the average chol?"` on Heart Disease data queried `AVG("age")` because `"age"` is a substring of `"averAGE"`. **Fix:** `\b` word-boundary regex (`\b{col}\b`) in `column_matcher.py`.
2. **Filter Clause Pollution & Completeness Gate (`AI-002`):** `"Average cnt where hr = 17"` queried `AVG("hr")` because the parser scanned tokens inside the `WHERE` clause, while `"Total Quantity for France"` summed the whole table when `"France"` wasn't in the first 5 sample rows. **Fix:** Extract and strip filter clauses (`=`, `!=`, `>`, `>=`, `<`, `<=`, `have/with`, `for <val>` via `_find_value_owner_columns`, multi-word `excluding`) *before* metric selection, and block execution (`has_unparsed_filter`) if unparsed filter words/operators remain.
3. **Confident Wrong Answers vs Honest Refusal (`AI-003`):** `"bitcoin_price"` matched `UnitPrice`, and `"Which country has the most fraud?"` summed `CustomerID`. **Fix:** Reject unknown underscore compounds, expand `_ID_NAME_PATTERN` (`CustomerID`, `InvoiceNo`, `StockCode`), and refuse subjective/causal/fraud prompts unless supported.
4. **Data Preservation vs Types (`BUG-001`):** Pandas `read_csv` stripped leading zeros (`00123` -> `123`). **Fix:** Pre-scan the first 200 rows in `csv_validator.py` and pass `dtype={col: str}` for leading-zero columns; flag `$`/`%` text columns as `inconsistent_types` in `data_quality.py`.
5. **Security (`SEC-001`, `SEC-002`, `SEC-003`):** Sanitize `Path(file.filename).name` on upload, require `X-Session-ID` (HTTP `400` if missing — never share `"default-session"`), and neutralize CSV formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) with a leading `'` in `FloatingAssistant.tsx`.
6. **API Testing vs Live Browser DOM Testing:** FastAPI `TestClient` tests verify backend math, SQL, and HTTP status codes fast, whereas **DOM testing** tests real buttons, drag-and-drop, and Recharts rendering in a browser. Because Chrome `DevToolsActivePort` was unavailable in this environment, live browser DOM testing is honestly reported as **`BLOCKED`** while `tsc && vite build` (`1.41s`) and all `43/43` backend tests passed.
7. **Independent Numerical Evaluation & Regression Testing:** Never trust an LLM's or app's own numbers — compute ground truths independently in Pandas (`heldout_50_eval.py`) and turn every discovered bug into a permanent regression test (`test_phase7_remediation.py`).
8. **Performance Optimization (`PERF-001`):** Checking whether >= 80% of sample strings even contain a digit (`r"\d"`) before calling `pd.to_datetime` cut 50,000-row Retail upload + profiling from `>11,000 ms` to **`2,925.6 ms`**, with cached `/intelligence` responding in **`7.9 ms` cold / `4.8 ms` warm**.


---

# Final Productization — UI Architecture, Authentication & Authorization

## 1. How the New Architecture Works (Plain English)

| Feature | Technology / Library | Important Function / File | How it works in simple words |
|---|---|---|---|
| **Cinematic Landing Page & Parallax** | React + `motion/react` | `useScroll`, `useTransform`, `useReducedMotion` in `LandingPage.tsx` | Links scroll position to subtle hero title scale & background glow movement without hijacking normal scrolling, disabling motion when `prefers-reduced-motion` is set. |
| **Client-Side Routing & Guards** | `react-router-dom` | `BrowserRouter`, `ProtectedRoute`, `AdminRoute` in `App.tsx` & `AuthContext.tsx` | Separates public pages (`/`, `/login`, `/register`) from the protected `/app` workspace and `/admin` console. |
| **Three-Panel Workspace** | React + Tailwind CSS v4 | `WorkspacePage.tsx`, `CentralChatWorkspace.tsx`, `RightContextPanel.tsx` | Implements a Julius-style layout inside a Flux-inspired rounded frame: dark charcoal left sidebar (`#202020`), central scrollable conversation + sticky composer, and collapsible right panel (`Outline`, `Files`, `Evidence`). |
| **Inline Conversational Charts** | Recharts + DuckDB | `InlineChart` in `CentralChatWorkspace.tsx` + `query_executor.py` | Backend computes chart series in DuckDB/Pandas and returns `chart` JSON; React renders Bar/Line/Pie/Scatter directly inside the chat turn. |
| **Authentication (Supabase Auth)** | `@supabase/supabase-js` + `PyJWT` | `supabase.ts`, `AuthContext.tsx`, `decode_supabase_jwt()` in `backend/app/auth.py` | Supabase issues a signed JWT on login/signup; frontend sends `Authorization: Bearer <token>`; FastAPI verifies signature, `exp`, `aud`, and `iss` before reading `sub` (user ID). |
| **Role-Based Access Control (RBAC)** | FastAPI `Depends` + SQLite | `require_writer`, `require_admin`, `get_authorized_dataset` in `backend/app/auth.py` & `chat_store.py` | Enforces `admin`, `analyst`, and `viewer` permissions on the backend. `Viewer` is read-only and can only access datasets explicitly granted in `dataset_grants`. |
| **Admin Console** | React + FastAPI | `AdminPage.tsx` + `backend/app/routes/auth_admin.py` | Displays aggregate system counts, audit events, and role/status management for verified JWT Admins without exposing API keys, passwords, or private CSV rows. |

## 2. Authentication vs Authorization & JWTs

- **Authentication ("Who are you?"):** Proves your identity using email + password via Supabase Auth, which returns a signed **JWT (JSON Web Token)** containing `sub` (your unique user ID), `email`, `aud`, `iss`, and `exp`.
- **Authorization ("What are you allowed to do?"):** Happens strictly on the **FastAPI backend** (`backend/app/auth.py`), never in browser `localStorage`. Even if someone edits frontend state, FastAPI checks their SQLite `users.role` and `dataset_grants` before allowing uploads, deletions, cleaning, or `/api/admin/*`.
- **Dataset Isolation:** Every uploaded dataset is stored under `user.user_id`. A `Viewer` cannot see any dataset unless an owner explicitly shares read access (`POST /api/datasets/{id}/grants`), and even an `Admin` does not automatically bypass private dataset ownership.
- **Why Actual DOM Testing Is Necessary:** Backend `pytest` proves SQL math, JWT verification, and `401`/`403` RBAC rules, while live browser DOM testing verifies real CSS layout, scroll behavior, React state transitions, and chart rendering.


---

# Advanced Analytical Tools, Reproducible Code & Workflow Studio

## 1. Technologies & Functions Used

| Feature | Library / Technology | Actual Function / File | How it works | Why we use it |
|---|---|---|---|---|
| **DuckDB SQL Execution** | `duckdb` + `pydantic` | `compile_plan_to_sql()` (`sql_builder.py`), `execute_query_plan()` (`query_executor.py`) | Compiles validated `QueryPlan` into parameterized `SELECT` SQL with quoted identifiers and runs in-memory on the active DataFrame. | Fast columnar aggregations with zero arbitrary SQL or Python injection. |
| **Equivalent Python Code** | Python template generator | `generate_equivalent_pandas_code()` (`code_generator.py`) + `CodeInspector.tsx` | Deterministically translates the validated `QueryPlan` into readable Pandas code labeled *"Equivalent Python code — generated for reproducibility"*. | Meets SQL/Pandas reproducibility without needing an unsafe `eval()`/`exec()` sandbox. |
| **Workflow Execution Engine** | `FastAPI` + `Pandas` + `DuckDB` | `execute_workflow_steps()` (`workflow_engine.py`) | Runs up to 10 approved steps sequentially (`profile_dataset`, `check_quality`, `detect_anomalies`, `calculate_kpis`, `time_trend`, `cleaning_preview`, etc.) and records real step timings & statuses. | Makes multi-step analytics discoverable, deterministic (`0` LLM calls), and auditable. |
| **Workflow & Prompt Persistence** | `sqlite3` | `create_workflow()`, `record_workflow_run()`, `create_saved_prompt()` (`chat_store.py`) | Stores custom workflows, execution traces, and saved prompts keyed by `owner_id` (`user_id`). | Simple, zero-overhead local persistence with strict user isolation. |
| **Conversation Tree & Centered Chat** | `React` + `Tailwind CSS` | `WorkspacePage.tsx` (`groupedChats`), `CentralChatWorkspace.tsx` (`max-w-[920px]`) | Groups real saved conversations by `Today` / `Yesterday` / `Earlier`, expands user questions, scrolls to `#turn_X`, and keeps chat + composer centered whether the right panel is open or closed. | Matches Julius AI / ChatGPT ergonomics without duplicating navigation. |

## 2. Key Interview Concepts (Beginner-Friendly)

- **Pandas vs DuckDB:** **Pandas** loads tabular data into Python memory for cleaning, profiling, IQR quantiles, and correlations; **DuckDB** runs vectorized SQL `GROUP BY` / `SUM` / `AVG` / `ORDER BY` queries directly over that DataFrame.
- **AI Processing Mode vs Analytical Engine:** **AI Mode** (`Local` / `Smart` / `Deep`) decides *how the question is understood* (rules vs LLM fallback vs multi-step). **Analytical Engine** (`DuckDB` vs `Pandas`) decides *how the numbers are computed*.
- **Why We Never Execute Arbitrary Python (`eval`/`exec`):** Executing LLM-generated Python directly risks arbitrary file deletion, credential theft, and infinite loops. Instead, QUERYON executes validated `QueryPlan`s and emits read-only equivalent Pandas code for transparency.
- **Deterministic Workflows vs Agentic Workflows:** Deterministic workflows (`Workflow Studio`) run an explicit ordered list of approved steps (`0` LLM calls); agentic workflows (`Deep` mode) let the planner choose bounded tools dynamically.
- **Error Handling & Cost Optimization:** If a dataset has no date column, `time_trend` is honestly marked `skipped`; if a step fails, dependent steps stop and the exact error is recorded. Profiling, quality checks, IQR anomalies, SQL/Python generation, and prebuilt workflows all run with `0` external LLM calls.


---

# Final Assignment Completion — Code Generation, Multi-Dataset Intelligence & PDF Reporting

## 1. Key Technologies & Functions

| Feature | Library / Technology | Actual Function / File | How it works | Why we use it |
|---|---|---|---|---|
| **Conversational CodeGen** | `FastAPI` + Python templates | `context_resolver.py`, `intent_parser.py`, `code_generator.py` | Detects follow-up or standalone SQL/Pandas code requests, retrieves or builds a validated `QueryPlan`, and returns executed SQL + equivalent Pandas code. | Reproducibility inside chat without an unsafe `exec()` sandbox. |
| **Multi-CSV Comparison** | `Pandas` | `compare_datasets_side_by_side()` (`comparator.py`), `POST /api/datasets/compare` | Aligns shared non-ID numeric columns, computes sum/mean/% differences, quality/anomaly deltas, and comparative category/trend series. | Compares datasets cleanly without conflating comparison with SQL joins. |
| **Validated Dataset Joins** | `DuckDB` + `Pandas` | `join_dataframes()` (`joiner.py`), `POST /api/datasets/join` | Validates join key compatibility, executes `INNER`/`LEFT` joins on a new dataset copy, and reports unmatched rows & row multiplication warnings. | Preserves original uploaded CSVs while enabling relational analysis. |
| **Professional PDF Reports** | `ReportLab` + `Matplotlib` | `generate_pdf_report()` (`pdf_reporter.py`), `GET /api/datasets/{id}/report.pdf` | Renders Matplotlib (`Agg`) PNG bar/line charts and compiles KPI, numeric summary, data quality, IQR anomaly, and SQL appendix tables into a paged PDF. | Generates genuine, portable `.pdf` deliverables instead of HTML print workarounds. |

## 2. Interview Q&As (Simple English)

1. **Difference between generated code and executed code:** DuckDB executes parameterized `SELECT` SQL (`compile_plan_to_sql`); the Python code shown is deterministically generated from the same validated `QueryPlan` and labeled *"Equivalent Python code — generated for reproducibility"*.
2. **Difference between dataset comparison and dataset joining:** **Comparison** (`comparator.py`) evaluates two datasets side-by-side (rows, missingness, metric totals/averages, % change). **Joining** (`joiner.py`) merges rows horizontally on a shared key (`customer_id`) via `INNER JOIN` or `LEFT JOIN` to create a new combined table.
3. **How PDF reports embed charts:** `pdf_reporter.py` uses `matplotlib` with the headless `Agg` backend to render high-DPI PNGs in memory (`io.BytesIO`), then embeds them into `ReportLab` `SimpleDocTemplate` flowables alongside styled tables and page numbers.

---

# Multi-Chart Workspace, Chart Comparison & Custom PDF Integration

## 1. Key Technologies & Functions

| Feature | Library / Technology | Actual Function / File | How it works | Why we use it |
|---|---|---|---|---|
| **Multi-Chart Studio** | `React` + `Recharts` + `localStorage` | `ChartStudio.tsx` (`StudioChartItem`) | Manages an array of independent chart configurations, each fetching from `POST /api/datasets/{id}/chart` with its own dataset, type, drag-and-drop/dropdown axes, aggregation, and filter. | Users can explore multiple views side-by-side without one chart overwriting another. |
| **Multi-Chart NL Queries** | `FastAPI` + `DuckDB` | `intent_parser.py` (`multi_chart`), `query_executor.py` | Detects multi-chart prompts (`"pie chart and bar chart"`, `"three charts"`) and builds up to 3 validated `ChartResponse` objects returned in `QueryResponse.charts`. | Delivers multi-chart analysis in one turn without extra LLM calls. |
| **Chart Comparison** | `Python` (`chart_comparator.py`) | `compare_charts()` (`POST /api/datasets/compare-charts`) | Checks chart type & aggregation compatibility, computes per-chart min/max/sum/avg, and calculates overlapping category/period `abs_diff` and `pct_diff`. | Compares underlying calculated numbers instead of guessing from images. |
| **Custom & Stats-Only PDFs** | `ReportLab` + `Matplotlib` | `generate_pdf_report()` (`POST /api/datasets/{id}/report.pdf`) | Renders Bar, Line, Pie, and Scatter PNGs from selected workspace charts, embeds `comparison_result` tables, or omits charts when `include_charts=False`. | Supports single-chart, multi-chart, comparison, and executive-stats-only PDFs. |

## 2. Interview Q&As (Simple English)

1. **How do you prevent comparing incompatible charts?** `compare_charts()` checks chart types (e.g., rejecting `scatter` vs `bar`) and aggregation methods (`sum` vs `avg`). If incompatible, it returns `compatible: false` with a clear explanation instead of misleading math.
2. **How are multiple charts kept independent in Chart Studio?** Each chart card stores its own `{ datasetId, chartType, xColumn, yColumn, aggregation, filterColumn, filterValue }` object keyed by a unique `id`, and only invalidates/refetches its own `chartData` when edited.
