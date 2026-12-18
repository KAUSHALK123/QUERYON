# 02 — Tech Stack & Database Decisions

> **Status:** **FINALIZED & IMPLEMENTED**

## Decision Table

| Layer | Choice | Version / Libraries | Reason | Status |
|---|---|---|---|---|
| **Frontend** | React + TypeScript + Vite | `react 19`, `vite 8`, `tailwindcss 4`, `motion`, `lucide-react` | Fast SPA development, strict type safety, custom workspace & landing UI | Implemented |
| **Charting / Visualization** | Recharts + ReportLab/Matplotlib | `recharts`, `reportlab 5.1`, `matplotlib 3.11` | Interactive React charts (Bar, Line, Pie, Scatter, Forecast) + server-side PDF rendering | Implemented |
| **Backend** | FastAPI + Pydantic v2 | `fastapi 0.115`, `uvicorn 0.34`, `pydantic 2.10` | High-performance async/typed REST API with OpenAPI validation | Implemented |
| **Analytical Query Engine** | DuckDB | `duckdb 1.2` | In-process vectorized SQL execution over Pandas DataFrames (`SELECT` only) | Implemented |
| **Data & Predictive Processing** | Pandas + NumPy + RapidFuzz | `pandas 2.2`, `numpy`, `rapidfuzz 3.12` | CSV profiling, IQR anomalies, chronological forecasting, what-if, fuzzy column matching | Implemented |
| **Persistence & Auth** | SQLite + Supabase Auth (JWT) | `sqlite3`, `@supabase/supabase-js`, `PyJWT 2.15` | Lightweight chat/prompt/workflow/RBAC persistence + zero-backend-password JWT auth | Implemented |
| **LLM / AI Provider** | OpenAI-compatible SDK (Groq) | `openai 1.66` (`LLM_PROVIDER`, `LLM_BASE_URL`) | Selective structured tool-calling fallback when deterministic NLP cannot resolve | Implemented |
| **Deployment** | Docker + Nginx + Uvicorn | `Dockerfile`, `docker-compose.yml`, `run.bat`, `run.sh` | Reproducible multi-container or one-click local startup with persistent `./data` | Implemented |

## Storage & Tooling Constraints (Non-Negotiable)
- All runtimes, packages, virtual environments (`.venv/`), caches (`.cache/`), temp files (`.tmp/`), and databases (`data/db/`) reside on `D:\PROJECTS\DIGI-BACK-assignment` via `env.ps1`.
- Docker mounts `./data:/app/data` so uploaded CSVs, SQLite metadata, and logs persist across container restarts.
