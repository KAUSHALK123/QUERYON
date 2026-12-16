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
- **Design System:** Ocean Blue Liquid Glass (`#063B54` deep ocean, `#087EA4` ocean blue, `#28B8C4` turquoise, `#80DDE2` aqua, `#C7EEEA` seafoam, `#F0F8FA` pearl white, `#102D38` dark text) over a fixed `ocean-waves.svg` wallpaper with multi-depth translucent `backdrop-filter: blur(...) saturate(...)` panels and light/dark ocean modes.
