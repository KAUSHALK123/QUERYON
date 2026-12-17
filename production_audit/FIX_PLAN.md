# QUERYON — Prioritized Fix Plan (`AWAITING APPROVAL`)

> **Status:** All batches are **`AWAITING APPROVAL`**. Zero source files were modified during this audit.

## Batch 1 — Security & Data Integrity Fixes (`Critical / High`)
1. **`SEC-001` & `SEC-002` (Path Traversal Filename & Missing Session Header):**
   - *Implementation:* Normalize `filename = Path(file.filename or "unnamed.csv").name` before `profile_dataframe()`; reject missing `X-Session-ID` (`400`) instead of sharing `"default-session"`.
   - *Effort:* 25 min | *Regression Risk:* Low (check existing tests pass `X-Session-ID`). | *Status:* `AWAITING APPROVAL`
2. **`BUG-001` (Leading-Zero IDs & `$` Currency Strings):**
   - *Implementation:* Pre-scan raw CSV sample rows for `^0[0-9]+$` IDs -> `dtype=str`; warn on `$`/`€`/`%` numeric-like text in `data_quality.py` (and optional parsed numeric view).
   - *Effort:* 45 min | *Regression Risk:* Low–Medium. | *Status:* `AWAITING APPROVAL`

## Batch 2 — Mandatory AI & Numerical Correctness Fixes (`High`)
3. **`AI-001` (`"average"` Matching `"age"` Substring):**
   - *Implementation:* Replace `col_norm in cleaned_question` in `column_matcher.py` with `\b{re.escape(col_norm)}\b` word-boundary regex.
   - *Acceptance Criteria:* `"What is the average chol?"` on `D_Heart` executes `AVG("chol") = 246.69`.
   - *Effort:* 20 min | *Status:* `AWAITING APPROVAL`
4. **`AI-002` (Filter Clauses Polluting Metrics & Dropped `>`/`<` Filters):**
   - *Implementation:* Strip matched `WHERE`/`FOR`/`IN` clauses before metric matching; parse numeric `=`, `>`, `>=`, `<`, `<=` filters; hand off unparsed `where`/`in` conditions to LLM.
   - *Acceptance Criteria:* `"Average cnt where hr = 17"` -> `461.45`; `"Total cnt for yr = 1"` -> `2,049,576`; `"Average Appliances where lights > 0"` -> `140.14`.
   - *Effort:* 45 min | *Status:* `AWAITING APPROVAL`
5. **`AI-003` (Confident Wrong Answers on Non-Existent/Subjective/ID Columns):**
   - *Implementation:* Add `customerid`/`accountid` to `_ID_NAME_PATTERN` in `profiler.py`; block partial token matches on unknown compounds (`bitcoin_price`); route subjective/fraud prompts (`best`, `bad`, `dislike`, `fraud`) to clarification/limitation.
   - *Effort:* 40 min | *Status:* `AWAITING APPROVAL`

## Batch 3 — AI Intelligence & Context Improvements (`Medium`)
6. **`AI-004` & `AI-005` (Local Paraphrases, Chart-Aware Phrases, Multi-Word Exclusions, `"Compare it with X"`):**
   - *Implementation:* Add `"what does each row represent"`, `"important columns"`, `"add up"`, `"altogether"`, `"overall"`, `"count rows"`; broaden `context_resolver.py` for `"in this chart"`, `"another visualization"`, and `last_metric` inheritance in `"Compare it with <entity>"`; match multi-word `excluding <phrase>` values.
   - *Effort:* 55 min | *Status:* `AWAITING APPROVAL`

## Batch 4 — Chart, Export & UX Polish (`Low / Medium`)
7. **`CHART-001` & `UX-001`–`UX-003`:**
   - *Implementation:* Default scatter `limit` to `500` (`MAX_SCATTER_POINTS`); truncate long column pills (`max-w-[180px] truncate`) in `ChartStudio.tsx`; neutralize `=`, `+`, `-`, `@` in CSV export (`FloatingAssistant.tsx`).
   - *Effort:* 30 min | *Status:* `AWAITING APPROVAL`

## Batch 5 — Performance Improvements (`Low`)
8. **Upload Date-Scan Optimization:** Fast-path skip `pd.to_datetime` on long free-text columns lacking digits/separators to bring 50k retail upload down from `3.0 s` to `~1.5 s`.
   - *Effort:* 30 min | *Status:* `AWAITING APPROVAL`
