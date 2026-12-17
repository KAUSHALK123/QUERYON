# QUERYON — AI-Powered Data Analyst

**Your data. Your questions. Real answers.**

QUERYON is a trustworthy, hybrid AI-powered CSV data analytics platform. Upload one or more CSV datasets, ask business questions in plain English, and receive **SQL/Pandas-verified calculations**, interactive visualizations, reproducible SQL and Python code, statistical anomaly explanations, multi-dataset comparisons/joins, and downloadable PDF reports.

> **Core Engineering Principle:** The LLM interprets complex questions and explains results. **DuckDB and Pandas perform 100% of numerical calculations.** The LLM never invents numbers or executes arbitrary generated code.

---

## Key Features

- **Multi-CSV Upload & Validation (`M01`):** Batch upload, drag-and-drop, UTF-8/Latin-1 decoding, duplicate/blank header rejection, leading-zero string preservation (`00123`), and currency/percentage quality warnings.
- **Hybrid Natural-Language Query Engine (`M02`, `M08`):** Deterministic NLP (`re` + `RapidFuzz` + word-boundary matching + completeness gate) handles standard aggregations, filters, rankings, trends, and follow-ups with **0 LLM calls**, routing complex phrasing to an OpenAI-compatible/Groq structured tool-calling planner.
- **Business Insights & Explainability (`M03`, `M07`):** Cached `DatasetIntelligenceProfile`, automated insights, and `"How this was calculated"` provenance (dataset, columns, filters, aggregation, method, executed SQL, bound params, assumptions).
- **Interactive Charts & Drag-and-Drop Chart Studio (`M04`):** Inline conversational Bar, Line, Pie, and Scatter charts + full Chart Studio with searchable fields, cross-filtering, and 500-point scatter cap.
- **Conversational SQL & Python Code Generation (`M05`):** Ask `"Generate SQL for this analysis"` or `"Generate Pandas code for this analysis"` directly in chat (or open the Code Inspector) with `.sql` and `.py` downloads.
- **IQR Anomaly Detection (`M06`):** `1.5 × IQR` outlier detection with bounds `[Q1 - 1.5*IQR, Q3 + 1.5*IQR]`, affected rows, and statistical limitations.
- **Multi-CSV Comparison & Validated Joins (`B01`):** Side-by-side metric/quality/trend comparison (`POST /api/datasets/compare`) and DuckDB `INNER`/`LEFT` joins (`POST /api/datasets/join`).
- **Professional PDF Reports (`B10`):** ReportLab + Matplotlib PDF reports (`GET /api/datasets/{id}/report.pdf`) with KPI tables, numeric summaries, embedded charts, data quality, IQR anomalies, and SQL appendix.
- **Workflow Studio & Saved Prompts (`B05`):** Prebuilt workflows (`Analysis to Code`, `Multi-Dataset Intelligence`, `Executive Report Studio`, `Complete Dataset Analysis`, `Data Health Check`, `Business Performance Analysis`, `Statistical Analysis`, `Data Cleaning Preview`), custom ordered builder, real execution traces, and reusable Saved Prompts.
- **Supabase Auth & RBAC (`B09`):** JWT verification (`Admin`, `Analyst`, `Viewer`) with explicit `dataset_grants` and `/admin` console.

---

## System Architecture

```mermaid
flowchart LR
    U[User Browser] --> FE[React + Vite + Tailwind + Recharts]
    FE -->|Bearer JWT + X-Session-ID| API[FastAPI Backend]
    API --> AUTH[Supabase JWT & RBAC Guard]
    AUTH --> CSV[CSV Validator & Profiler]
    AUTH --> NLP[Hybrid NLP Router]
    NLP -->|Standard Queries| DET[Deterministic Planner]
    NLP -->|Complex Queries| LLM[Groq / OpenAI Tool Calling]
    DET --> VAL[Pydantic Plan Validator]
    LLM --> VAL
    VAL --> DUCK[DuckDB Parameterized SQL]
    CSV --> PD[Pandas Analytics / IQR / Quality]
    VAL --> CODE[Reproducible SQL & Pandas CodeGen]
    PD --> PDF[ReportLab + Matplotlib PDF]
    DUCK --> DB[(SQLite: Chats, Pins, Users, Workflows, Prompts)]
```

---

## Quick Start (Local D: Drive / Windows)

```powershell
# 1. Configure environment isolation
. .\env.ps1

# 2. Backend setup & run
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Copy-Item .env.example .env   # Add LLM_API_KEY and optional SUPABASE_* keys
.\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 127.0.0.1 --port 8000

# 3. Frontend setup & run (new terminal)
. .\env.ps1
Set-Location frontend
Copy-Item .env.example .env   # Add VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY if using Supabase Auth
npm install
npm run dev
```

### Docker Startup

```bash
cp .env.example .env
docker compose up --build
```

---

## Sample Datasets & Demo Questions

Bundled in `sample_data/`:
- `sales_data.csv` — Orders with dates, regions, products, customers, revenue, profit, missing values, duplicates, and an outlier.
- `customers.csv` & `orders.csv` — Related tables for `customer_id` SQL `INNER`/`LEFT` JOINs.
- `sales_q1.csv` & `sales_q2.csv` — Compatible quarterly datasets for side-by-side comparison.
- `healthcare_visits.csv` & `student_performance.csv` — Non-sales domain datasets.

Try all 6 assignment questions on `sales_data.csv`:
1. *"Which region generated the highest revenue?"*
2. *"Show monthly sales trends."*
3. *"Which products are underperforming?"*
4. *"What are the top five customers?"*
5. *"Generate SQL for this analysis."* (followed by *"Generate Pandas code for this analysis."*)
6. *"Detect anomalies in the dataset."*

---

## Verified Test Results & Status

- **Backend Pytest Suite:** `50 / 50` passing across `backend/tests/test_phase1.py` – `test_phase10_final_compliance.py`.
- **Frontend Build:** `tsc && vite build` passing (`0` TypeScript/Vite errors).
- **Production Audit Rerun (`160Q`):** `112 / 160` strict PASS (`154 / 160` = `96.25%` classified effective), `50 / 50` (`100%`) held-out eval, `73%` LLM token reduction (`21,337 -> 5,848`).
- **Live Browser DOM Screenshots & Video Recording:** **`BLOCKED`** (`DevToolsActivePort` not active in this environment; manual browser walkthrough & 10–30s screen recording pending user action).
- **On Hold (`HOLD`):** Lightweight forecasting (`B04`), embedding-based semantic search (`B07`), token SSE streaming (`B11`), arbitrary Python/R execution.
