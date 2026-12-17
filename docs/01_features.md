# 01 — Features & Priorities (QUERYON)

> **Primary Source:** Digital Back Office Ltd. — AI Engineer Assignment (2-page PDF) and `prd/01_features.md`.  
> **Classification:** `MUST` (Mandatory assignment), `SHOULD` (Valuable bonus), `WOW` (Differentiation), `HOLD` (Defer unless time remains).

---

## 1. MUST — Mandatory Assignment Core Features

| ID | Feature | Purpose & Technique | Phase | Status | Limitations |
|---|---|---|---|---|---|
| M01 | **CSV Upload & Validation** | Multi-CSV upload, format/header/size checks (`csv.reader` + Pandas) | Phase 1 | `TESTED` (Backend) / Built (UI) | Max 10 MB, 100k rows, comma delimiter |
| M02 | **Natural-Language Question Answering** | Hybrid deterministic NLP (`RapidFuzz` + rules) + LLM fallback -> DuckDB SQL | Phase 2 | `TESTED` (Deterministic + Mock LLM) | Live LLM key not configured |
| M03 | **Business Insights & Summaries** | Auto-calculated KPIs, category winners, time trends, concentration & narrative | Phase 1 + 3 | `IN PROGRESS` | Causal claims strictly excluded |
| M04 | **Chart Generation** | Bar, Line, Pie, Scatter via DuckDB + Recharts with axis validation | Phase 1 | `TESTED` (Backend) / Built (UI) | Pie/Bar capped at 25 categories |
| M05 | **Generate SQL** | Exact parameterized DuckDB SQL + bound parameters with copy button | Phase 2 | `TESTED` | SQL-only (no Python exec sandbox) |
| M06 | **Anomaly Detection & Explanations** | 1.5× IQR outlier detection + boundary excess, implications & limitations | Phase 1 + 3 | `IN PROGRESS` | Global univariate IQR only |
| M07 | **Explain Reasoning ("How this was calculated")** | Provenance panel (dataset, scope, filters, SQL/Pandas, route, timing) | Phase 3 | `NOT STARTED` | Shows provenance, not chain-of-thought |
| M08 | **Session Conversation Context** | Structured per-chat analytical memory for follow-ups ("its trend", "as a bar chart") | Phase 3 | `NOT STARTED` | Browser session IDs, no user accounts |
| E01 | **Application Foundation & Error Handling** | Modular React + FastAPI, limits, timeouts, loading/error states | Phase 1–3 | `TESTED` | Single-process backend |
| E02 | **Testing & Evaluation** | Pytest suites + known-answer fixtures + security tests | Phase 1–5 | `IN PROGRESS` | Live browser screenshots pending |
| E03 | **Documentation & Submission** | README, architecture diagrams, sample CSVs, demo script/video | Phase 5 | `IN PROGRESS` | Demo video pending manual recording |

---

## 2. Assignment Bonus Features (SHOULD / HOLD)

| Assignment Bonus | Target Phase | Priority | Implementation Technique & Libraries | Current Status |
|---|---|---|---|---|
| **Multi-file analysis** | Phase 4 | `SHOULD` | DuckDB `INNER` / `LEFT JOIN` builder with key validation (`services/joiner.py`) | `TESTED` |
| **Dashboard generation** | Phase 1 + 4 | `SHOULD` | Adaptive dashboard (P1) + SQLite custom pinned dashboard (P4) | `TESTED` |
| **Data quality checks** | Phase 1 + 4 | `SHOULD` | Missing %, duplicates, constant/mixed types (P1) + non-destructive cleaning (P4) | `TESTED` |
| **Forecasting** | Phase 4 | `HOLD` | Simple baseline deferred unless mandatory scope finishes early | `HOLD` |
| **Agentic workflows** | Phase 3 | `SHOULD` | Controlled multi-step tool loop (`max_tool_calls=4`, visible stages) | `TESTED` |
| **Tool calling** | Phase 2 + 3 | `SHOULD` | `openai` structured tool calling (`submit_query_plan` + agent tools) | `TESTED` (Mock P2) |
| **Semantic search** | Phase 4 | `HOLD` | Deferred (RapidFuzz is string similarity, not semantic search) | `HOLD` |
| **Caching** | Phase 4 | `SHOULD` | Session + dataset-version-scoped result cache with invalidation (`nlp/cache.py`) | `TESTED` |
| **Authentication** | Phase 4 | `HOLD` | Deferred (browser `X-Session-ID` ownership checks used instead) | `HOLD` |
| **Export reports** | Phase 4 | `SHOULD` | CSV table export, SVG chart export, SQL export, self-contained HTML print-to-PDF report | `TESTED` |
| **Streaming responses** | Phase 4 | `HOLD` | Kept on `HOLD` in favor of reliable non-streaming responses without artificial typing animation | `HOLD` |
| **Observability / Logging** | Phase 4 | `SHOULD` | Python `logging` structured logs to `data/logs/queryon.log` (no CSV rows or API keys) | `TESTED` |
| **Evaluation framework** | Phase 2 + 4 + 5 | `SHOULD` | 30-question representative benchmark across 3 sample CSVs | `TESTED` |

---

## 3. Additional Product Features (SHOULD / WOW / HOLD)

| Feature | Priority | Phase | Purpose & Notes |
|---|---|---|---|
| **Independent chat workspaces & SQLite history** | `SHOULD` / `WOW` | Phase 3 | Multi-chat sidebar persisted in `data/db/queryon.db` with `X-Session-ID` ownership |
| **AI Analysis Modes (Local / Smart / Deep)** | `WOW` | Phase 3 | `Local` = 0 LLM calls; `Smart` = hybrid default; `Deep` = bounded multi-step workflow |
| **Smart suggested questions** | `SHOULD` | Phase 2 + 4 | Schema-aware deterministic templates (never hardcoded sales prompts) |
| **Drag-and-drop Chart Studio** | `SHOULD` / `WOW` | Phase 4 | Native HTML5 column drag-and-drop into X/Y/Filter + accessible dropdowns |
| **Selected row & column analysis** | `SHOULD` / `WOW` | Phase 4 | Checkbox selection in Data Explorer + `entire` / `filtered` / `selected` scopes |
| **Interactive chart cross-filtering** | `SHOULD` | Phase 4 | Click category bar/slice to filter dashboard/charts with reset chip |
| **Custom dashboard pinning** | `SHOULD` / `WOW` | Phase 4 | Pin KPIs/charts/answers to SQLite per session |
| **Analytical answer actions** | `SHOULD` | Phase 4 | Visualize, switch chart type, explain, pin, copy SQL, export CSV |
| **Data cleaning workspace** | `SHOULD` | Phase 4 | Preview + non-destructive cleaned dataset version (`fillna`, `drop_duplicates`, `strip`) |
| **Correlation analysis** | `WOW` | Phase 4 | Pandas numerical correlation matrix/heatmap with non-causation note |
| **LLM usage & performance dashboard** | `WOW` | Phase 4 | Tracks total questions, route counts, tokens, cache hits, and LLM-free rate |
| **External scheduled/email automation** | `HOLD` | Future | Deferred; downloadable report covers assignment need |
