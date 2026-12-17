# Project Progress Log

## Current Phase
**UX Redesign, Dataset Intelligence & Real-World Validation (`COMPLETED LOCALLY`)**

## Completed Tasks (Latest Milestone)
- **UX Redesign & Full-Screen Workspace:** Converted the outer layout to a flush, full-viewport edge-to-edge desktop workspace without outer rounded card borders (`App.tsx`), paired with slim `WorkspaceSidebarRail.tsx`, streamlined `FloatingNavigation.tsx`, bright center Chart Studio canvas, non-sticky `Q` rail toggle that expands into a dedicated adjacent Right AI Sidebar (`FloatingAssistant.tsx`), and explicit `@custom-variant dark` in `index.css`.
- **Categorical Intelligence & Fallback Upgrade:** Improved `intelligence.py`, `insights.py`, `intent_parser.py`, and `router.py` so even categorical-only/survey CSVs always receive 5–6 tailored starter questions, record-count breakdown queries, schema inspection, and helpful offline starter suggestions (`36/36` pytest tests passing; `vite build` 0 errors).
- **Dataset Intelligence & Broad Hybrid NLP:** Added cached `DatasetIntelligenceProfile` (`services/intelligence.py`), fixed `context_resolver.py` pronoun trap so `"What is this report about?"` and chart explanation queries never trigger false clarifications, added derived `Quantity * UnitPrice`, discrete integer grouping (`hr`, `season`, `workingday`), Pearson correlation, and domain/column definitions.
- **Metric Ranking Refinement:** Added shared `rank_numeric_metrics` & `rank_categorical_dimensions` in `analytics.py` so discrete integer codes (`season`, `yr`, `mnth`, `hr`) and high-cardinality ID strings (`InvoiceNo`) do not supersede core metrics (`cnt`, `Quantity`) in insights, intelligence, and adaptive dashboards.
- **Real-World Dataset Validation:** Downloaded and prepared UCI Online Retail (`50,000 × 8`, 4.28 MB) and UCI Bike Sharing (`17,379 × 17`, 1.10 MB) via `scripts/prepare_real_datasets.py`; verified end-to-end via `scripts/eval_realworld.py` and `test_phase6_realworld.py` (`35/35` pytest tests passing) and verified `npm run build` (`tsc && vite build`, 0 errors).

- **Live LLM Integration Verified (`.env` Local Only):** Updated `backend/app/config.py` to load git-ignored `.env` automatically and `backend/app/nlp/llm_provider.py` to configure Groq OpenAI-compatible tool calling (`gsk_` prefix -> `https://api.groq.com/openai/v1`, `openai/gpt-oss-120b`, `max_tokens >= 2000`, `tool_choice="auto"`). Verified live structured SQL planning (`route="llm"`, `SUM("revenue")` across `region`) and grounded clarification responses.

## Blocked / Remaining Manual User Actions
- **Automated Visual Screenshots (`BLOCKED`):** Chrome DevTools remote debugging (`DevToolsActivePort`) was unavailable; inspect `http://127.0.0.1:5173/` visually in your browser and capture your 10–30s demo video.
- **GitHub Push:** Run `git push origin main` when ready to push commits past `da69c96` (never commits `.env`).
