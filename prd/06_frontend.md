# 06 — QUERYON Frontend Specification

> **Status:** **UX Redesign Implemented & Production-Built (`tsc && vite build` clean; live Chrome capture blocked without `DevToolsActivePort`)**

## Implemented Screens & Global Controls
1. **Top Navigation (`FloatingNavigation.tsx`):** Custom `Q` logo + cursive wordmark, dataset dropdown switcher + remove action, `Add CSV`, streamlined workspace tabs (`Overview`, `Data Explorer`, `Data Quality`), contextual `Chart Studio` & `Export` actions, and Light/Dark theme toggle (redundant left sidebar removed).
2. **Upload Workspace (`UploadWorkspace.tsx`):** Drag-and-drop & multi-file CSV upload, progress bar, validation errors, and bundled sample dataset loader.
3. **Analytics Overview (`AnalyticsOverview.tsx`):** Asymmetric bento grid with dark hero KPI card, Dataset Intelligence Profile section with clickable starter questions, adaptive trend/distribution charts, numerical summaries, category distributions, and automated insights.
4. **Data Explorer (`DataExplorer.tsx`):** Paginated, searchable, sortable, and filterable table with row checkboxes, selectable column scope pills, semantic type badges, and `NULL` indicators.
5. **Chart Studio (`ChartStudio.tsx`):** Contextual Bar, Line, Pie, and Scatter builder powered by Recharts with column drag-and-drop, backend compatibility validation, and live `ChartContext` sync to the Q assistant.
6. **Data Quality (`DataQualityView.tsx`):** Completeness metrics, quality findings, non-destructive cleaning preview, Pearson correlations, and IQR anomaly table with bounds and explanations.
7. **Floating Sticky Q Assistant (`FloatingAssistant.tsx`):** Bottom-right glass `Q` button + red indicator opening a scrollable right-side drawer backed by 1 persistent SQLite conversation per `(session_id, dataset_id)`.

## Tech & Styling
- **Framework:** React + TypeScript + Vite + Tailwind CSS v4 + Recharts + Lucide React
- **Design System:** Ocean Blue Liquid Glass (`#063B54` deep ocean, `#087EA4` ocean blue, `#28B8C4` turquoise, `#80DDE2` aqua, `#C7EEEA` seafoam, `#F0F8FA` pearl white, `#102D38` dark text) over a fixed `ocean-waves.svg` wallpaper with multi-depth translucent `backdrop-filter: blur(...) saturate(...)` panels and light/dark ocean modes.
