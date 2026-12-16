# 04 — Permanent Development Rules

1. **Strict D: Drive Isolation:** Never install, download, or cache anything on `C:`. Always run `. .\env.ps1` before any install, build, or run command.
2. **Inspect Before Modifying:** Read existing code and docs before making changes.
3. **Phase Discipline:** Do not implement later phases (Phase 2+ LLM/AI features) until Phase 1 is verified and the user explicitly approves moving forward.
4. **UI Design Approval:** Before building any UI screen, ask the user for their design screenshots and follow them faithfully.
5. **Deterministic First:** Never hardcode analytical results, never invent numbers, and never present mock functionality as real.
6. **Input Validation & Security:** Validate all CSV uploads, file sizes, column names, and query parameters. Treat uploaded CSV contents as untrusted data.
7. **Secrets Hygiene:** Never put API keys or secrets in code or commit `.env`.
8. **Testing & Honest Reporting:** Run relevant tests after changes and report actual observed results and limitations honestly.
9. **Documentation Sync:** Keep `docs/02_phases.md`, `docs/PROGRESS.md`, `docs/LEARNING.md`, `docs/INTERVIEW_PREP.md`, `prd/04_progress.md`, and `prd/05_components.md` up to date after every phase.

## Permanent Git Rules
1. Create a meaningful local Git commit after each completed and tested development phase.
2. Never push changes to GitHub without explicit user permission.
3. Never commit secrets, credentials, or private user datasets.
4. Never perform destructive Git operations without approval.
5. Maintain clear and meaningful commit messages.
