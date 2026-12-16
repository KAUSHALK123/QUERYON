# 01 — Features & Priorities

> **Primary Source:** Digital Back Office Ltd. — AI Engineer Assignment (2-page PDF) and `prd/01_features.md`.
> **Rule:** Never silently remove mandatory assignment requirements.

## 1. MUST — Core Features (Assignment Page 1)

| ID | Feature | Description | Phase |
|---|---|---|---|
| M01 | **CSV Upload & Validation** | Upload one or more CSVs in a session; validate format, encoding, size, non-empty, headers; show names, dimensions, columns, types, preview; select/remove active dataset. | Phase 1 |
| M02 | **Natural-Language Question Answering** | Ask business questions (e.g., "Which region generated the highest revenue?") and receive calculated answers grounded in DuckDB/Pandas via deterministic NLP + LLM fallback (`Phase 2 Implemented`). | Phase 2 |
| M03 | **Business Insights & Summaries** | Generate dataset overview and insights (top/bottom groups, totals, averages, time changes) from computed statistics. | Phase 1 (stats) / Phase 3 (AI summaries) |
| M04 | **Chart Generation** | Interactive Bar, Line, Pie, and Scatter charts rendered with **Recharts** (reconciled from earlier Plotly.js note) with axis compatibility validation and point/category limits. | Phase 1 |
| M05 | **Generate SQL (and/or Pandas)** | Display exact validated SQL and bound parameters behind an answer with copy support (`Phase 2 Implemented`). | Phase 2 |
| M06 | **Anomaly Detection with Explanations** | IQR-based numeric outlier detection (`Q1 - 1.5*IQR`, `Q3 + 1.5*IQR`), showing affected rows, column, value, bounds, and reason (excluding IDs/nulls, handling small/constant columns). | Phase 1 (IQR) / Phase 3 (AI explanations) |
| M07 | **Explain Reasoning Behind Responses** | Concise "How this was calculated" section (dataset, metric, aggregation, filters, supporting numbers, assumptions). | Phase 3 |
| M08 | **Session Conversation Context** | Support follow-ups ("Show that as a pie chart", "Only for 2025") with bounded server-side session state, resetting on dataset switch. | Phase 3 |

## 2. MUST — Engineering & Submission Work (Assignment Page 2)

| ID | Work | Description | Phase |
|---|---|---|---|
| E01 | **Application Foundation & Error Handling** | Modular React + FastAPI codebase, session isolation, input limits, timeouts, loading/empty/error states, server-side API keys. | Phase 1–2 |
| E02 | **Testing** | Pytest suite with known-answer CSV fixtures + manual E2E verification of all core flows. | Phase 1 & Phase 5 |
| E03 | **Documentation & Delivery** | GitHub repo, README, `.env.example`, architecture diagram, sample CSVs, screenshots, 10–30s demo video. | Phase 5 |

## 3. SHOULD — High-Value Bonuses

| ID | Feature | Description | Phase |
|---|---|---|---|
| S01 | **Data Quality Checks** | Missing counts/%, duplicate rows, inferred types, constant columns, suspicious type inconsistencies. | Phase 1 |
| S02 | **Observability / Logging** | Structured logging with request IDs, task type, duration, status, and errors (without raw CSV rows or secrets). | Phase 4 |
| S03 | **Lightweight Evaluation Framework** | 10–20 representative questions with expected numeric results, chart types, or refusal behavior. | Phase 4 |

## 4. WOW — Optional Differentiation (Implement Only If Time Permits)

| ID | Feature | Description | Phase |
|---|---|---|---|
| W01 | **Answer Evidence Drawer** | Expandable panel showing exact result table, dataset, matching source row count, and SQL/parameters. | Phase 4 |
| W02 | **Metric Clarification Chips** | Selectable interpretations when a business question is genuinely ambiguous. | Phase 4 |
| W03 | **Dataset-Aware Starter Questions** | Clickable example prompts tailored to the active CSV's detected columns. | Phase 4 |
| W04 | **Answer-Specific Data Coverage Warning** | Warning when a metric has missing values in the matching rows. | Phase 4 |

## 5. Explicit Scope Decisions (Deferred)
- Cross-file joins, separate dashboard builder, forecasting, multi-agent workflows, native provider tool calling, semantic search/vector DBs, user authentication, report exports, and streaming responses are deferred unless time permits after all MUST items are complete.
