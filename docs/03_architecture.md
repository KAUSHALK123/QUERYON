# 03 — QUERYON System Architecture

## 1. Technology Stack (Phase 1)

| Layer | Choice | Why Needed | Status |
|---|---|---|---|
| **Backend** | Python 3.13 + FastAPI + Pydantic | Fast, typed REST API with automatic request/response validation and OpenAPI docs. | Active (Phase 1) |
| **Data Processing** | Pandas | Reliable CSV parsing, type inference, profiling, data quality checks, and IQR math. | Active (Phase 1) |
| **Analytical Engine** | DuckDB (in-memory per query) | Fast, zero-server SQL analytics directly over Pandas DataFrames; ideal for Phase 2 parameterized SQL. | Active (Phase 1) |
| **Frontend** | React + TypeScript + Tailwind CSS (Vite) | Custom Liquid Glass UI freedom with type safety and fast Vite bundling. | Active (Phase 1) |
| **Charts** | Recharts | Simple React integration, clean custom styling, supports Bar, Line, Pie, and Scatter charts, and easy to explain in interviews (Plotly.js not installed). | Active (Phase 1) |
| **Testing** | Pytest + HTTPX | Fast deterministic unit and API integration tests. | Active (Phase 1–2) |
| **NLP & Column Matching** | Python `re` + `RapidFuzz` | Deterministic normalization, synonym mapping, and fuzzy column matching (`0` LLM calls). | Active (Phase 2) |
| **LLM Fallback** | Official `openai` SDK (tool calling) | Low-cost structured `submit_query_plan` fallback + grounded `interpret_evidence` for complex questions. | Active (Phase 2–3) |
| **Chat & Pin Persistence** | SQLite (`sqlite3` in `data/db/queryon.db`) | Lightweight local persistence for session-owned chat workspaces, structured memory, and pinned dashboard items. | Active (Phase 3–4) |

## 2. Project Folder Structure

```text
DIGI-BACK-assignment/
├── .venv/                  # Python virtual environment (D: isolated)
├── .cache/                 # pip, npm, pycache (D: isolated)
├── .tmp/                   # TEMP/TMP (D: isolated)
├── data/
│   ├── uploads/            # Validated uploaded CSV files
│   ├── db/                 # Local DB files if needed
│   └── logs/               # Application logs
├── sample_data/            # Sample CSVs for testing & demo
├── backend/
│   ├── app/
│   │   ├── main.py         # FastAPI app, CORS, error handlers, health check
│   │   ├── config.py       # Limits, paths, env settings
│   │   ├── models.py       # Pydantic request/response schemas
│   │   ├── session_store.py# Session-isolated in-memory dataset store
│   │   ├── routes/         # Modular API routers (datasets, chats, pins)
│   │   ├── nlp/            # Hybrid NLP engine (normalizer, column_matcher, intent_parser, context_resolver, query_plan, query_validator, sql_builder, llm_provider, router, cache, agent_workflow)
│   │   └── services/       # csv_validator, profiler, analytics, charts, data_quality, anomaly, insights, intelligence, joiner, cleaner, exporter
│   ├── tests/              # Pytest unit & API tests
│   └── requirements.txt
├── frontend/               # React + TypeScript + Tailwind + Recharts (Ocean Liquid Glass UI)
│   ├── public/             # ocean-waves.svg wallpaper & queryon-logo.svg favicon
│   └── src/                # Single-workspace App.tsx, FloatingNavigation.tsx, FloatingAssistant.tsx, AnalyticsOverview.tsx, DataExplorer.tsx, ChartStudio.tsx, DataQualityView.tsx, services/api.ts, types/api.ts
├── docs/                   # Phase tracking, architecture, FEATURE_AUDIT.md, progress, learning notes
├── prd/                    # Original PRD documents
├── env.ps1                 # D: drive environment isolation script
└── README.md
```

## 3. Data Flow (Hybrid NLP & Dataset Intelligence)

```mermaid
flowchart LR
    User["User (Browser)"] -->|Upload CSV / Ask Sticky Q| FE["React Workspace + FloatingAssistant"]
    FE -->|"REST JSON / Multipart + X-Session-ID"| API["FastAPI Backend"]
    API -->|Validate & Save| Uploads["data/uploads/"]
    API -->|Store per Session| Store["SessionStore"]
    API -->|Profile + Cache Intelligence| Intel["DatasetIntelligenceProfile (Pandas + DuckDB)"]
    API -->|1 Chat per dataset_id| ChatDB["SQLite (data/db/queryon.db)"]
    FE -->|Ask Question + ChartContext + Scope| Router["Hybrid NLP Router (Context Resolver -> Rules/RapidFuzz -> LLM Fallback)"]
    Router -->|Validated QueryPlan| SQL["Parameterized DuckDB SQL"]
    SQL --> DuckDB["DuckDB (:memory:) + Pandas"]
    DuckDB -->|Grounded Evidence + Chart + Provenance| FE
```

## 4. Key Engineering Decisions
1. **Session Isolation:** Each browser/client gets an unguessable session ID (`X-Session-ID` header or server-generated UUID). Datasets uploaded in one session are invisible to other sessions.
2. **Original Data Preservation:** Uploaded CSVs are never mutated or silently cleaned. Missing values and anomalies are reported, not dropped.
3. **Conservative Type Inference:** ID-like columns (e.g., `order_id`, `customer_id`, `zip_code`, `phone`) are detected and excluded from numeric aggregations and IQR anomaly detection.
4. **DuckDB Per-Query Isolation:** Analytical queries register only the active session's DataFrame into an isolated in-memory DuckDB connection.


---

## PRODUCTION AUDIT — FINDINGS AND PROPOSED IMPROVEMENTS
- **Architecture Stress Findings (`AWAITING APPROVAL`):**
  - `profiler.py` needs stricter ID pattern (`customerid`) and raw CSV leading-zero preservation (`BUG-001`).
  - `column_matcher.py` requires word-boundary (`\b`) matching so `"average"` never hits `"age"` (`AI-001`), and compound rejection so `"bitcoin_price"` never hits `"UnitPrice"` (`AI-003`).
  - `intent_parser.py` needs pre-metric `WHERE` clause stripping and numeric comparison parsing (`>`, `<`, `=`) (`AI-002`).
  - `routes/datasets.py` should sanitize `DatasetProfile.filename` via `Path.name` (`SEC-001`) and reject missing `X-Session-ID` (`SEC-002`).
- **Pending Verification:** Live browser rendering at `1280×720` / `1920×1080` (`DevToolsActivePort` unavailable).
