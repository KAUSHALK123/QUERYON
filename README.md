# QUERYON — Hybrid AI-Powered Data Analyst

**QUERYON** is a full-stack CSV data analytics application combining Power BI-style interactive data exploration with a deterministic-first hybrid NLP engine, DuckDB parameterized SQL execution, statistical IQR anomaly detection, and an Ocean Blue Liquid Glass interface.

> **Core Engineering Principle:** The LLM interprets complex natural language and plans structured queries; **Python, Pandas, and DuckDB perform 100% of the actual calculations.** Numbers are never invented by an LLM, and arbitrary LLM-generated Python code is never executed.

---

## Key Features

### Core Analytics & AI Capabilities (Mandatory)
- **Multi-CSV Upload & Validation:** Upload single or multiple `.csv` files (up to 10 MB / 100,000 rows per file, 5 datasets per session), reject binary/empty/malformed/blank-header/duplicate-header files, or load 3 bundled sample datasets (`sales_data.csv`, `student_performance.csv`, `healthcare_visits.csv`).
- **Dataset Intelligence Profile & Adaptive Overview:** Automatic cached domain/row/column understanding, schema-aware KPIs (prioritizing continuous metrics over integer codes), category distributions, monthly time trends, and automated non-causal business insights.
- **Data Explorer:** Paginated, searchable, sortable, and filterable table with semantic type badges, `NULL` markers, column scoping pills, and stable `_row_id` row selection for scoped querying.
- **Chart Studio (Bar, Line, Pie, Scatter):** Validated Recharts visualizations with column-type compatibility rules, drag-and-drop column pills + accessible dropdowns, cross-filtering, live chart-to-assistant sync, and SVG export.
- **Sticky Bottom-Right Q Assistant (`Local` / `Smart` / `Deep`):**
  - **1 Persistent Chat per Dataset:** Stored per `(session_id, dataset_id)` in SQLite (`data/db/queryon.db`), restoring automatically when switching datasets.
  - **Deterministic First (`0` LLM calls):** Question normalization, broad intents (`dataset_description`, `important_metrics`, `chart_explanation`, `correlation`, `derived_multiply`, `conceptual_help`), synonym mapping, and RapidFuzz column matching resolve queries in ~18–90 ms with **0 LLM calls**.
  - **Selective LLM Fallback:** OpenAI-compatible structured tool calling (`submit_query_plan`) sends schema-only metadata (never raw CSV rows).
  - **Controlled Deep Workflow:** Bounded multi-tool workflow (`<= 4` tools) with visible tool execution traces.
- **Conversational Memory & Multi-Chat Workspaces:** SQLite-persisted (`data/db/queryon.db`) chats with session ownership (`X-Session-ID`), context-aware follow-ups (`"Show its monthly trend"`, `"Compare it with South"`, `"Display that as a pie chart"`), and automatic context reset on dataset switch.
- **Explainable Provenance ("How this was calculated"):** Displays source dataset, row scope, columns, filters, executed DuckDB SQL + bound parameters (copyable), route badge, timing, and CSV export.
- **Data Quality & IQR Anomaly Detection:** Missing values, duplicate rows, constant columns, mixed text/number types, and 1.5× IQR outliers with boundary excess, implications, and limitations.

### Interactive Bonus & Differentiation Features
- **Multi-File DuckDB Join Builder:** Explicit `INNER` / `LEFT` joins with type checks and duplicate-key warnings.
- **Non-Destructive Data Cleaning Workspace:** Preview and save cleaned copies (`drop_duplicates`, `trim_whitespace`, `fillna` mean/median) without modifying original CSVs.
- **Self-Contained HTML Report Export:** Print-to-PDF analytical report reusing deterministic KPIs, insights, quality findings, and anomalies (0 LLM calls).
- **Versioned Query Caching & Cost Telemetry:** Session + dataset-version cache with hit/miss tracking, LLM-free rate calculation, and structured privacy-safe logging (`data/logs/queryon.log`).
- **Pearson Correlation Matrix:** Linear association analysis with explicit non-causation notice.

---

## Architecture

```mermaid
flowchart LR
    User["User (Browser)"] --> UI["React + TypeScript + Recharts (Liquid Glass UI)"]
    UI -->|"HTTP + X-Session-ID"| API["FastAPI Backend"]
    API --> Val["CSV Validator & Profiler (Pandas)"]
    API --> Store["SessionStore (RAM + data/uploads/)"]
    API --> ChatDB["SQLite Chat & Pin Store (data/db/queryon.db)"]
    API --> Cache["QueryCache (Session + Version)"]
    Cache --> NLP["Hybrid NLP Router (Normalizer + RapidFuzz + Context Resolver)"]
    NLP -->|Deterministic Plan| ValPlan["Pydantic Plan Validator"]
    NLP -->|"Fallback (Schema-Only)"| LLM["OpenAI-Compatible Tool Calling"]
    LLM --> ValPlan
    ValPlan --> SQL["Parameterized DuckDB SQL Compiler"]
    SQL --> DuckDB["DuckDB (:memory:) + Pandas Analytics"]
    DuckDB --> UI
```

---

## Technology Stack
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide React
- **Backend:** Python 3.13, FastAPI, Pydantic v2, Pandas, DuckDB, RapidFuzz, Official `openai` SDK, SQLite (`sqlite3`)
- **Testing:** Pytest, HTTPX (`TestClient`)

---

## Setup & Run Instructions (Windows PowerShell / D: Drive Isolated)

### Quick Launch (Recommended after setup)
Double-click `run.bat` or run `.\run.bat` from the project root to start both the FastAPI backend (`127.0.0.1:8000`) and Vite frontend (`127.0.0.1:5173`) with `env.ps1` `D:` drive isolation and open the app automatically.

### Manual Setup & Run
1. **Configure D: drive environment isolation** (required before any install or run command):
   ```powershell
   . .\env.ps1
   ```
2. **Backend setup & start:**
   ```powershell
   C:\Python313\python.exe -m venv .venv
   .\.venv\Scripts\pip.exe install -r backend\requirements.txt
   Copy-Item .env.example .env  # Optional: add LLM_API_KEY for live LLM fallback
   .\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --reload --port 8000
   ```
3. **Frontend setup & start:**
   ```powershell
   Set-Location frontend
   npm install
   .\node_modules\.bin\vite.cmd --host 127.0.0.1 --port 5173
   ```
4. **Open in browser:** `http://127.0.0.1:5173/`

### Optional Docker Setup (Included for Reviewer Convenience)
```bash
docker compose up --build
```

---

## Verification & Evaluation Results
- **Automated Test Suite (`pytest`):** **35 / 35 passed** across `test_phase1.py` through `test_phase6_realworld.py` (including real-world UCI Online Retail & Bike Sharing validation).
- **30-Question Representative Evaluation Benchmark:** **30 / 30 passed** (`29` deterministic answers + `1` expected ambiguity clarification, **0 LLM calls** across `sales_data.csv`, `student_performance.csv`, and `healthcare_visits.csv`).
- **Real-World Dataset Validation (`scripts/eval_realworld.py`):**
  - **UCI Online Retail (`online_retail_50k.csv`, 50,000 × 8, 4.28 MB):** Upload+profile `3.28s`, cached intelligence `5.1ms`, quality/anomaly checks `~1.1s`, all 11 benchmark prompts (`"What is this dataset about?"`, unique invoices `15,996`, top 5 countries, derived `Quantity * UnitPrice`, chart explanation, patterns) answered deterministically in `18–88 ms` (`0` LLM calls for core SQL/insights).
  - **UCI Bike Sharing (`bike_sharing_hour.csv`, 17,379 × 17, 1.10 MB):** Upload+profile `1.15s`, total rentals `3,292,679`, peak hour `17` (`461.45` avg), temp-rental Pearson `r = 0.405`, 6-turn contextual follow-up thread, and clean dataset-scoped conversation isolation (`retail` vs `bike`) all verified with `0` LLM calls.
- **Frontend Production Build:** `tsc && vite build` succeeded with 0 errors (`built in 1.09s`).
- **Live LLM Status:** **Blocked / Not Live-Verified** because `.env` has no `LLM_API_KEY`. Copy `.env.example` -> `.env` and configure `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL=gpt-4o-mini` to test live fallback.
- **Automated Visual Screenshots:** **Blocked** because Chrome remote debugging (`DevToolsActivePort`) was unavailable; open `http://127.0.0.1:5173/` manually in your browser.

---

## Known Limitations & Assumptions
- **Browser Session Identity:** Uses `X-Session-ID` from `localStorage` rather than multi-user login/authentication (`HOLD`).
- **In-Memory Dataset Store:** Active DataFrames live in backend RAM (`SessionStore`), so restarting the backend clears active dataset references even though raw CSVs stay on disk in `data/uploads/` and chats stay in SQLite `data/db/queryon.db`.
- **Demo Caps:** Comma-delimited CSVs up to 10 MB / 100,000 rows, max 5 datasets per session.
- **`HOLD` Bonus Features:** Time-series forecasting, genuine embedding-based semantic search, enterprise authentication, SSE streaming, and scheduled email automation are intentionally held outside the 2-day scope.

---

## 10–30 Second Demo Recording Script
*(Automated Chrome screenshot/video capture was blocked because Chrome remote debugging `DevToolsActivePort` was not active. Use this script to record the 25-second submission video at `http://127.0.0.1:5173/`:)*
1. **0–5s:** Open Upload workspace, load `sales_data.csv`, show the compact top bar, Dataset Intelligence card, Overview KPIs & Monthly Trend chart.
2. **5–12s:** Click the sticky bottom-right **Q** assistant button, ask *"What is this report about?"* (immediate grounded answer, no clarification), then ask *"Which region generated the highest revenue?"* (`North` `47,100`) and expand **How This Was Calculated** to inspect exact DuckDB SQL.
3. **12–18s:** Ask follow-up *"Show its monthly trend"* to demonstrate contextual memory + Recharts line chart, or open **Chart Studio** from Overview and ask *"Explain the current chart."*
4. **18–25s:** Switch to **Data Quality** to show IQR anomaly detection (`revenue = 45,000`) and bounds explanation.
