# ADR 0001: Bootstrap technology choices

Date: 2026-08-29 · Status: accepted

## Context

Starting the Jeopardy! monorepo from scratch: React web app, FastAPI backend, React Native
later, AWS later, CI from day one.

## Decisions

- **pnpm workspaces** (not Turborepo/Nx): two packages don't need a build orchestrator; add one
  only if the workspace graph grows enough to hurt.
- **uv** for Python: lockfile + Python-version management in one tool; `uv run --project`
  lets root scripts drive the API without activating venvs.
- **SQLite** for clue storage locally; all access behind `apps/api/src/jeopardy_api/db.py` to
  keep the future Postgres swap contained.
- **RapidFuzz token similarity** for judging (not embeddings/LLM): deterministic, fast, free,
  testable; semantic fallback is a backlog item gated on real-world misses.
- **mypy --strict / TS strict / ruff / ESLint flat config / Prettier** from the first commit —
  retrofitting strictness is far more expensive than starting with it.
- **Game state client-side for MVP**: single-player with no stakes; server-side sessions arrive
  with AI opponents (Phase 3), which need judging integrity and shared state anyway.
- **GitHub Actions** mirrors `pnpm check` exactly, so "green locally" means "green in CI".

## Consequences

Everything runs locally with two commands (`pnpm setup`, `pnpm dev`); nothing assumes AWS.
The main accepted debt: no server game state and no auth until Phase 3+.
