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
- [x] Full backend pytest suite passing (`43/43` across `test_phase1.py`–`test_phase7_remediation.py`) + 160-question benchmark rerun (`112` strict PASS, `42` verified INFO = `154/160` effective) + 50-question held-out eval (`50/50`)
- [x] Batches 1–5 audit remediation implemented (`SEC-001/002/003`, `BUG-001`, `AI-001..005`, `CHART-001`, `UX-001..003`, `PERF-001`) and documented in `production_audit/remediation/REMEDIATION_REPORT.md`
- [x] Frontend TypeScript & Vite production build passing (`1.41s`) + Docker files + `README.md` finalized
- [x] Complete `docs/INTERVIEW_PREP.md` (Phases 1–7) and `docs/FEATURE_AUDIT.md`
- [ ] Live Browser DOM verification & manual UI screenshots (`BLOCKED` — Chrome `DevToolsActivePort` not found in default profile)

## Final Productization Milestone (Landing Page, Supabase Auth, RBAC & 3-Panel Workspace)
- [x] **Cinematic Parallax Landing Page (`/`):** Full-screen rounded hero (`QUERYON` display wordmark, deep navy/charcoal/crimson/teal atmosphere), 6 scroll-storytelling scenes with `motion/react` (`useScroll`/`useTransform` + `prefers-reduced-motion`).
- [x] **Supabase Auth & Backend RBAC:** `@supabase/supabase-js` + `PyJWT` JWT verification (`auth.py`), `Admin` / `Analyst` / `Viewer` roles, explicit `dataset_grants`, `claim-session` migration, and `test_phase8_auth_rbac.py` (`45/45` total pytest passing).
- [x] **Julius-Style 3-Panel Workspace (`/app`) & Admin Console (`/admin`):** Dark charcoal `#202020` sidebar, central `CentralChatWorkspace` with inline Recharts & sticky composer, collapsible `RightContextPanel` (`Outline` | `Files` | `Evidence`), Flux color tokens, and protected `AdminPage`.
- [ ] **Supabase Live Credentials & Browser DOM Screenshots (`BLOCKED` / Pending User Config):** Add `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` to `frontend/.env` and `SUPABASE_URL` & `SUPABASE_JWT_SECRET` to `.env`; enable Chrome remote debugging (`chrome://inspect/#remote-debugging`) for automated DOM screenshots.
- [x] **Layout, Conversation Tree & 2-Section Landing Page:** Simplified `LandingPage.tsx` to 2 sections with `Great Vibes` connected script wordmark; centered `CentralChatWorkspace` (`max-w-[920px]`) & compact auto-expanding composer; date-grouped expandable `My analyses` tree in `WorkspacePage.tsx`; right panel collapsed by default (`Files | Evidence | Code | Runs`).
- [x] **Code Inspector, Tools Dropdown, Workflow Studio & Saved Prompts:** Added `code_generator.py`, `CodeInspector.tsx` (`SQL | Python | Query Plan` + `.sql`/`.py` download), `workflow_engine.py` (7 prebuilt + custom builder + real execution traces), `SavedPromptsPanel.tsx`, and `test_phase9_workflows_code_prompts.py` (`48/48` pytest passing, `vite build` `1.20s`).
- [x] **Final Assignment Compliance (`M01`–`M08`, PDFs, Multi-CSV Compare & 3 Workflow Cards):** Added conversational SQL/Pandas codegen (`context_resolver.py`, `intent_parser.py`), side-by-side comparison (`comparator.py`, `POST /api/datasets/compare`), genuine ReportLab + Matplotlib PDF reports (`pdf_reporter.py`, `GET /api/datasets/{id}/report.pdf`), 3 Workflow Studio cards (`Analysis to Code`, `Multi-Dataset Intelligence`, `Executive Report Studio`), 4 new sample CSVs (`customers.csv`, `orders.csv`, `sales_q1.csv`, `sales_q2.csv`), `README.md`, and `test_phase10_final_compliance.py` (`50/50` pytest passing).
- [x] **Multi-Chart Workspace, Chart Comparison, Custom PDFs & Auth Fixes:** Added independent multi-chart `ChartStudio.tsx` (`+ Add chart`, 1/2/3-col grid, per-card drag-and-drop/dropdown config, duplicate/reorder/remove, `localStorage` persistence), inline multi-chart NL cards in `CentralChatWorkspace.tsx`, `chart_comparator.py` (`POST /api/datasets/compare-charts`), custom/multi-chart/stats-only PDF reports (`POST /api/datasets/{id}/report.pdf`), `Visual Intelligence — Chart Comparison` (`wf_visual_intelligence`) workflow, workspace Account dropdown + full state-clearing `Sign out`, and LandingPage `Open workspace` + `Sign out` controls (`54/54` pytest passing, `vite build` passing).
- [ ] **Remaining Submission Deliverables (`BLOCKED` / Manual):** Live browser DOM screenshots & 10–30s demo video recording (`DevToolsActivePort` unavailable); Docker daemon build verification if Docker Desktop is installed.
