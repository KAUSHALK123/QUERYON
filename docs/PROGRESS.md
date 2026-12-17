# Project Progress Log

## Current Phase
**Phase 4 — Interactive Analytics, Bonus Features & Optimization (`TESTED` — moving to Phase 5)**

## Completed Tasks (Phase 4)
- Added stable backend `_row_id` in `analytics.py` and selected-row scoped querying in `DataExplorer.tsx` + `router.py`.
- Added native HTML5 drag-and-drop column pills & dropzones + SVG export + cross-filter clicking in `ChartStudio.tsx`.
- Added interactive cross-filtering, Pearson correlation matrix (`GET /api/datasets/{id}/correlation`), pinned items (`routes/pins.py`), HTML report export (`services/exporter.py`), and Hybrid NLP & Cost Telemetry card in `AnalyticsOverview.tsx`.
- Added Multi-File DuckDB Join Builder (`services/joiner.py` + `UploadWorkspace.tsx`) and Non-Destructive Data Cleaning Workspace (`services/cleaner.py` + `DataQualityView.tsx`).
- Added session & dataset-version-scoped `QueryCache` (`nlp/cache.py`), structured JSON logging (`logging_config.py` -> `data/logs/queryon.log`), and a 30-question evaluation suite (`test_phase4.py`).
- Marked Forecasting, Genuine Semantic Search, Enterprise Authentication, Streaming, and Scheduled Email Automation as `HOLD`.

## Tests Executed & Actual Results
- Pytest (`test_phase1.py` through `test_phase4.py`): **28 passed in 6.55s** (0 failures), including all 30 representative evaluation questions (`29` deterministic + `1` clarification, `0` LLM calls).
- Frontend production build (`tsc && vite build`): **succeeded in 1.05s** (0 TypeScript or Vite errors).
