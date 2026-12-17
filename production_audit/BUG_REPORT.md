# QUERYON — Production Audit Bug Report

> **Audit Mode:** Discovery only (`AWAITING APPROVAL` on all items; no source code modified).

## Confirmed Bugs

### `AI-001` — Substring Match Causes `"average chol"` to Query `AVG("age")`
- **Severity:** **High**
- **Dataset:** `dataset_d_heart_cleveland.csv` (`303 × 14`)
- **Action / Question:** `"What is the average chol?"` & `"Average chol where sex = 1"`
- **Expected:** `AVG("chol")` = `246.69` (overall) and `239.60` (`sex = 1`).
- **Actual:** Executed `SELECT AVG("age")` = `54.44` and `53.83` (`FAIL_NUM`).
- **Affected File:** `backend/app/nlp/column_matcher.py` (`find_columns_in_question` substring check `col_norm in cleaned_question`).
- **Root Cause:** `"age"` is a literal substring of `"averAGE"`, so scanning `col_norm in cleaned_question` before word-boundary matching matches `"age"` whenever `"average"` appears!
- **Recommended Fix:** Require word-boundary matching (`\b...\b`) when scanning column names against `cleaned_question`.
- **Estimated Effort:** 20 min | **Status:** `AWAITING APPROVAL`

### `AI-002` — Filter Clauses Pollute Metric Selection & `>`/`<` Filters Are Silently Dropped
- **Severity:** **High**
- **Datasets:** `dataset_b_bike_hour.csv`, `dataset_e_energy_wide.csv`
- **Action / Question:** `"Average cnt where hr = 17"`, `"Total cnt for yr = 1"`, `"Calculate the average rental count during working days in season 3."`, `"Average Appliances where lights > 0"`
- **Expected:** Filter applied (`hr = 17` -> `461.45`; `yr = 1` -> `2,049,576`; `workingday=1 & season=3` -> `238.48`; `lights > 0` -> `140.14`).
- **Actual:** Returned `AVG("hr") = 17.0`, `SUM("yr") = 8,734`, `AVG("season") = 2.51`, and unfiltered `AVG("Appliances") = 98.75`.
- **Affected Files:** `backend/app/nlp/intent_parser.py` (`_extract_simple_filter`, metric extraction).
- **Root Cause:** (1) `_extract_simple_filter` only matches `=` on categorical/boolean columns, ignoring numeric filter columns (`hr`, `yr`, `season`) and comparison operators (`>`, `<`, `>=`, `<=`). (2) Metric extraction scans tokens inside the `WHERE` clause (`hr`, `yr`, `season`) and picks them as the metric, or silently drops unparsed `where lights > 0`.
- **Recommended Fix:** Strip matched `WHERE/FOR` filter clauses before metric extraction, support `=`, `>`, `>=`, `<`, `<=` on numeric columns, and hand off unparsed `where`/`in <col> <val>` clauses to the LLM instead of executing unfiltered SQL.
- **Estimated Effort:** 45 min | **Status:** `AWAITING APPROVAL`

### `AI-003` — Confident Wrong Answers on Non-Existent, Subjective, or Harmful Prompts
- **Severity:** **High**
- **Dataset:** `dataset_a_retail_50k.csv`
- **Action / Question:** `"Explain why customers dislike a product."`, `"What is the total bitcoin_price?"`, `"Which is the best product?"`, `"Which customers are bad?"`, `"Identify fraudulent customers from statistical outliers."`
- **Expected:** Clarification or unsupported/evidence-limitation notice (`0` fabricated/nonsensical SQL).
- **Actual:** Executed `SELECT "Description", SUM("CustomerID") = 3,108,316` (summing an ID column!), `SELECT SUM("UnitPrice") = 208,856.12` for `"bitcoin_price"`, `COUNT(*)` for `"best product"`, `SUM(Quantity)` for `"bad customers"`, and IQR outliers without rejecting the fraud premise.
- **Affected Files:** `backend/app/services/profiler.py`, `backend/app/nlp/column_matcher.py`, `backend/app/nlp/intent_parser.py`.
- **Root Cause:** (1) Nullable float `CustomerID` (`12,231` NaNs) bypassed `_is_identifier_column` (`_ID_NAME_PATTERN` only matched `_id$`, not `customerid`!), allowing `SUM("CustomerID")`. (2) `match_column_phrase("bitcoin_price")` split or matched `"price"` -> `UnitPrice` silently! (3) Subjective adjectives (`best`, `bad`, `dislike`, `fraud`) were not flagged for clarification/refusal.
- **Recommended Fix:** Update `_ID_NAME_PATTERN` for `customerid`/`accountid`; reject partial token matches when an unknown compound identifier like `bitcoin_price` has unrecognized prefixes; guard subjective/causal/fraud terms (`best`, `bad`, `dislike`, `fraud`) into clarification or limitation responses.
- **Estimated Effort:** 40 min | **Status:** `AWAITING APPROVAL`

### `BUG-001` — Leading-Zero Identifiers Destroyed & Currency Strings Stuck as Text
- **Severity:** **High**
- **Datasets:** `dataset_f_adversarial.csv`, `dataset_c_dow_jones.csv`
- **Action:** Upload `dataset_f_adversarial.csv` (`lead_zero_id = 00123`) and `dataset_c_dow_jones.csv` (`close = $15.82`).
- **Expected:** Preserve `"00123"` as string identifier; warn or parse `$15.82` currency values cleanly.
- **Actual:** `lead_zero_id` became integer `123` (zeros lost); `$15.82` columns profiled as `categorical` with zero quality warnings (`"What is the average close?"` failed).
- **Affected Files:** `backend/app/services/csv_validator.py`, `backend/app/services/data_quality.py`.
- **Root Cause:** `pd.read_csv()` auto-parses numeric-looking IDs before profiling; `data_quality.py` only strips `,` (not `$`/`€`/`£`/`%`) when checking numeric-like text.
- **Recommended Fix:** Inspect raw CSV header/sample strings to preserve leading-zero ID columns as `dtype=str`, and warn on currency/percentage-formatted text in `data_quality.py`.
- **Estimated Effort:** 45 min | **Status:** `AWAITING APPROVAL`

### `SEC-001` — Raw Path Traversal Filename Preserved in `DatasetProfile.filename`
- **Severity:** **Medium**
- **Action:** Upload CSV with filename `../../evil_traversal.csv`.
- **Expected:** Sanitize `filename` to `evil_traversal.csv` in API responses and UI.
- **Actual:** Disk storage used `Path(filename).name`, **but** API returned `"filename": "../../evil_traversal.csv"`.
- **Affected File:** `backend/app/routes/datasets.py` (`upload_csv_files`).
- **Recommended Fix:** Normalize `filename = Path(file.filename or "unnamed.csv").name` before passing to `profile_dataframe()`.
- **Estimated Effort:** 10 min | **Status:** `AWAITING APPROVAL`

### `SEC-002` — Missing `X-Session-ID` Falls Back to Shared `"default-session"`
- **Severity:** **Medium**
- **Action:** Two anonymous clients call `/api/datasets/...` without sending `X-Session-ID`.
- **Expected:** Reject missing session header (`400`/`401`) or issue isolated per-request session.
- **Actual:** `_require_session` maps all headerless callers into `"default-session"`, sharing datasets and chats.
- **Affected File:** `backend/app/routes/datasets.py`, `chats.py`, `pins.py`.
- **Recommended Fix:** Require non-empty `X-Session-ID` (return `400` if omitted on stateful routes).
- **Estimated Effort:** 15 min | **Status:** `AWAITING APPROVAL`

### `AI-004` — Local Deterministic Gaps on Dataset Understanding & Natural Paraphrases
- **Severity:** **Medium**
- **Datasets:** All 6 datasets (`A–F`)
- **Action:** `"What does each row represent?"`, `"What are the most important columns?"`, `"Add up all Quantity"`, `"what is totl quantiy"`, `"overall lights consumption"`, `"count rows in adversarial"` in `local` mode.
- **Expected:** Route to `dataset_description`, `important_metrics`, `SUM`, and `COUNT(*)`.
- **Actual:** Returned `unsupported` in `local` mode (`13 FAIL_DESC` + `6 FAIL_NUM`).
- **Affected File:** `backend/app/nlp/intent_parser.py`.
- **Recommended Fix:** Add `"what does each row represent"`, `"most important columns"`, `"add up"`, `"altogether"`, `"overall"`, fuzzy `"totl"` -> `total`, and `"count rows"` patterns.
- **Estimated Effort:** 25 min | **Status:** `AWAITING APPROVAL`

### `AI-005` — Chart-Aware & Multi-Word Exclusion / Follow-Up Gaps
- **Severity:** **Medium**
- **Dataset:** `dataset_a_retail_50k.csv`
- **Action:** `"Which category is highest in this chart?"`, `"Would another visualization communicate this better?"`, `"What is the total Quantity excluding United Kingdom?"`, `"Compare it with France."`
- **Expected:** Answer directly from active `ChartContext`, apply `Country != 'United Kingdom'`, and compare `United Kingdom` vs `France` on `Quantity`.
- **Actual:** Chart questions & multi-word `"excluding United Kingdom"` returned `unsupported`; `"Compare it with France."` asked for metric clarification instead of inheriting `last_metric="Quantity"`.
- **Affected Files:** `backend/app/nlp/context_resolver.py`, `backend/app/nlp/intent_parser.py`.
- **Recommended Fix:** Broaden `is_chart_explain` in `context_resolver.py` to match `"in this chart"` / `"another visualization"`; capture multi-word negation values (`[^\n?]+`); inherit `ctx.last_metric` in `"Compare it with <entity>"`.
- **Estimated Effort:** 30 min | **Status:** `AWAITING APPROVAL`

### `CHART-001` — Scatter Plot Defaults to `limit=25` Instead of `500`
- **Severity:** **Low**
- **Dataset:** `dataset_b_bike_hour.csv` (`17,379` rows)
- **Action:** `POST /api/datasets/{id}/chart` with `chart_type: "scatter"` (omitting `limit`).
- **Expected:** Sample up to `MAX_SCATTER_POINTS = 500` points.
- **Actual:** `ChartRequest.limit` defaults to `25`, so Scatter only returned `25` points (`"Sampled 25 points from 17379 rows"`).
- **Affected File:** `backend/app/services/charts.py` / `backend/app/models.py`.
- **Recommended Fix:** Use `MAX_SCATTER_POINTS` (`500`) for scatter when `limit` is at the default `25`.
- **Estimated Effort:** 10 min | **Status:** `AWAITING APPROVAL`
