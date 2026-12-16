# Project Progress Log

## Current Phase
**Phase 2 — Hybrid NLP & LLM-Assisted Query Engine (`IMPLEMENTED — VERIFIED`)**

## Completed Tasks
- Implemented deterministic NLP pipeline (`backend/app/nlp/`): `normalizer.py`, `column_matcher.py` (exact -> normalized -> phrase -> synonym -> RapidFuzz), `intent_parser.py`, `query_plan.py`, `query_validator.py`, `sql_builder.py`, `query_executor.py`, `answer_builder.py`.
- Implemented OpenAI-compatible structured tool-calling LLM fallback (`llm_provider.py`) with schema-only grounding (`build_schema_prompt`) and thread-safe `LLMUsageTracker` (`router.py`).
- Added API endpoints: `POST /api/datasets/{id}/query`, `GET /api/datasets/{id}/suggestions`, `GET /api/datasets/nlp/usage`.
- Implemented Phase 2 Frontend (`frontend/src/components/AssistantPanel.tsx` + floating quick question dock in `App.tsx`) with route badges (`Deterministic Analysis` / `LLM-Assisted Analysis`), dataset-aware starter questions, clarification chips, embedded Recharts charts, and copyable SQL evidence drawer.

## Tests Executed & Actual Results
- Pytest (`test_phase1.py` + `test_phase2.py`): **19 passed in 3.96s** (0 failures).
- 10-question benchmark across `sales_data.csv`, `student_performance.csv`, `healthcare_visits.csv`: **10/10 deterministic pass**, `0` LLM calls, `100.0%` LLM-free rate on benchmark queries (5–38 ms per query).
- Frontend production build (`npm run build`): **`tsc && vite build` succeeded in 1.05s**.

## Pending Tasks / Known Limitations
- Live LLM API key (`LLM_API_KEY`) is not configured in `.env`, so LLM fallback was verified using a mocked `LLMPlannerProtocol` and `LLMUnavailableError` handling rather than a live paid API call.
- Phase 3 (conversation context, multi-turn follow-ups, AI summaries & anomaly narratives) awaits user approval.
