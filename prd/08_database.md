# 08 — Database & Storage Specification

> **Status:** **Database Choice Undecided** (see `prd/02_tech_stack.md`)

## Storage Location Rule
- All database files and uploaded datasets **must** live inside `D:\PROJECTS\DIGI-BACK-assignment\data\`:
  - `data/uploads/` — Raw uploaded CSV files
  - `data/db/` — Database files (e.g., SQLite / DuckDB / local DB files, once approved)
  - `data/logs/` — Application and query logs

## Logical Data Entities (Tech-Agnostic)
1. **Datasets**
   - `id`, `filename`, `stored_path`, `file_size_bytes`, `row_count`, `column_count`, `schema_json`, `created_at`
2. **Conversations / Sessions**
   - `id`, `dataset_id`, `title`, `created_at`
3. **Messages / Queries**
   - `id`, `conversation_id`, `role` (`user` | `assistant`), `content`, `generated_query` (optional), `result_json` (optional), `created_at`
