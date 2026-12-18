# QUERYON — AI-Powered Data Analyst

**Ask. Analyze. Understand.**  
QUERYON is a trustworthy, hybrid-NLP CSV data analytics platform built on a strict engineering rule: **the LLM interprets questions and explains results, while DuckDB and Pandas execute every calculation deterministically** — never inventing numbers or running arbitrary generated Python.

> Refer to [`prd/`](prd/) for more features, component specifications, and the finalized tech stack ([`prd/02_tech_stack.md`](prd/02_tech_stack.md)).

---

## Demo

Demo video — 10–30 seconds.

[Demo video will be added before final submission — upload to `docs/demo/` or link in GitHub Releases.]

Suggested recording sequence:
1. Upload a CSV (`sample_data/sales_data.csv` or multi-file batch).
2. Ask a natural-language question in Central Chat and inspect the **Code Inspector** (executed DuckDB SQL + equivalent Pandas code).
3. Switch to **Chart Studio** (`Multi-Chart Workspace` + `Predictive Analytics` forecasting & What-If simulator).
4. Export a **PDF Report** with embedded charts, MAE/RMSE metrics, and insights.

---

## Screenshots

*(Live automated browser screenshots are pending Chrome remote debugging access; run `run.bat` or `docker compose up` to inspect `http://127.0.0.1:5173/` locally.)*

---

## Main Features (Priority Order)

1. **Hybrid NLP with Cost-Efficient LLM Fallback:** Resolves common aggregations, groupings, trends, filters, anomalies, and predictive queries deterministically with `0` LLM calls, falling back to structured OpenAI-compatible/Groq tool calling only when needed.
2. **Grounded Analytical Workflows & Tool Calling:** Provides prebuilt and custom multi-step workflows (`Predictive Intelligence`, `Growth Opportunity Finder`, `What-if Simulator`, `Business Risk Analysis`, `Visual Intelligence — Chart Comparison`, `Executive Report Studio`, `Analysis to Code`, `Multi-Dataset Intelligence`) with bounded step execution traces.
3. **Predictive Analytics & Forecasting:** Implements chronological train/test evaluation (`MAE`, `RMSE`, Naive Baseline comparison) for Linear Regression, Moving Average, and Exponential Smoothing, rejecting insufficient history (`< 6` periods).
4. **Explainable Answers with Executed SQL & Reproducible Pandas Code:** Every calculation displays the exact parameterized DuckDB `SELECT` query, bound parameters, and equivalent reproducible `.py` / `.sql` exports.
5. **Multi-Dataset Intelligence & Validated Joins:** Compares two datasets side-by-side (`POST /api/datasets/compare`) and executes non-destructive `INNER`/`LEFT` DuckDB joins (`POST /api/datasets/join`).
6. **Interactive Multi-Chart Workspace & Drag-and-Drop Chart Studio:** Build, duplicate, reorder, filter, and compare independent Bar, Line, Pie, and Scatter charts in 1/2/3-column responsive grids (`POST /api/datasets/compare-charts`).
7. **Context-Aware Conversational Analytics:** Maintains SQLite-persisted, dataset-specific conversations with pronoun follow-up resolution (`"its monthly trend"`), row/column selection scoping, and chart-aware explanations.
8. **Professional PDF Reports with Charts:** Generates downloadable ReportLab PDFs with embedded Matplotlib charts, KPI summaries, data quality findings, IQR anomalies, chart comparisons, and forecast evaluations (`GET`/`POST /api/datasets/{id}/report.pdf`).
9. **Statistical Anomaly Detection & Data Quality Analysis:** Flags IQR outliers (`[Q1 - 1.5*IQR, Q3 + 1.5*IQR]`) with plain-English explanations, missingness, duplicates, mixed types, and constant columns.
10. **What-If Simulation & Growth Opportunity Analysis:** Interactive zero-LLM scenario sliders (never fabricating profit without cost/margin data) and composite category opportunity rankings.
11. **Authentication & Role-Based Access Control (RBAC):** Optional Supabase JWT authentication (`Admin`, `Analyst`, `Viewer`) with explicit `dataset_grants`, session ownership checks, and an Admin console (`/admin`).
12. **Caching, Observability & Evaluation Framework:** Versioned query caching, structured timing/route logs, LLM token/free-rate tracking, and automated `pytest` + real-world dataset validation suites.

---

## Assignment Requirement Coverage

### Mandatory Requirements (8 / 8)

| Requirement | Status | Verification | Notes |
|---|---|---|---|
| **M01.** Upload & validate 1+ CSV files | COMPLETED AND VERIFIED | `pytest` + `50k` Retail | Multi-file upload, UTF-8/Latin-1, header & size checks |
| **M02.** Natural-language question answering | COMPLETED AND VERIFIED | `pytest` + 160-Q benchmark | Hybrid NLP + DuckDB SQL + Groq fallback |
| **M03.** Business insights & summaries | COMPLETED AND VERIFIED | `pytest` | Grounded observations without unsupported causal claims |
| **M04.** Bar, Line, Pie & Scatter charts | COMPLETED AND VERIFIED | `pytest` + `vite build` | Validated axes, multi-chart studio, chart comparison |
| **M05.** SQL and/or Pandas code generation | COMPLETED AND VERIFIED | `pytest` | Exact DuckDB SQL + equivalent Pandas code |
| **M06.** Anomaly detection with explanations | COMPLETED AND VERIFIED | `pytest` | IQR bounds, skips IDs/constants, honest caveats |
| **M07.** Reasoning & analytical evidence | COMPLETED AND VERIFIED | `pytest` | Provenance, assumptions, quality warnings, SQL |
| **M08.** Conversation context | COMPLETED AND VERIFIED | `pytest` | SQLite dataset-scoped chats + follow-up resolution |

### Bonus Requirements (13 Items)

| Bonus Requirement | Status | Verification | Notes |
|---|---|---|---|
| **B01.** Multi-file analysis & joins | COMPLETED AND VERIFIED | `pytest` | Side-by-side compare + DuckDB `INNER`/`LEFT` joins |
| **B02.** Dashboard generation | COMPLETED AND VERIFIED | `pytest` | Schema-adaptive KPIs, trends & pinned boards |
| **B03.** Data quality checks | COMPLETED AND VERIFIED | `pytest` | Missingness, duplicates, constant & mixed-type flags |
| **B04.** Forecasting & What-If | COMPLETED AND VERIFIED | `pytest` | Linear Reg, Moving Avg, Exp Smoothing, MAE/RMSE |
| **B05.** Agentic workflows | COMPLETED AND VERIFIED | `pytest` | Bounded multi-step workflows + Deep mode tool loop |
| **B06.** Tool calling | COMPLETED AND VERIFIED | `pytest` | Structured OpenAI/Groq tool calling & validation |
| **B07.** Semantic search | HOLD / DEFERRED | — | RapidFuzz + `DatasetIntelligenceProfile` used instead |
| **B08.** Query caching | COMPLETED AND VERIFIED | `pytest` | Versioned per-dataset query cache |
| **B09.** Authentication & RBAC | COMPLETED AND VERIFIED | `pytest` | Supabase JWT (`Admin`/`Analyst`/`Viewer`) + grants |
| **B10.** Export reports (PDF/HTML/CSV) | COMPLETED AND VERIFIED | `pytest` + 50k validation | ReportLab + Matplotlib PDFs, HTML & formula-safe CSV |
| **B11.** Streaming responses | HOLD / DEFERRED | — | Synchronous JSON responses used for strict validation |
| **B12.** Observability / Logging | COMPLETED AND VERIFIED | `pytest` | Token/LLM-free metrics + structured timing logs |
| **B13.** Evaluation framework | COMPLETED AND VERIFIED | `pytest` + `production_audit/` | 60+ unit/integration tests + real-world benchmarks |

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide React, Motion
- **Backend:** FastAPI, Pydantic v2, Uvicorn, Python 3.13
- **Analytics & Predictive:** DuckDB 1.2, Pandas 2.2, NumPy, RapidFuzz
- **Reports & Auth:** ReportLab, Matplotlib (`Agg`), PyJWT, `@supabase/supabase-js`, SQLite
- **LLM Integration:** OpenAI-compatible SDK (configured for Groq / OpenAI)

---

## System Architecture

```mermaid
flowchart LR
    U[User Browser] --> FE[React + Vite Frontend]
    FE -->|JWT / X-Session-ID| API[FastAPI Backend]
    API --> AUTH[Supabase Auth & RBAC]
    API --> ING[CSV Validator & Profiler]
    ING --> DF[(Pandas DataFrames + ./data)]
    API --> NLP[Hybrid NLP Router]
    NLP -->|Deterministic| PLAN[Pydantic QueryPlan]
    NLP -->|Complex Fallback| LLM[Groq / OpenAI Tool Calling]
    LLM --> PLAN
    PLAN --> SQL[Safe SELECT SQL Builder]
    SQL --> DDB[(DuckDB Engine)]
    DDB --> DF
    API --> PRED[Predictive Engine: Forecast / What-If / Growth]
    API --> PDF[ReportLab + Matplotlib PDF]
    API --> DB[(SQLite: Chats, Prompts, Grants)]
```

---

## Quick Start

### Option 1 — One-Click Launcher (Easiest)
- **Windows:** Double-click `run.bat` (or run `.\run.bat` in PowerShell). It checks Python/Node, initializes `.venv` and `frontend/node_modules` if missing, starts FastAPI (`:8000`) and Vite (`:5173`), and opens `http://127.0.0.1:5173/`.
- **Linux / macOS:** Run `chmod +x run.sh && ./run.sh`.

### Option 2 — Docker Compose
```bash
cp .env.example .env
docker compose up --build
```
Persistent `./data` (`uploads`, `db`, `logs`) is mounted at `/app/data` so datasets and conversations survive restarts.

### Option 3 — Manual Startup (Debugging)
```powershell
. .\env.ps1
.\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
# In a second terminal:
. .\env.ps1
Set-Location frontend
npm run dev
```

---

## Environment Configuration

Copy `.env.example` to `.env` (never commit `.env`):
- `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL` — Optional LLM fallback (app works in deterministic `Local` mode without keys).
- `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `AUTH_REQUIRED` — Enable JWT auth (`false` by default for local evaluation).
- `VITE_API_BASE_URL`, `CORS_ORIGINS` — Production API URL and allowed frontend origins.

---

## Sample Datasets & Example Questions

Included in `sample_data/`: `sales_data.csv`, `healthcare_visits.csv`, `student_performance.csv`, `customers.csv`, `orders.csv`, `sales_q1.csv`, `sales_q2.csv`.

Example questions:
- `"What is this dataset about?"`
- `"Which region generated the highest revenue?"`
- `"Create a pie chart and bar chart showing revenue by region"`
- `"Predict revenue for the next 3 months"`
- `"What could happen if product sales increase by 20%?"`
- `"Generate a PDF report containing only statistics and insights"`

---

## Testing & Deployment Notes

- **Backend tests:** `. .\env.ps1; pytest backend/tests/ -q`
- **Frontend build:** `. .\env.ps1; cd frontend; npm run build`
- **Recommended Hosting:** Single-instance container VM (e.g., Render / Railway / Fly.io / EC2 with persistent volume for `/app/data` and `--workers 1` Uvicorn so in-memory DataFrames stay synchronized with DuckDB/SQLite).
- **Limitations:** Browser-session identity (`X-Session-ID`) is used when `AUTH_REQUIRED=false`; streaming and vector semantic search remain deferred.
