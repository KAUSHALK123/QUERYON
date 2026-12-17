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
- [x] Add 3 sample CSV datasets to `sample_data/` (`sales_data.csv`, `student_performance.csv`, `healthcare_visits.csv`) and validate external UCI Online Retail (`50,000 × 8`) & UCI Bike Sharing (`17,379 × 17`) in `real_world_data/`
- [x] Streamline UI (`FloatingNavigation.tsx`, slim `WorkspaceSidebarRail.tsx`, bright center Chart Studio canvas, non-sticky `Q` toggle & adjacent right AI sidebar) & add cached `DatasetIntelligenceProfile` (`services/intelligence.py`)
- [x] Full backend pytest suite passing (`36/36` across `test_phase1.py`–`test_phase6_realworld.py`) + 30-question NLP benchmark (`30/30`) + 23 real-world UCI queries
- [x] Frontend TypeScript & Vite production build passing + Docker files + `README.md` finalized
- [x] Complete `docs/INTERVIEW_PREP.md` (Phases 1–6) and `docs/FEATURE_AUDIT.md`
- [ ] Manual UI screenshots & 10–30s demo video recording (user action; Chrome `DevToolsActivePort` unavailable)
- [ ] Live LLM API test in `.env` with `LLM_API_KEY` (user credential required)
