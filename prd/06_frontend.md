# 06 — QUERYON Frontend Specification

> **Status:** **UX Redesign Implemented & Production-Built (`tsc && vite build` clean; live Chrome capture blocked without `DevToolsActivePort`)**

## Implemented Screens & Global Controls
1. **Top Header (`FloatingNavigation.tsx`):** Edge-to-edge bar with custom `Q` logo + cursive wordmark, dataset dropdown switcher + remove action, `Add CSV`, `Export`, and Light/Dark theme toggle.
2. **Left Workspace Rail (`WorkspaceSidebarRail.tsx`):** Flush collapsible icon rail (`Chart Studio`, `Overview`, `Data Explorer`, `Data Quality`, `Upload CSV`) without outer frame borders.
2. **Upload Workspace (`UploadWorkspace.tsx`):** Drag-and-drop & multi-file CSV upload, progress bar, validation errors, and bundled sample dataset loader.
3. **Analytics Overview (`AnalyticsOverview.tsx`):** Asymmetric bento grid with dark hero KPI card, Dataset Intelligence Profile section with clickable starter questions, adaptive trend/distribution charts, numerical summaries, category distributions, and automated insights.
4. **Data Explorer (`DataExplorer.tsx`):** Paginated, searchable, sortable, and filterable table with row checkboxes, selectable column scope pills, semantic type badges, and `NULL` indicators.
5. **Chart Studio (`ChartStudio.tsx`):** Contextual Bar, Line, Pie, and Scatter builder powered by Recharts with column drag-and-drop, backend compatibility validation, and live `ChartContext` sync to the Q assistant.
6. **Data Quality (`DataQualityView.tsx`):** Completeness metrics, quality findings, non-destructive cleaning preview, Pearson correlations, and IQR anomaly table with bounds and explanations.
7. **Dedicated Adjacent Right AI Sidebar (`FloatingAssistant.tsx`):** Full-height non-sticky right rail `Q` button + red indicator expanding cleanly side-by-side next to Chart Studio / active workspace, backed by 1 persistent SQLite conversation per `(session_id, dataset_id)`.

## Tech & Styling
- **Framework:** React + TypeScript + Vite + Tailwind CSS v4 + Recharts + Lucide React
- **Design System:** Full-screen edge-to-edge desktop workspace (`#F5F9FB` / `#FFFFFF` clean canvas in Light Mode, `#041D2A` / `#041E2B` in Dark Mode via explicit `@custom-variant dark` on `[data-theme="dark"]`) preserving ocean palette accents (`#063B54`, `#087EA4`, `#28B8C4`, `#102D38`).
