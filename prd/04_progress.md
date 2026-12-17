# 04 — Project Progress Checklist

> **Rule:** Update this file after completing each feature.

## Phase 0: Project Setup & Planning
- [x] Create project directory structure on `D:` (`D:\PROJECTS\DIGI-BACK-assignment`)
- [x] Create `env.ps1` for strict `D:` drive isolation (`.venv`, `.cache`, `.tmp`, `data`)
- [x] Create `AGENTS.md` with project rules and PRD-first workflow
- [x] Create `.gitignore`, `.env.example`, `README.md`, and `sample_data/`
- [x] Create initial `prd/` planning documents (`00` through `08`)

## Phase 1: Decisions & Design Approvals
- [x] Phase 1 Backend stack active (`FastAPI`, `Pandas`, `DuckDB`, `Pytest`) — see `docs/03_architecture.md`
- [x] Confirm frontend charting library (`Recharts`)
- [x] Share UI design screenshots before building frontend screens (`prd/06_frontend.md`)

## Phase 2: Feature Implementation (Phases 1–3 Implemented & Tested)
- [x] **F1:** CSV File Upload & Validation (Backend `TESTED`, Frontend built)
- [x] **F2:** Dataset Profiling & Schema Preview (Backend `TESTED`, Frontend built)
- [x] **F3:** Natural Language Querying (AI Analyst) (`Phase 2–3 Tested`)
- [x] **F4:** Structured Results & Explanations (`Phase 3 Provenance & Grounded Insights Tested`)
- [x] **F5:** Conversation / Query History (`Phase 3 SQLite Multi-Chat & Context Memory Tested`)
- [x] **F6:** Data Visualization (Charts) (Backend `TESTED`, Recharts Frontend built)
- [x] **F7:** Dataset Management (Backend `TESTED`, Frontend built)
- [x] **S01 / M06:** Data Quality Checks & IQR Anomaly Detection with Explanations (`TESTED`)

## Phase 3: Testing & Assignment Polish
- [x] Add 3 sample CSV datasets to `sample_data/` (`sales_data.csv`, `student_performance.csv`, `healthcare_visits.csv`)
- [x] Backend pytest suite passing (`12/12` in `backend/tests/test_phase1.py`)
- [x] Update `docs/LEARNING.md` and `prd/05_components.md` for interview walkthrough
