# QUERYON — Performance & Load Audit Report

> **Environment:** Windows 11, D: drive `.venv` (Python 3.13.3), FastAPI `TestClient` (single process), Pandas 2.2.3, DuckDB 1.2.1. Source: `production_audit/results/04_perf_concurrency.json`.

## 1. Progressive Dataset Scaling (`order_date, region, product, revenue, units`)

| Rows | Size (MB) | Upload + Profile (ms) | Dashboard (ms) | Quality (ms) | Anomalies (ms) | Preview p1 (ms) | NL Miss (ms) | NL Cache Hit (ms) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `100` | `0.00` | `155.1` | `64.6` | `9.7` | `8.1` | `7.1` | `70.1` | `20.2` |
| `1,000` | `0.03` | `158.4` | `93.4` | `14.0` | `7.6` | `6.3` | `60.0` | `21.7` |
| `10,000` | `0.30` | `328.4` | `137.1` | `44.3` | `8.1` | `6.1` | `56.9` | `19.8` |
| `50,000` | `1.50` | `1,124.2` | `424.0` | `135.2` | `9.9` | `6.5` | `61.6` | `20.6` |
| `99,999` | `3.00` | `1,982.7` | `745.2` | `409.0` | `15.1` | `8.4` | `74.1` | `20.9` |

## 2. Wide Dataset (`E_WideEnergy`, `15,000 × 29`, `4.16 MB`)
- Upload + Profile + Intelligence: **`2,075.8 ms`** (~2.1 s), all 29 columns profiled cleanly.
- Dashboard, Quality, Anomalies (`6,956` outliers across 21 sensor columns) all returned `200 OK`.

## 3. Controlled Concurrency (`50,000 × 8` Retail Dataset, Deterministic Queries)

| Concurrent Workers | Total Requests | HTTP 200 | Total Wall Time (ms) | Avg Latency (ms) | Max Latency (ms) |
|---:|---:|---:|---:|---:|---:|
| `1` | `2` | `2 / 2` | `139.6` | `69.5` | `72.5` |
| `4` | `8` | `8 / 8` | `178.6` | `78.6` | `140.1` |
| `8` | `16` | `16 / 16` | `293.8` | `128.9` | `157.8` |

## 4. Observations & Bottlenecks
- **Deterministic NLP & Cache:** Sub-`75 ms` even at `99,999` rows; `QueryCache` reduces repeat latency by **~3×** (`74.1 ms` -> `20.9 ms`).
- **Live LLM Latency:** `openai/gpt-oss-120b` averages **`~7.0 s`** per fallback call (up to `9.9 s` p95) due to reasoning tokens; deterministic-first routing keeps overall UX snappy.
- **Upload Profiling Spike on Strings:** Retail `50,000 × 8` took `3,039.5 ms` vs synthetic `50,000 × 5` at `1,124.2 ms` due to `pd.to_datetime(format="mixed")` checks on string columns.
- **In-Memory RAM:** `SessionStore` holds DataFrames in RAM (`MAX_DATASETS_PER_SESSION = 5`, `MAX_ROWS_PER_FILE = 100,000`) — safe for demo load, not multi-tenant production scale.
