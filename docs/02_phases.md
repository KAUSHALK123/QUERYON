# 02 — Development Phases & Roadmap

> **Statuses:** `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED — NOT VERIFIED` | `TESTED` | `BLOCKED`
> Only mark tasks as `TESTED` after actually running and verifying them.

---

## Phase 1 — CSV Data Analytics Platform (No LLM)
- **Objective:** Build a standalone, deterministic data analytics platform (upload, validation, profiling, interactive preview, adaptive dashboard, 4 chart types, data quality checks, IQR anomaly detection).
- **Features:** M01, M04 (backend + UI), M06 (IQR engine), S01 (data quality), E01 (foundation), E02 (unit tests).
- **Estimated Effort:** 3–5 hours
- **Dependencies:** None (strict `D:` drive isolation via `env.ps1`).
- **Current Status:** `IMPLEMENTED — NOT VERIFIED` (Backend `TESTED` 13/13; Frontend built & integrated; live browser visual verification pending Chrome DevTools connection)

### Phase 1 Implementation Checklist
- [x] (`TESTED`) Set up Python 3.13 `.venv` on `D:` and install backend dependencies (`fastapi`, `uvicorn`, `pandas`, `duckdb`, `pydantic`, `python-multipart`, `pytest`, `httpx`)
- [x] (`TESTED`) Create sample CSV datasets in `sample_data/` (`sales_data.csv`, `student_performance.csv`, `healthcare_visits.csv`) with known expected values
- [x] (`TESTED`) Implement backend config & session isolation (`backend/app/config.py`, `backend/app/session_store.py`)
- [x] (`TESTED`) Implement CSV validation & ingestion (`backend/app/services/csv_validator.py`)
- [x] (`TESTED`) Implement dataset profiling & type detection (`backend/app/services/profiler.py`)
- [x] (`TESTED`) Implement adaptive dashboard analytics (`backend/app/services/analytics.py`)
- [x] (`TESTED`) Implement chart data generator for Bar, Line, Pie, Scatter (`backend/app/services/charts.py`)
- [x] (`TESTED`) Implement data quality checks (`backend/app/services/data_quality.py`)
- [x] (`TESTED`) Implement IQR anomaly detection (`backend/app/services/anomaly.py`)
- [x] (`TESTED`) Implement FastAPI routes & bundled sample-loader (`backend/app/main.py`, `backend/app/routes/datasets.py`)
- [x] (`TESTED`) Write & run pytest suite verifying all 3 sample datasets and edge cases (13/13 passed)
- [x] (`TESTED`) Confirm charting library (`Recharts`) and inspect user UI reference images
- [x] (`TESTED` build) Scaffold React + TypeScript + Tailwind + Recharts + Lucide frontend and implement all 5 Liquid Glass screens (`UploadWorkspace`, `AnalyticsOverview`, `DataExplorer`, `ChartStudio`, `DataQualityView`)
- [x] (`TESTED` build) Refine Queryon branding (`queryon-logo.svg` liquid glass Q logo & favicon, `Dancing Script` cursive wordmark) and complete `docs/FEATURE_AUDIT.md`
- [ ] (`BLOCKED` — Chrome remote debugging unavailable) Verify end-to-end frontend + backend integration visually in browser and capture screenshots

### Phase 1 Acceptance Criteria
- Multiple CSVs can be uploaded, listed, switched, and removed with session isolation. (Backend `TESTED`)
- Invalid CSVs (empty, malformed, non-CSV, duplicate/blank headers, oversized) are rejected with clear errors. (Backend `TESTED`)
- Data preview supports pagination, search, sorting, and filtering. (Backend `TESTED`)
- Dashboard adapts to different schemas (sales, students, healthcare) using real calculations. (Backend `TESTED`)
- All 4 chart types (Bar, Line, Pie, Scatter) validate column compatibility and render real data. (Backend `TESTED`)
- Missing values, duplicates, constant columns, and IQR anomalies are detected and explained. (Backend `TESTED`)
- Zero LLM calls made in Phase 1. (`TESTED`)

---

## Phase 2 — Natural Language Processing & Query Engine
- **Objective:** Answer natural-language questions accurately using deterministic planning first and structured LLM fallback when needed, compiling to parameterized DuckDB SQL.
- **Features:** M02, M05
- **Estimated Effort:** 3–5 hours
- **Dependencies:** Phase 1 complete + user approval of NLP strategy & LLM provider.
- **Current Status:** `IMPLEMENTED — VERIFIED` (19/19 pytest + 10/10 evaluation + frontend build pass; live LLM key not configured so LLM fallback verified via mock provider)
- [x] (`TESTED`) Implement question normalizer (`normalizer.py`) and ordered column matcher with RapidFuzz (`column_matcher.py`)
- [x] (`TESTED`) Implement deterministic intent & rule-based planner (`intent_parser.py`)
- [x] (`TESTED`) Implement shared Pydantic `QueryPlan` & validator (`query_plan.py`, `query_validator.py`)
- [x] (`TESTED`) Implement parameterized DuckDB SQL compiler & executor (`sql_builder.py`, `query_executor.py`, `answer_builder.py`)
- [x] (`TESTED` with mock / key-unavailable handling) Implement OpenAI-compatible structured tool-calling fallback & usage tracker (`llm_provider.py`, `router.py`)
- [x] (`TESTED` build) Implement `AssistantPanel.tsx`, quick question dock, route badges, and copyable SQL evidence drawer
- [x] (`TESTED`) Write pytest cases for query validation, SQL injection safety, ambiguity clarification, and known answers (`test_phase2.py`)

## Phase 3 — Intelligent AI Analyst
- **Status:** `NOT STARTED`
- **Dependencies:** Phase 2 complete + user approval.

## Phase 4 — Trust, Optimization & Differentiation
- **Status:** `NOT STARTED`
- **Dependencies:** Phase 3 complete + user approval.

## Phase 5 — Testing, Documentation & Submission
- **Status:** `NOT STARTED`
- **Dependencies:** Phases 1–3 complete.
