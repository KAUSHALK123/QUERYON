# 03 — System Architecture

> **Note:** This architecture is technology-agnostic until `prd/02_tech_stack.md` is approved by the user.

## High-Level Flow
1. **User Interface (Frontend):** User uploads a CSV file and types a natural language question. (UI design will follow user-provided screenshots.)
2. **API / Backend Service:** Receives the CSV, validates it, stores it in `data/uploads/`, and extracts schema/summary metadata.
3. **Data & Metadata Store (`data/db/`):** Stores dataset metadata, query history, and/or structured tables for fast, reliable querying.
4. **AI Analyst Orchestrator:**
   - Takes the user's natural language question + dataset schema/sample.
   - Plans and generates a safe query or analysis step (e.g., SQL or dataframe operation).
   - Executes the operation against the actual dataset (never guessing numbers).
   - Formats the result into a clear natural-language explanation + structured table/chart data.

## Architecture Diagram

```mermaid
flowchart LR
    User["User (Browser)"] -->|1. Upload CSV / Ask Question| FE["Frontend UI"]
    FE -->|2. HTTP API Request| BE["Backend API"]
    BE -->|3. Save CSV| Uploads["data/uploads/"]
    BE -->|4. Profile & Store| DB["Database / Query Engine (data/db/)"]
    BE -->|5. Question + Schema| AI["AI Analyst Orchestrator"]
    AI -->|6. LLM Reasoning| LLM["External / Local LLM"]
    LLM -->|7. Query / Analysis Plan| AI
    AI -->|8. Execute on Real Data| DB
    DB -->|9. Exact Results| AI
    AI -->|10. Answer + Data| BE
    BE -->|11. JSON Response| FE
    FE -->|12. Render Answer / Table / Chart| User
```
