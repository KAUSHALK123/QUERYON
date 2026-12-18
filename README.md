# QUERYON — AI-Powered Data Analyst

**Live App:** [https://queryon.vercel.app](https://queryon.vercel.app) · **API Health:** [https://queryon-api.onrender.com/api/health](https://queryon-api.onrender.com/api/health)

**Ask. Analyze. Understand.**  
QUERYON is a hybrid-NLP CSV data analytics platform where **the LLM interprets questions and explains results, while DuckDB and Pandas execute every calculation deterministically** — never inventing numbers or running arbitrary generated Python.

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

## Features

| Feature | Description |
|---|---|
| **Hybrid NLP** | Resolves common queries, filters, aggregations, and forecasts deterministically (`0` LLM calls), falling back to structured Groq/OpenAI tool calling only when needed. |
| **Agentic Workflows** | Prebuilt and custom multi-step workflows (`Predictive Intelligence`, `Growth Opportunity Finder`, `What-if Simulator`, `Business Risk Analysis`, `Visual Intelligence`) with execution traces. |
| **Predictive Analytics** | Chronological train/test forecasting (`Linear Regression`, `Moving Average`, `Exponential Smoothing`) with `MAE`, `RMSE`, Naive Baseline comparison, and `< 6` period guard. |
| **Code Transparency** | Displays the exact parameterized DuckDB `SELECT` SQL, bound parameters, and equivalent reproducible Pandas code (`.sql` / `.py` download). |
| **Multi-Dataset BI** | Side-by-side dataset comparison (`POST /api/datasets/compare`) and non-destructive `INNER`/`LEFT` DuckDB joins (`POST /api/datasets/join`). |
| **Multi-Chart Studio** | Build, duplicate, reorder, filter, and quantitatively compare independent Bar, Line, Pie, and Scatter charts in 1/2/3-column responsive grids. |
| **Conversational Memory** | SQLite-persisted, dataset-specific chat history with pronoun follow-up resolution, row/column selection scoping, and chart-aware explanations. |
| **PDF Reports** | ReportLab PDFs with embedded Matplotlib charts, KPI tables, quality & IQR anomaly findings, chart comparisons, and forecast metrics (`GET`/`POST /api/datasets/{id}/report.pdf`). |
| **Anomaly Detection** | Statistical IQR outlier detection (`[Q1 - 1.5*IQR, Q3 + 1.5*IQR]`) with plain-English explanations, skipping identifiers and constant columns. |
| **What-If Simulator** | Zero-LLM interactive scenario sliders and Growth Opportunity rankings that never fabricate profit without cost or explicit margin inputs. |
| **Auth & RBAC** | Optional Supabase JWT authentication (`Admin`, `Analyst`, `Viewer`) with explicit `dataset_grants` and an Admin console (`/admin`). |
| **Observability & Eval** | Versioned query caching, structured timing logs, LLM-free rate tracking, `60` automated `pytest` cases, and real-world dataset validation. |

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide React, Motion
- **Backend:** FastAPI, Pydantic v2, Uvicorn, Python 3.13
- **Analytics & Predictive:** DuckDB 1.2, Pandas 2.2, NumPy, RapidFuzz
- **Reports & Auth:** ReportLab, Matplotlib (`Agg`), PyJWT, `@supabase/supabase-js`, SQLite
- **LLM Integration:** OpenAI-compatible SDK (Groq / OpenAI)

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

## How to Start the App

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
| **B13.** Evaluation framework | COMPLETED AND VERIFIED | `pytest` + `production_audit/` | 60 unit/integration tests + real-world benchmarks |

---

## Environment Configuration, Sample Datasets & Testing

- **Environment:** Copy `.env.example` to `.env` (never commit `.env`). Configure `LLM_*` for Groq/OpenAI fallback, `SUPABASE_*` + `AUTH_REQUIRED` for JWT auth, and `VITE_API_BASE_URL` + `CORS_ORIGINS` for production.
- **Sample Datasets (`sample_data/`):** `sales_data.csv`, `healthcare_visits.csv`, `student_performance.csv`, `customers.csv`, `orders.csv`, `sales_q1.csv`, `sales_q2.csv`.
- **Tests:** `. .\env.ps1; pytest backend/tests/ -q` (`60` tests) and `npm run build` in `frontend/`.
- **Deployment:** Deploy `backend/` as a single-worker (`--workers 1`) Docker service with persistent `/app/data` storage, and `frontend/` as a static Vite build on Vercel/Cloudflare Pages.
