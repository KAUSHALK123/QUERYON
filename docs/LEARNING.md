# Learning & Interview Guide (`LEARNING.md`)

> Plain-English explanations of every Phase 1 component so you can explain the design, data flow, and math confidently in an interview.

---

## 1. CSV Upload & Validation (`backend/app/services/csv_validator.py`)
- **What it does:** Checks every uploaded file before accepting it into the app. Rejects non-CSV files, empty files, oversized files (>10 MB), binary files, blank headers, duplicate column names, and files with >100,000 rows.
- **Why it is needed:** Garbage-in means garbage-out. If Pandas silently renames duplicate headers (like `revenue`, `revenue.1`) or parses a corrupt file, later calculations would be wrong or misleading.
- **How it works:** `validate_and_parse_csv(filename, raw_bytes)` checks extension, size, and null bytes, decodes UTF-8 or Latin-1, uses Python's `csv.reader` on the first line to catch blank/duplicate headers, and then parses the full text into a Pandas DataFrame without mutating original cell values.
- **Interview Q&A:** *Why check headers with `csv.reader` before `pd.read_csv`?* Because `pd.read_csv` automatically renames duplicate headers (`col.1`) and blank headers (`Unnamed: 0`), which hides data errors from the user.

## 2. Session Isolation (`backend/app/session_store.py`)
- **What it does:** Keeps each user/browser session's uploaded CSVs separate using an `X-Session-ID` header.
- **Why it is needed:** If two users (or two browser tabs) upload different CSVs, one user must never see or accidentally query the other user's data.
- **How it works:** `SessionStore` uses a Python `threading.Lock` around a dictionary `{session_id: {dataset_id: StoredDataset}}` and stores raw files under `data/uploads/<session_id>/`.

## 3. Conservative Profiling & Type Detection (`backend/app/services/profiler.py`)
- **What it does:** Inspects each column and assigns a semantic type: `numeric`, `categorical`, `datetime`, `boolean`, or `identifier`.
- **Why it is needed:** Not every number is a metric! Averaging `order_id` or `zip_code` makes no sense. Also, random text should never be forced into a date.
- **How it works:** `detect_semantic_type` checks booleans first, then identifier patterns (`_id`, `phone`, `zip`, monotonic integer keys), then numeric dtypes, then dates (requiring at least 80% valid date-like strings with `-`, `/`, or `:`), and defaults to `categorical`.

## 4. Adaptive Dashboard & Data Preview (`backend/app/services/analytics.py`)
- **What it does:** Computes KPIs, numeric summaries, category distributions, and monthly time trends tailored to whatever CSV was uploaded, plus a paginated/searchable/sortable/filterable table preview.
- **Why it is needed:** A student marks CSV has no `revenue` or `order_date`, so the dashboard must adapt dynamically to the detected schema instead of assuming a sales schema.
- **How it works:** Registers the active DataFrame in an isolated in-memory **DuckDB** connection (`duckdb.connect(":memory:")`) to run fast SQL `SUM`, `AVG`, `COUNT`, and `GROUP BY` queries.

## 5. Validated Chart Builder (`backend/app/services/charts.py`)
- **What it does:** Generates real series data for Bar, Line, Pie, and Scatter charts while rejecting incompatible column combinations.
- **Why it is needed:** Prevents nonsensical charts (e.g., a Line chart over unordered text categories, or a Pie chart with negative numbers) and caps points/categories for browser performance.
- **How it works:** `generate_chart_data` validates X/Y semantic types, runs parameterized DuckDB SQL aggregations for Bar/Line/Pie, sorts dates chronologically (`YYYY-MM`), and samples Scatter plots above 500 points with an explicit disclosure message.

## 6. Data Quality & IQR Anomaly Detection (`data_quality.py`, `anomaly.py`)
- **What it does:** Reports missing values (count and %), exact duplicate rows, constant columns, mixed text/number columns, and statistical outliers using the Interquartile Range (IQR) rule.
- **How IQR works:**
  1. Sort non-null numeric values (excluding IDs).
  2. Find `Q1` (25th percentile) and `Q3` (75th percentile).
  3. `IQR = Q3 - Q1`.
  4. Flag values `< Q1 - 1.5 * IQR` or `> Q3 + 1.5 * IQR`.
  5. Skip columns with `< 4` non-null values or `IQR == 0`.
- **Interview note:** An IQR outlier is *statistically unusual*, not automatically an error or fraud (e.g., a legitimate huge enterprise order).
