# Jeopardy!

A Jeopardy! game: React web app + FastAPI backend, with AI opponents, voice answering, and a
React Native app on the roadmap. Clue data comes from
[jwolle1/jeopardy_clue_dataset](https://github.com/jwolle1/jeopardy_clue_dataset) (~544k real
clues from seasons 1–42, cleaned at ingest).

**This is a private, invite-only app** ([ADR 0007](docs/adr/0007-private-app.md)). Every
route requires a signed-in member: you sign in with Google, and an invite from the owner is
what turns that into an account. There is no anonymous play and no public demo link.

**Playable today** (Phases 0–2.5 and the Phase 6 infrastructure/accounts tracks shipped):
the full single-player game — random boards or any of 9,354 real aired episodes
(seasons 1–42) with their actual Daily Doubles, fuzzy- and number-aware judged text answers,
Single → Double → Final rounds with wagering, era filtering, seeded shareable boards, an
optional answer timer, sound effects, a phone-friendly transposed board, and game history
with Coryat score kept server-side per account. See [docs/ROADMAP.md](docs/ROADMAP.md) for
what's next (AI opponents and voice).

## Repo layout

```
apps/
  web/    React 19 + TypeScript + Vite + Tailwind/shadcn (Vitest, ESLint, Prettier)
          src/routes/ (landing, play, episodes, settings, stats, join, auth callback) ·
          src/auth/ (PKCE sign-in, token lifecycle) · src/game/ (reducer, stats, history,
          sounds) · src/components/ (board, dialogs; ui/ = vendored shadcn)
  api/    FastAPI + Python 3.12, managed by uv (pytest, ruff, mypy --strict)
          src/jeopardy_api/ (routers, db.py = clues, userdata.py = accounts, auth.py,
          deps.py, matching.py) · migrations/ (Alembic) · scripts/
  mobile/ (planned) React Native / Expo
infra/    AWS CDK app (S3+CloudFront web, App Runner API, Cognito) — see docs/DEPLOYMENT.md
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
docker compose up -d db   # Postgres for accounts and history
```

Because the app is private, the API needs identity and user-data configuration or every
route answers 503. Point it at the deployed Cognito pool — `http://localhost:5173/auth/callback`
is already a registered callback URL, so local sign-in works against real Google:

```bash
export DATABASE_URL='postgresql://jeopardy:jeopardy@localhost:55432/jeopardy_test'
export COGNITO_REGION=us-east-1
export COGNITO_USER_POOL_ID=us-east-1_XNA00QJKs
export COGNITO_CLIENT_ID=6ovqeak37espujk3vm4c0jb6pd

cd apps/api && uv run alembic upgrade head        # create the user-data schema
uv run python scripts/manage_invites.py issue     # an invite for your local database
cd ../.. && pnpm dev                              # web (:5173) + api (:8000)
```

Open http://localhost:5173, sign in, and redeem the code the script printed. API docs live
at http://localhost:8000/docs.

Working on clues only? The clue database is separate and read-only
([ADR 0004](docs/adr/0004-user-data-storage.md)), so `pnpm test:api` covers judging, ingest,
and board logic with no Postgres at all — the user-data tests skip themselves.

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

Invites are issued from the API package (they are rare, and an admin endpoint would be an
attack surface guarding a handful of rows):

```bash
cd apps/api
DATABASE_URL='postgresql://...' uv run python scripts/manage_invites.py issue --note "for Alex"
DATABASE_URL='postgresql://...' uv run python scripts/manage_invites.py list --open
DATABASE_URL='postgresql://...' uv run python scripts/manage_invites.py revoke ABC123
```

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
