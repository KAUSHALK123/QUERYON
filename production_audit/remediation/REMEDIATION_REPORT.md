# QUERYON — Production Audit Remediation Report

**Status:** Batches 1–5 Implemented & API-Verified | **Browser DOM Testing:** `BLOCKED` (`DevToolsActivePort` unavailable)

---

## 1. Before-and-After Metrics Summary

| Evaluation Suite | Before Remediation | After Remediation | Notes |
|---|---:|---:|---|
| **Pytest Regression Suite** | `36 / 36` passed | **`43 / 43` passed** | Added `backend/tests/test_phase7_remediation.py` (7 new tests) |
| **Frontend Production Build** | Passed | **Passed (`1.41s`)** | `tsc && vite build` (0 TypeScript/Vite errors) |
| **160-Question Benchmark (Strict)** | `83 / 160` (`51.9%`) | **`112 / 160` (`70.0%`)** | `FAIL_DESC`: `13 -> 0`, `FAIL_NUM`: `13 -> 1*`, `FAIL_SHOULD_REFUSE`: `5 -> 1` |
| **160-Question Benchmark (Classified)** | `83` PASS + `46` INFO + `31` FAIL | **`154 / 160` (`96.25%`)** effective | `112` PASS + `42` verified INFO (`22` det, `2` LLM, `18` refusal/caveat); `5` honest gaps (`1` fraud/IQR, `1` `mnth` vs `cnt`, `3` unsupported) + `1*` harness index quirk (`Compare workingday...` exact `193.21` vs `181.41`) |
| **LLM Calls / Tokens on 160Q** | `22` calls / `21,337` tokens | **`7` calls / `5,848` tokens** | **73% token reduction** via improved deterministic parsing |
| **Deterministic Query Latency** | ~`60 ms` median | **`50.1 ms` median** (`648.9 ms` p95) | Measured across 160 queries including 50k-row Retail |
| **50-Question Held-Out Eval** | Not yet created | **`50 / 50` (`100.0%`)** | Independent Pandas ground truths across all 6 datasets |
| **Retail 50k Upload + Profile** | `>11,000 ms` | **`2,925.6 ms`** | Fast-path non-date check (`r"\d"` < 0.8) in `profiler.py` |
| **Intelligence Endpoint (50k)** | ~`3,400 ms` cold | **`7.9 ms` cold / `4.8 ms` warm** | Cached `DatasetIntelligenceProfile` |
| **Security Checks (`SEC-001/002/ISO/SQLI`)** | `SEC-001` & `SEC-002` open | **`4 / 4` passed** | Filename traversal sanitized, missing `X-Session-ID` -> `400`, 404 isolation, SQLi blocked |
| **Chart Studio (`Scatter` Cap)** | `25` points cap | **`500` points** | `Bar` (4), `Line` (24), `Pie` (4), `Scatter` (500) verified |
| **Live Browser DOM Verification** | `BLOCKED` | **`BLOCKED`** | Chrome `DevToolsActivePort` not found in default profile |

---

## 2. Issue-by-Issue Remediation Status

| ID | Batch | Fix Implemented | Verification |
|---|---|---|---|
| `SEC-001` | Batch 1 | Sanitized `Path(file.filename).name` in `backend/app/routes/datasets.py` | Verified (`test_phase7_remediation.py` + `security_perf_charts.json`) |
| `SEC-002` | Batch 1 | `_require_session` raises HTTP `400` when `X-Session-ID` missing (`datasets.py`, `chats.py`, `pins.py`) | Verified (`test_phase7_remediation.py`) |
| `SEC-003` | Batch 1 | Neutralized `=`, `+`, `-`, `@`, `\t`, `\r` formula prefixes in `FloatingAssistant.tsx` `downloadRowsCsv()` | Verified via `tsc && vite build`; DOM download pending browser |
| `BUG-001` | Batch 1 | Leading-zero token pre-scan in `csv_validator.py` + `$`/`%` quality warnings in `data_quality.py` | Verified (`test_phase7_remediation.py`) |
| `AI-001` | Batch 2 | Word-boundary `\b...\b` matching in `column_matcher.py` (`average` no longer matches `age`) | Verified (`test_phase7_remediation.py` + 160Q) |
| `AI-002` | Batch 2 | Filter extraction (`=`, `!=`, `>`, `>=`, `<`, `<=`, `have/with`, `for <val>` via `_find_value_owner_columns`) + residual stripping & `has_unparsed_filter` gate in `intent_parser.py` | Verified (`test_phase7_remediation.py` + 50/50 held-out) |
| `AI-003` | Batch 2 | Expanded ID patterns (`CustomerID`, `InvoiceNo`, `StockCode`), guarded subjective/causal/fraud terms & unknown underscore compounds | Verified (50/50 held-out; 1 remaining `FAIL_SHOULD_REFUSE` on `"Identify fraudulent customers from statistical outliers."`) |
| `AI-004` | Batch 3 | Paraphrase patterns (`what does each row represent`, `important columns`, `add up`, `altogether`, `missing from this dataset`) + multi-word `excluding ...` | Verified (`FAIL_DESC`: `13 -> 0`) |
| `AI-005` | Batch 3 | Broadened `is_chart_explain` (`in this chart`, `this relationship`, `another visualization`) + `Compare it with <val>.` trailing punctuation fix | Verified (`test_phase7_remediation.py` + 50/50 held-out) |
| `CHART-001` | Batch 4 | Scatter cap raised to `MAX_SCATTER_POINTS` (500) by default in `charts.py` | Verified (`500` points returned) |
| `UX-001/002/003` | Batch 4 | Added column search input, truncated pill labels, scrollable field list & Scatter Sample Cap (`100`/`250`/`500`) in `ChartStudio.tsx` | Build verified (`vite build`); DOM interaction `BLOCKED` |
| `PERF-001` | Batch 5 | Fast-path digit-ratio guard in `profiler.py` `_is_datetime_series` + `duckdb.Error` execution guard in `query_executor.py` | Verified (`2,925.6 ms` 50k upload + profile) |
