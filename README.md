# Jeopardy!

A Jeopardy! game: React web app + FastAPI backend, with AI opponents, voice answering, and a
React Native app on the roadmap. Clue data comes from
[jwolle1/jeopardy_clue_dataset](https://github.com/jwolle1/jeopardy_clue_dataset) (~550k real
clues from seasons 1–42).

## Repo layout

```
apps/
  web/    React 19 + TypeScript + Vite (Vitest, ESLint, Prettier)
  api/    FastAPI + Python 3.12, managed by uv (pytest, ruff, mypy --strict)
  mobile/ (planned) React Native / Expo
docs/     Product roadmap, backlog, architecture notes
```

## Prerequisites

- Node ≥ 22 and [pnpm](https://pnpm.io) (`corepack enable`)
- [uv](https://docs.astral.sh/uv/) (installs Python 3.12 automatically)

## Quickstart

```bash
pnpm setup        # installs JS deps + Python deps (uv sync)
pnpm data:ingest  # downloads the clue dataset (~100 MB) into apps/api/data/clues.db
pnpm dev          # runs web (:5173) and api (:8000) together
```

Open http://localhost:5173. API docs live at http://localhost:8000/docs.

## Scripts (run from the repo root)

| Script                          | What it does                                                   |
| ------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`                      | Web + API dev servers concurrently                             |
| `pnpm dev:web` / `pnpm dev:api` | Just one of them                                               |
| `pnpm lint`                     | ESLint (web) + ruff (api)                                      |
| `pnpm format`                   | Prettier (web/docs) + ruff format (api)                        |
| `pnpm typecheck`                | tsc (web) + mypy --strict (api)                                |
| `pnpm test`                     | Vitest (web) + pytest (api)                                    |
| `pnpm check`                    | Everything CI runs: format check, lint, typecheck, test, build |
| `pnpm data:ingest`              | Build/refresh the SQLite clue database                         |

CI (GitHub Actions) runs the same checks on every push/PR — see `.github/workflows/ci.yml`.

## Where things are headed

The product plan lives in [docs/ROADMAP.md](docs/ROADMAP.md); the itemized work queue in
[docs/BACKLOG.md](docs/BACKLOG.md); design decisions in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
Development process — feature branches, conventional commits, automated releases — is in
[docs/WORKFLOW.md](docs/WORKFLOW.md).

## Data & trademark note

The clue dataset is community-collected from publicly aired episodes; use it for personal/
educational projects. "Jeopardy!" is a trademark of Jeopardy Productions, Inc. — keep this
project non-commercial and unaffiliated.
