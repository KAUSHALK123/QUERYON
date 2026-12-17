# QUERYON — UX & Usability Review

> **Verification Scope:** Source-code & layout inspection of `frontend/src/` plus live HTTP `200 OK` checks (`127.0.0.1:5173` & `8000`). **Automated live Chrome DevTools DOM/screenshot capture was BLOCKED** (`DevToolsActivePort` not active), so pixel-level browser layout verification rests on prior user screenshots + code inspection.

## 1. Strengths Verified
- **Full-Screen Split Workspace:** Edge-to-edge desktop shell (`lg:h-screen lg:overflow-hidden`) with slim collapsible `WorkspaceSidebarRail`, bright center `<main>` canvas defaulting to `ChartStudio`, and viewport-locked Right AI Sidebar (`FloatingAssistant`) so the chat input stays visible without page scrolling.
- **Theme Contrast Fix:** Explicit `@custom-variant dark` on `[data-theme="dark"]` prevents Windows OS Dark Mode from breaking Light Mode inputs.
- **Transparent Provenance:** Expandable `"How calculated"` drawer displays method, scope, execution time, and copyable SQL.

## 2. Usability & Accessibility Issues Found
- **`UX-001` (Medium) — Wide Dataset Column Pills Crowd Chart Studio Header:** On `E_WideEnergy` (`29` columns) or `dataset_f_adversarial.csv` (`120`-char column names), `ChartStudio`'s unwrapped `Columns:` pill list pushes the chart canvas downward without truncation (`max-w-[200px] truncate`) or a scrollable chip strip.
- **`UX-002` (Medium) — No Column-Search or Type Filter in Chart Studio Selectors:** On 29–100 column CSVs, finding `T_out` or `RH_5` in plain `<select>` dropdowns requires scanning all options.
- **`UX-003` (Low) — Scatter Point Limit Not Exposed in UI:** `ChartStudio` defaults to backend `limit=25` for scatter plots (`CHART-001`), showing only 25 dots on a 17,379-row dataset without an interactive sample-size slider (`100` / `250` / `500`).
- **`UX-004` (Low) — Automated Visual / Responsive E2E Verification Pending:** Needs manual or `DevToolsActivePort`-enabled inspection at `1280×720` and `1920×1080`.
