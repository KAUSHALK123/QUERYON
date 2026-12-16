# 01 — Features & Priorities

> **Rule:** Do not add features without user approval. Features below reflect the core prompt ("users upload CSV files and interact with the data in natural language") and are awaiting final confirmation/prioritization from the user.

## Core Features

| ID | Feature | What It Does for the Project | Priority | Status |
|---|---|---|---|---|
| F1 | **CSV File Upload & Validation** | Allows users to upload one or more CSV files, validates format/encoding/size, and stores them safely under `data/uploads/`. | P0 (Must Have) | Pending |
| F2 | **Dataset Profiling & Schema Preview** | Automatically inspects uploaded CSVs (column names, data types, row count, sample rows, missing values) so both the user and the AI understand the data structure. | P0 (Must Have) | Pending |
| F3 | **Natural Language Querying (AI Analyst)** | Lets users ask questions in plain English about the uploaded CSV and converts intent into accurate data operations/answers grounded in the actual data. | P0 (Must Have) | Pending |
| F4 | **Structured Results & Explanations** | Displays clear answers alongside supporting numbers, tables, or plain-English explanations so results are verifiable and trustworthy. | P0 (Must Have) | Pending |
| F5 | **Conversation / Query History** | Keeps track of the user's questions and AI responses within a session (or persisted) so users can ask follow-up questions. | P1 (Should Have) | Pending |
| F6 | **Data Visualization (Charts)** | Generates charts/plots when a user's question is best answered visually (e.g., trends, comparisons, distributions). | P1 (Should Have — Needs Approval) | Pending |
| F7 | **Dataset Management** | Allows users to switch between uploaded CSVs, view active dataset metadata, or delete datasets. | P1 (Should Have) | Pending |

## Out of Scope (Unless Approved)
- Multi-user authentication / login
- External database connectors (PostgreSQL/Snowflake/etc.)
- Scheduled reports or email alerts
