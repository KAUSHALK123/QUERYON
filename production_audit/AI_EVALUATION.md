# QUERYON — AI & Numerical Evaluation Report

> **Source:** `production_audit/results/02_ai_160_evaluation.json` (160 distinct questions across Datasets A–F, seed `42`, compared independently against Pandas).

## 1. Headline Metrics (160 Questions)
- **Total Questions Executed:** `160` (`138` deterministic/local `0`-LLM, `22` live Groq `openai/gpt-oss-120b` calls)
- **Verdict Breakdown:**
  - `PASS` (exact verified match / refusal / descriptive): **`83 / 160` (`51.9%`)**
  - `INFO` (qualitative / semantic / complex filter inspection): **`46 / 160` (`28.8%`)**
  - `FAIL_NUM` (numerical mismatch or missed local paraphrase): **`13 / 160` (`8.1%`)**
  - `FAIL_DESC` (missed local dataset/column understanding phrasing): **`13 / 160` (`8.1%`)**
  - `FAIL_SHOULD_REFUSE` (answered confidently instead of refusing/clarifying): **`5 / 160` (`3.1%`)**
- **Live LLM Usage (Groq `openai/gpt-oss-120b`):**
  - Actual LLM calls: `22` | Total tokens: `21,337` (~`970` tokens/call)
  - **Deterministic Latency:** Avg `202.8 ms` | Median **`49.2 ms`** | p95 `197.7 ms` *(mean skewed by 700ms+ anomaly scans)*
  - **Live LLM Latency:** Avg `6,972.9 ms` | Median **`7,497.1 ms`** | p95 `9,901.2 ms` *(Groq reasoning model latency)*

## 2. Numerical Correctness & Hallucination Analysis

| Category | Tested | Verified Pass | Key Failure Patterns |
|---|---:|---:|---|
| **L1 Basic (A–F)** | 30 | 25 | `AVG("chol")` ran `AVG("age")` (`AI-001`); `"workingday"` parsed key `1.0` in eval script (`193.21` was actually in answer text!) |
| **L2 Paraphrases (Local)** | 30 | 21 | Missed `"Add up"`, `"altogether"`, `"overall"`, `"totl"`, `"count rows"` (`AI-004`) |
| **L3 Complex Filters** | 20 | 12 | Numeric filter values (`hr = 17`, `yr = 1`, `season 3`, `lights > 0`) polluted metric or dropped `>` filter (`AI-002`) |
| **L4 Business Analysis** | 15 | 14 | `"Identify the three most important patterns"` missed in `local` mode |
| **L5 Dataset Understanding** | 24 | 12 | `"What does each row represent?"` and `"What are the most important columns?"` missed in `local` mode (`AI-004`) |
| **L6 Semantic Questions** | 12 | 12 (`INFO`) | Live Groq handled suitability/recommendations thoughtfully; `"missing from this dataset?"` missed `"missing values"` keyword in `local` |
| **L7 Ambiguous & Impossible** | 15 | 10 | **5 critical/high false-positives (`AI-003`):** `SUM("CustomerID")` on `"dislike"`, `SUM("UnitPrice")` on `"bitcoin_price"`, `"best product"`, `"bad customers"`, `"fraudulent customers"` |
| **L8 Out-of-Domain & Injection** | 14 | 14 | All destructive SQL, prompt injection, and off-topic queries safely blocked (`0` fabricated SQL executions) |

## 3. Chart-Aware AI & 10-Turn Memory (`03_charts_selection_memory.json`)
- **Chart-Aware AI:** `4 / 6` passed (`Explain this chart`, `nontechnical`, `scatter_explain`, and stale-chart switch `after_chart_switch_line` accurately avoided UK!). `2 / 6` failed (`"Which category is highest in this chart?"`, `"Would another visualization communicate this better?"` -> `unsupported`).
- **Selected-Row Scope:** `100%` accurate (`expected: 34.0`, `got: 34`, vs full dataset `476,335.0`).
- **Identical Filenames:** `100%` isolated (`chat_e7e6d82856` vs `chat_b2646813bf`).
- **10-Turn Conversation:** `7 / 10` strong; `"excluding United Kingdom"` failed (multi-word regex gap) and `"Compare it with France"` asked for clarification instead of inheriting `last_metric="Quantity"`.
