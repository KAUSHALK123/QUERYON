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
│   │   ├── routes/         # Modular API routers
│   │   └── services/       # csv_validator, profiler, analytics, charts, data_quality, anomaly
│   ├── tests/              # Pytest unit & API tests
│   └── requirements.txt
├── frontend/               # React + TypeScript + Tailwind + Recharts (Ocean Liquid Glass UI)
│   ├── public/             # ocean-waves.svg wallpaper & queryon-logo.svg favicon
│   └── src/                # App.tsx, components/, services/api.ts, types/api.ts
├── docs/                   # Phase tracking, architecture, FEATURE_AUDIT.md, progress, learning notes
├── prd/                    # Original PRD documents
├── env.ps1                 # D: drive environment isolation script
└── README.md
```

## 3. Data Flow (Phase 1)

```mermaid
flowchart LR
    User["User (Browser)"] -->|Upload CSV / Interact| FE["React Frontend"]
    FE -->|REST JSON / Multipart| API["FastAPI Backend"]
    API -->|Validate & Save| Uploads["data/uploads/"]
    API -->|Store per Session| Store["Session Store"]
    API -->|Profile & Quality| Pandas["Pandas Engine"]
    API -->|Aggregations & Charts| DuckDB["DuckDB / Pandas"]
    API -->|IQR Outliers| Anomaly["Anomaly Detector"]
    API -->|JSON Response| FE
```

## 4. Key Engineering Decisions
1. **Session Isolation:** Each browser/client gets an unguessable session ID (`X-Session-ID` header or server-generated UUID). Datasets uploaded in one session are invisible to other sessions.
2. **Original Data Preservation:** Uploaded CSVs are never mutated or silently cleaned. Missing values and anomalies are reported, not dropped.
3. **Conservative Type Inference:** ID-like columns (e.g., `order_id`, `customer_id`, `zip_code`, `phone`) are detected and excluded from numeric aggregations and IQR anomaly detection.
4. **DuckDB Per-Query Isolation:** Analytical queries register only the active session's DataFrame into an isolated in-memory DuckDB connection.
