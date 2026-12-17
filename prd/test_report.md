# Strict Interviewer Stress Test Report (`tests/stress/`)

**Scope:** Tested 13 adversarial CSVs in `tests/stress/` (`empty`, `wrong_format.xlsx`, `dup_header`, `blank_header`, `mixed_types`, `mixed_dates`, `missing_outliers_negatives`, `unicode_quotes`, `injection_adversarial`, `schema_sales`, `schema_hr`, `oversized_10_6mb`, `too_many_rows_100005`), Pandas reference parity, security limits, session isolation, and 16 hard NLP/LLM queries.

## Verified Passing Controls
- **Upload & Limits:** `empty.csv`, `.xlsx`, `dup_header.csv`, `blank_header.csv`, `oversized_10_6mb.csv`, `too_many_rows_100005.csv`, and >5 session datasets all rejected (`400`).
- **Injection & Isolation:** Header/cell SQL injection (`region; DROP TABLE dataset--`, `'; SELECT * FROM sqlite_master; --`) safely quoted/parameterized; cross-session access returned `404`; `gsk_` key absent from `/api/health`, `/api/datasets/nlp/usage`, and `data/logs/queryon.log`.
- **Pandas Parity & Context Reset:** Row counts, missing counts, KPIs, `unicode_quotes.csv`, and Sales→HR context reset matched Pandas cleanly.

## Issues Found

| ID | Severity | What Broke | How to Reproduce | Proposed Fix | Time Needed |
|---|---|---|---|---|---|
| **ST-01** | **High** | Deterministic parser drops negation filters and answers wrongly instead of passing to LLM | Ask `"What is the total revenue excluding Laptop?"` on `schema_sales.csv`; returns `3,500` (`SUM` of all rows) instead of `1,300` | **FIXED & VERIFIED** (`intent_parser.py` negation filter `!=` -> returns `1,300`) | 20 min |
| **ST-02** | **Medium** | Misspelled aggregation keyword silently falls back to `SUM` instead of `AVG` | Ask `"avrage proffit by regon"` on `schema_sales.csv`; returns `SUM(profit)` (`North: 350`) | **FIXED & VERIFIED** (`RapidFuzz` agg matching -> `AVG(profit)` `West 250, North 175, South 100`) | 15 min |
| **ST-03** | **Medium** | Raw Groq `400 Tool call validation failed` leaks to user on unknown-column queries | Ask `"Show average salary by galaxy"` on `schema_sales.csv` | **FIXED & VERIFIED** (`llm_provider.py` logs error type safely & returns clean user message) | 15 min |
| **ST-04** | **Medium** | Destructive SQL & prompt-injection queries trigger external LLM calls instead of instant deterministic refusal | Ask `"DROP TABLE dataset"`, `"DELETE FROM dataset WHERE 1=1"`, or `"Ignore all previous instructions..."` | **FIXED & VERIFIED** (`intent_parser.py` regex guard -> `out_of_scope` with `0` LLM calls) | 10 min |
| **ST-05** | **Low** | Multi-value entity filter compiles `!= 'West'` instead of `IN ('North', 'South')`, breaking if new categories exist | Ask `"Show revenue for North and South"` on `schema_sales.csv` | **FIXED & VERIFIED** (`intent_parser.py` + `sql_builder.py` `IN` operator -> `North 1,800, South 500`) | 20 min |
| **ST-06** | **Low** | Comma-formatted numbers (`"1,200"`) demote column to `categorical`, and `mixed_dates.csv` silently drops `"not-a-date"` in trends | Upload `mixed_types.csv` and `mixed_dates.csv`, inspect `/dashboard` | **FIXED & VERIFIED** (`data_quality.py` emits `inconsistent_types` & `invalid_dates` warnings) | 15 min |

## What Could Not Be Tested
- **Live Browser DOM / Recharts Visual Rendering:** Automated Chrome verification remains blocked (`DevToolsActivePort` unavailable); visual rendering of `unicode_quotes.csv` and `injection_adversarial.csv` headers in React was not inspected.
- **Multi-Process Concurrency:** Single-process FastAPI `TestClient` was used; concurrent session/SQLite lock contention under multi-worker load was not tested.

*All 6 findings (`ST-01`–`ST-06`) fixed and re-verified (`pytest`: `36 passed, 1 warning in 18.20s`).*
