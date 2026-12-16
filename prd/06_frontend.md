# 06 — QUERYON Frontend Specification

> **Status:** **Phase 1 Implemented (Liquid Glass Design)**

## Implemented Screens
1. **Upload Workspace (`UploadWorkspace.tsx`):** Drag-and-drop & multi-file CSV upload, progress bar, validation errors, and bundled sample dataset loader.
2. **Analytics Overview (`AnalyticsOverview.tsx`):** Asymmetric bento grid with dark hero KPI card, adaptive trend/distribution chart, numerical summary table, and category distributions.
3. **Data Explorer (`DataExplorer.tsx`):** Paginated, searchable, sortable, and filterable table with semantic type badges and `NULL` indicators.
4. **Chart Studio (`ChartStudio.tsx`):** Interactive Bar, Line, Pie, and Scatter builder powered by Recharts and backend compatibility validation.
5. **Data Quality (`DataQualityView.tsx`):** Completeness metrics, quality findings, and IQR anomaly table with bounds and explanations.

## Tech & Styling
- **Framework:** React + TypeScript + Vite + Tailwind CSS v4 + Recharts + Lucide React
- **Design System:** Liquid Glass warm-neutral palette (`#F4F2ED`, `#E4E7E5`, `#242827`, `#141817`, `#397A72`, `#91A899`, `#D99A42`, `#CC7264`) with light & dark modes.
