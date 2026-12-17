# Project Progress Log

## Current Phase
**Phase 3 — Conversational Intelligence & Grounded AI Reasoning (`TESTED` — moving to Phase 4)**

## Completed Tasks (Phase 3)
- Implemented SQLite multi-chat persistence (`backend/app/chat_store.py`, `backend/app/routes/chats.py`) in `data/db/queryon.db` with `X-Session-ID` ownership checks and dataset-switch context resets.
- Implemented structured conversational memory (`backend/app/nlp/context_resolver.py`) handling pronoun/ellipsis follow-ups (`"Show its monthly trend"`, `"Compare it with South"`, `"Display that as a pie chart"`, `"Only for 2025"`, `"Generate SQL for that"`).
- Implemented automated statistical insights & grounded entity diagnostics (`backend/app/services/insights.py`), enhanced IQR outlier explanations (`excess_amount`, `excess_pct`, `implication`, `limitation`), and controlled multi-tool Deep workflows (`backend/app/nlp/agent_workflow.py`).
- Added Local / Smart / Deep analysis modes, expandable "How this was calculated" provenance panel, multi-chat workspace bar, and CSV export in `AssistantPanel.tsx` + `AnalyticsOverview.tsx`.

## Tests Executed & Actual Results
- Pytest (`test_phase1.py` + `test_phase2.py` + `test_phase3.py`): **23 passed in 4.85s** (0 failures).
- Live LLM API verification remains **BLOCKED** (`LLM_API_KEY` not configured in `.env`).
