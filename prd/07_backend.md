# 07 — Backend Specification

> **Status:** **Stack Undecided** (see `prd/02_tech_stack.md`)

## Responsibilities
1. **CSV Ingestion & Validation**
   - Accept uploaded CSV files, verify extension/MIME/size/encoding, and save to `data/uploads/`.
   - Generate a dataset profile (columns, inferred types, row count, sample rows, null counts).
2. **Natural Language Query Pipeline**
   - Receive user question + active dataset ID + conversation context.
   - Send schema/context (never raw secrets; respect token limits) to the LLM to generate a safe analysis/query plan.
   - Execute the query against the actual dataset in a controlled/safe way.
   - Return structured results (answer text, table rows, optional chart spec, and executed query/steps for transparency).
3. **Dataset & History Management**
   - List, retrieve, and delete uploaded datasets.
   - Save and retrieve conversation/query history.
4. **Configuration & Logging**
   - Read API keys from `.env` (never hardcoded).
   - Write logs to `data/logs/`.
