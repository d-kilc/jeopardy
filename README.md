# Jeopardy!

A Jeopardy! game: React web app + FastAPI backend, with AI opponents, voice answering, and a
React Native app on the roadmap. Clue data comes from
[jwolle1/jeopardy_clue_dataset](https://github.com/jwolle1/jeopardy_clue_dataset) (~544k real
clues from seasons 1–42, cleaned at ingest).

**Playable today** (Phases 0–2.5 shipped): the full single-player game — random boards or
any of 9,354 real aired episodes (seasons 1–42) with their actual Daily Doubles, fuzzy- and
number-aware judged text answers, Single → Double → Final rounds with wagering, era
filtering, seeded shareable boards, an optional answer timer, sound effects, local stats
with Coryat score and played-episode history, and a phone-friendly transposed board. See
[docs/ROADMAP.md](docs/ROADMAP.md) for what's next (deployment is up next, then AI).

## Repo layout

```
apps/
  web/    React 19 + TypeScript + Vite + Tailwind/shadcn (Vitest, ESLint, Prettier)
          src/routes/ (landing, play, settings, stats) · src/game/ (reducer, judging-adjacent
          logic, stats, sounds) · src/components/ (board, dialogs; ui/ = vendored shadcn)
  api/    FastAPI + Python 3.12, managed by uv (pytest, ruff, mypy --strict)
          src/jeopardy_api/ (routers, db.py, matching.py, cleaning.py) · scripts/ingest_data.py
  mobile/ (planned) React Native / Expo
infra/    AWS CDK app (S3+CloudFront web, App Runner API) — see docs/DEPLOYMENT.md
docs/     Product roadmap, backlog, architecture notes, ADRs, workflow, deployment
CLAUDE.md Development standards (workflow, quality gates, documentation discipline)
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

## Releases

Releases are automated by [release-please](https://github.com/googleapis/release-please)
(`.github/workflows/release-please.yml`), driven by conventional commit messages:

1. Work lands on `main` via squash-merged PRs with conventional titles (`feat: …`, `fix: …`).
2. After each merge, release-please updates (or opens) a standing **release PR** that
   accumulates the changelog and the next version, computed from commit prefixes:
   - only `fix:` → patch (0.1.0 → 0.1.1)
   - any `feat:` → minor (0.1.0 → 0.2.0)
   - `feat!:` / `BREAKING CHANGE:` → major (pre-1.0: minor)
   - only `chore:` / `ci:` / `docs:` / `refactor:` / `test:` → no release, excluded from changelog
3. **Merging the release PR is the release.** release-please tags `vX.Y.Z`, publishes the
   GitHub Release with the changelog as notes, and commits the `CHANGELOG.md` + version bump.
   Merge it whenever you want to ship; it accumulates until then.

Notes:

- CI doesn't run on the release PR (GitHub blocks workflows triggered by the Actions bot).
  It only touches the changelog and version, so it's safe to merge on sight.
- `CHANGELOG.md` is machine-generated and excluded from Prettier.
- To force a specific version, merge a commit whose body has a `Release-As: x.y.z` footer.
- Releases are currently tag + notes only; a deploy pipeline hangs off the tag in Phase 6
  (see [docs/ROADMAP.md](docs/ROADMAP.md)).

## Where things are headed

The product plan lives in [docs/ROADMAP.md](docs/ROADMAP.md) (phases 0–2 shipped; next up:
game modes & history, then AI opponents); the itemized work queue in
[docs/BACKLOG.md](docs/BACKLOG.md); design decisions in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
and [docs/adr/](docs/adr/). Development process — feature branches, conventional commits,
automated releases — is in [docs/WORKFLOW.md](docs/WORKFLOW.md), and the full set of
standards and practices (including documentation discipline) in [CLAUDE.md](CLAUDE.md).

## Data & trademark note

The clue dataset is community-collected from publicly aired episodes; use it for personal/
educational projects. "Jeopardy!" is a trademark of Jeopardy Productions, Inc. — keep this
project non-commercial and unaffiliated.
