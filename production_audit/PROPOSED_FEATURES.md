# QUERYON — Proposed Features (`AWAITING APPROVAL`)

> Every proposal below addresses an actual failure or limitation observed during the production audit. None are implemented yet.

| Feature | Problem Discovered | Example Scenario | Proposed Implementation | Effort | Priority | Phase | Status |
|---|---|---|---|---|---|---|---|
| **Currency & Percentage Auto-Sanitizer (Non-Destructive)** | `C_DowJones` `$15.82` columns profiled as `categorical`; `"Average close"` failed | User uploads stock/sales CSV with `$1,200.50` or `12.5%` | Optional parsed numeric shadow view in DuckDB/Pandas while keeping original strings intact (`csv_validator.py`, `profiler.py`) | 1.5 h | High | Phase 7 | `PROPOSED — AWAITING APPROVAL` |
| **Leading-Zero ID Preservation** | `00123` became `123` in `dataset_f_adversarial.csv` (`BUG-001`) | User uploads ZIP codes `01234` or padded employee IDs | Scan first 200 raw CSV rows for leading zeros (`^0[0-9]+$`) and pass `dtype={col: str}` to `pd.read_csv` | 45 min | High | Phase 7 | `PROPOSED — AWAITING APPROVAL` |
| **Word-Boundary & Compound Column Guard** | `"average"` matched `"age"` (`AI-001`); `"bitcoin_price"` matched `"UnitPrice"` (`AI-003`) | Medical/crypto/multi-domain queries fail silently | `\b` boundary scan + reject partial suffix match when unknown prefix (`bitcoin`) is unmatched | 45 min | High | Phase 7 | `PROPOSED — AWAITING APPROVAL` |
| **CSV Formula Injection Neutralizer** | `=CMD\|...` exported verbatim in client CSV downloads (`SEC-003`) | Analyst exports queried rows to Excel | Prefix cells starting with `=`, `+`, `-`, `@` with `'` in `downloadRowsCsv()` | 15 min | Medium | Phase 7 | `PROPOSED — AWAITING APPROVAL` |
| **User Data Dictionary / Column Aliasing** | Clinical (`cp`, `thalach`, `oldpeak`) & normalized (`temp` in `[0,1]`) columns need domain notes | User defines `cnt = total bike rentals` once for session | Optional per-dataset `column_aliases` / `notes` stored in SQLite and injected into `DatasetIntelligenceProfile` | 1.5 h | Medium | Phase 7 | `PROPOSED — AWAITING APPROVAL` |
| **Conversation-Aware `"Summarize Findings"`** | `"Summarize everything we discovered"` returned static row/col count | End of 10-turn investigation | Aggregate SQL/insights from `chat_store` history for grounded end-of-session recap | 1 h | Low | Phase 7 | `PROPOSED — AWAITING APPROVAL` |
