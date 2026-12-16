# AGENTS.md — Development Agent Rules & Instructions

> **MANDATORY FIRST STEP:** Read every file in `prd/` before doing any work.

## 1. Strict Storage Rule (D: Drive Only)
- **Never create, install, download, or cache anything on the `C:` drive.** Use `D:` (`D:\PROJECTS\DIGI-BACK-assignment`) for everything.
- Keep the Python virtual environment, pip cache, npm cache and prefix, `TEMP`/`TMP`, model caches, databases, uploads, and logs inside the project root:
  - `.venv/` — Python virtual environment
  - `.cache/` — pip, npm, HuggingFace, PyTorch, XDG, and `__pycache__` caches
  - `.tmp/` — `TEMP` / `TMP` / `TMPDIR`
  - `data/` — databases (`data/db/`), uploaded CSVs (`data/uploads/`), and logs (`data/logs/`)
- **Always run `. .\env.ps1` before any install, build, or run command.**
- **Stop-and-Report Rule:** If any tool is installed on `C:` or would write to `C:` (including Docker's disk image, global package managers, or system caches), **stop immediately**, tell the user, and suggest a `D:` alternative.

## 2. Ongoing Development Rules
- **Documentation Sync:** After completing each feature, update:
  - `prd/04_progress.md` (mark completed items and status)
  - `prd/05_components.md` (explain how the new/updated component works in simple, interview-ready language)
- **UI Design Approval:** Before building any UI screen, **ask the user for the design**. The user will share a screenshot — follow it faithfully.
- **Secrets Hygiene:** Never put API keys, tokens, or secrets in code or commit `.env`. Use `.env.example` as a template.
- **No Unapproved Decisions:** Do not choose the tech stack, database, or add new features without the user's explicit approval.

## 3. Permanent Git Rules
- Create a meaningful local Git commit after each completed and tested development phase.
- Never push changes to GitHub without explicit user permission.
- Never commit secrets, credentials, or private user datasets.
- Never perform destructive Git operations without approval.
- Maintain clear and meaningful commit messages.
