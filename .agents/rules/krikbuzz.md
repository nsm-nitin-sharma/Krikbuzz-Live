# Krikbuzz Live Workspace Rules

Follow `RULES.md`, `DESIGN.md`, and `PROGRESS.md` at the repository root at all times:

1. **Git Branching:** Commit and push only to the `AI` branch (`origin/AI`). Never commit or push directly to `main`.
2. **Zero-Rupee Mandate:** Use only 100% free-tier / local-first technologies and architectures (no paid APIs, no credit-card-required SaaS, quota-safe Redis/LLM usage).
3. **Clean Architecture:** Keep strict separation across `apps/api`, `apps/web`, `packages/shared`, `tests/`, and `docs/`.
4. **Non-Blocking Realtime & Hardcore Security:** Never block the WS ball broadcast (`<500ms` target) on LLM calls; enforce Zod validation, server-side RBAC (`fan`/`admin`), parameterized SQL, and grounded AI guardrails.
5. **Zero AI Slop UI:** Follow `DESIGN.md` strictly (Hallmark Floor + Unslop + Apple Design fluid physics). No purple-blue gradients, no glowing shadows, no emoji icons, no tracked-uppercase labels, `tabular-nums` for all cricket stats, and all 4 states (loading, empty, error, full) on every region.
6. **Progress Sync:** Update `PROGRESS.md` whenever a milestone or task is completed and verified.
