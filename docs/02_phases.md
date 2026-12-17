# 02 — Development Phases & Roadmap (QUERYON)

> **Statuses:** `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED — NOT VERIFIED` | `TESTED` | `BLOCKED` | `HOLD`

---

## Phase 1 — CSV Data Analytics Platform (No LLM)
- **Objective:** Standalone deterministic CSV analytics (upload, validation, profiling, Data Explorer, adaptive dashboard, 4 Recharts types, data quality, IQR anomalies, Ocean Liquid Glass UI).
- **Estimated Effort:** 3–5 h | **Dependencies:** None | **Status:** `IMPLEMENTED — NOT VERIFIED` (Backend `TESTED` 13/13; Frontend built; browser screenshot capture pending Chrome remote debugging)
- [x] (`TESTED`) D: drive `.venv`, FastAPI + Pandas + DuckDB backend, 3 sample CSVs, 13 pytest cases
- [x] (`TESTED` build) Ocean Liquid Glass UI, `queryon-logo.svg`, cursive `Queryon` wordmark, 5 screens
- [ ] (`BLOCKED` — Chrome remote debugging unavailable) Visual browser verification & screenshots

## Phase 2 — Hybrid NLP & LLM-Assisted Query Engine
- **Objective:** Deterministic-first NLP + RapidFuzz column matching + Pydantic `QueryPlan` + parameterized DuckDB SQL + OpenAI tool-calling fallback + Assistant UI.
- **Estimated Effort:** 3–5 h | **Dependencies:** Phase 1 | **Status:** `TESTED` (Deterministic + Mock LLM; Live LLM `BLOCKED` without API key)
- [x] (`TESTED`) `normalizer.py`, `column_matcher.py` (RapidFuzz), `intent_parser.py`, `query_plan.py`, `query_validator.py`, `sql_builder.py`, `query_executor.py`, `answer_builder.py`
- [x] (`TESTED` mock) `llm_provider.py` (`OpenAILLMPlanner`) + `router.py` (`LLMUsageTracker`)
- [x] (`TESTED` build) `AssistantPanel.tsx` + quick floating dock + 19/19 pytest + 10/10 benchmark

## Phase 3 — Conversational Intelligence & Grounded AI Reasoning
- **Objective:** Floating globally accessible Q assistant, dataset-specific SQLite conversations, Dataset Intelligence Profile + semantic caching, broader intent routing (eliminating false clarifications), chart/dashboard-aware context, grounded reasoning, and controlled workflows.
- **Estimated Effort:** 3–4 h | **Dependencies:** Phase 2 | **Status:** `TESTED` (Live LLM API `BLOCKED` without `.env` `LLM_API_KEY`; deterministic + mocked fallback verified)
- [ ] (`BLOCKED` — No `LLM_API_KEY` in `.env`) 3.1 Verify live LLM config & grounded interpretation (`llm_provider.py`)
- [x] (`TESTED`) 3.2 SQLite persistence (`data/db/queryon.db`) updated for 1 primary conversation per `dataset_id` (`chat_store.py`)
- [x] (`TESTED`) 3.3–3.4 Automatic Dataset Intelligence Profile, semantic caching & broader intent routing (`intelligence.py`, `context_resolver.py`, `intent_parser.py`)
- [x] (`TESTED`) 3.5–3.6 Automated business insights, grounded diagnostics, and intelligent IQR anomaly explanations (`services/insights.py`, `anomaly.py`)
- [x] (`TESTED` build) 3.7 Simplified single-workspace layout + floating bottom-right Q assistant drawer + chart-aware context (`App.tsx`, `FloatingAssistant.tsx`)
- [x] (`TESTED`) 3.8–3.9 Analysis modes (`local` / `smart` / `deep`) & controlled multi-step agent workflow (`nlp/agent_workflow.py`)
- [x] (`TESTED`) 3.10 Regression tests, real-world UCI Online Retail (`50,000 × 8`) & Bike Sharing (`17,379 × 17`) validation, `INTERVIEW_PREP.md`, local commit

## Phase 4 — Interactive Analytics, Bonus Features & Optimization
- **Objective:** Power BI-style drag-and-drop Chart Studio, selected rows/columns scope, chart cross-filtering, custom pinned dashboard, multi-file joins, non-destructive data cleaning, HTML/CSV/SQL exports, query caching, LLM usage dashboard, structured logging, correlation analysis, and 30+ question evaluation.
- **Estimated Effort:** 3–4 h | **Dependencies:** Phase 3 | **Status:** `TESTED` (`28/28` pytest + 30-question benchmark + `vite build` pass)
- [x] (`TESTED` build) 4.1 Drag-and-drop Chart Studio (`ChartStudio.tsx`)
- [x] (`TESTED`) 4.2 Selected rows & columns analysis (`DataExplorer.tsx` + backend `_row_id` & scope filter)
- [x] (`TESTED` build) 4.3 Interactive chart cross-filtering (`App.tsx` shared filters)
- [x] (`TESTED`) 4.4 Custom dashboard pinning (`chat_store.py` SQLite table + `routes/pins.py`)
- [x] (`TESTED` build) 4.5–4.6 Smart suggested questions & answer actions (switch chart type, pin, copy SQL, export CSV)
- [x] (`TESTED`) 4.7 Multi-file DuckDB join builder (`services/joiner.py`)
- [x] (`TESTED`) 4.8 Non-destructive data cleaning workspace (`services/cleaner.py`)
- [x] (`TESTED`) 4.9 Level 1–3 Export reports (CSV, SVG, SQL, self-contained HTML print-to-PDF) (`services/exporter.py`)
- [x] (`TESTED`) 4.10 Session & dataset-version-scoped query cache (`nlp/cache.py`)
- [x] (`TESTED`) 4.11 & 4.13 LLM usage/performance panel & structured Python logging (`logging_config.py`)
- [x] (`TESTED`) 4.14–4.15 Correlation analysis (`services/analytics.py`) & 30-question evaluation suite (`test_phase4.py`)
- [ ] (`HOLD`) 4.12, 4.16–4.18 `HOLD`: Streaming responses, Forecasting, genuine Semantic Search, Enterprise Authentication, Scheduled email automation

## Phase 5 — Final Testing, Reliability & Submission
- **Objective:** Complete assignment audit, full regression + security tests, UI polish check, production README + demo script + Docker support, `INTERVIEW_PREP.md` Phase 5 section, local commit.
- **Estimated Effort:** 1–2 h | **Dependencies:** Phases 1–4 | **Status:** `COMPLETED` (Automated tests & submission artifacts ready; live LLM & manual screen recording pending user keys/recording)
- [x] (`TESTED`) 5.1 Complete PDF requirements audit (`docs/FEATURE_AUDIT.md`)
- [x] (`TESTED`) 5.2 Run all backend pytest suites (`35/35`), 30-question benchmark (`30/30`), and `tsc && vite build`
- [x] (`TESTED`) 5.3–5.4 Finalize `README.md`, `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `.dockerignore`, and 25s demo recording script
- [x] (`TESTED`) 5.5 Security review + `INTERVIEW_PREP.md` Phase 5 + local commit

## Phase 6 — UX Streamlining, Dataset Intelligence & Real-World Validation
- **Objective:** Remove duplicated sidebar (`DatasetSidebar.tsx`) & standalone assistant page (`AssistantPanel.tsx`), unify top bar (`FloatingNavigation.tsx`) + sticky bottom-right `Q` floating assistant (`FloatingAssistant.tsx`), cache per-dataset `DatasetIntelligenceProfile`, eliminate false clarification on descriptive/chart questions, and validate end-to-end against UCI Online Retail (`50,000 × 8`) and UCI Bike Sharing (`17,379 × 17`).
- **Status:** `COMPLETED` (`35/35` pytest passed; `npm run build` 0 errors; live LLM `BLOCKED` without `.env` key; Chrome DevTools screenshots `BLOCKED` because `DevToolsActivePort` not open)
- [x] (`TESTED`) Automatic cached `DatasetIntelligenceProfile` + metric/category ranking avoiding discrete ordinal codes (`analytics.py`, `insights.py`, `intelligence.py`)
- [x] (`TESTED`) Broad deterministic intents (`dataset_description`, `important_metrics`, `chart_explanation`, `correlation`, `conceptual_help`, `out_of_scope`, `derived_multiply` `Quantity * UnitPrice`) + `context_resolver.py` pronoun fix
- [x] (`TESTED` build) Top-bar dataset switcher + collapsible `FloatingAssistant` drawer + `DataExplorer` row/column scope + 1-chat-per-`dataset_id`
- [x] (`TESTED`) Real-world evaluation (`scripts/eval_realworld.py` + `test_phase6_realworld.py`) across Online Retail & Bike Sharing (`0` LLM calls, deterministic route)
- [ ] (`BLOCKED`) Live OpenAI/compatible LLM verification (requires user `.env` `LLM_API_KEY`) & Chrome DevTools automated screenshot capture


---

## PRODUCTION AUDIT — FINDINGS AND PROPOSED IMPROVEMENTS

> **Readiness:** `Requires important fixes` | **Full Reports:** `production_audit/AUDIT_REPORT.md` | **Status:** `AWAITING APPROVAL` (no application code modified during audit).

- **Confirmed Issues:** `AI-001` (`"average"` -> `"age"` substring match), `AI-002` (`WHERE` numeric/range filters polluting metrics), `AI-003` (`SUM(CustomerID)` / `"bitcoin_price"` -> `UnitPrice`), `BUG-001` (leading zeros `00123` -> `123` & `$15.82` text), `SEC-001`/`SEC-002` (`profile.filename` traversal string & `"default-session"` fallback), `AI-004`/`AI-005` (local paraphrase & chart-aware gaps), `CHART-001` (scatter `limit=25`).
- **Pending Verification:** Automated Chrome DevTools DOM/screenshot testing (`DevToolsActivePort` unavailable).
- **Proposed Phase Allocation:** Batch 1–2 (`Phase 6 Patch` — Security & Numerical Correctness, ~3 h), Batch 3–5 (`Phase 6 Polish` — NLP/Chart/Perf, ~2 h), Currency Parser & Data Dictionary (`Phase 7`, ~3.25 h).
