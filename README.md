# Jeopardy!

Play Jeopardy! with real clues from 42 seasons of the show. Deal a random board or replay any
of 9,354 aired episodes, type your answers, and keep your game history on every device.

It is a React web app with a FastAPI backend, hosted on AWS. The clues come from
[jwolle1/jeopardy_clue_dataset](https://github.com/jwolle1/jeopardy_clue_dataset): 543,868 of
them after cleanup.

> **The hosted app is private and invite-only.** Signing in with Google says who you are; an
> invite from the owner is what makes you a member. There is no anonymous play and no public
> demo ([ADR 0007](docs/adr/0007-private-app.md)). You can still
> [run your own copy](#getting-started).

**Contents:** [What you can do](#what-you-can-do) · [How it works](#how-it-works) ·
[Getting started](#getting-started) · [Tests and checks](#tests-and-checks) ·
[Scripts](#scripts) · [Shipping a change](#shipping-a-change) ·
[Inviting people](#inviting-people) · [Documentation](#documentation) ·
[Status](#status)

## What you can do

- **Play a full game.** Two rounds, hidden Daily Doubles with wagers, and Final Jeopardy! if
  you get there with a positive score.
- **Replay a real episode.** Pick a season and air date to get that night's actual boards,
  Daily Doubles and Final.
- **Answer roughly right.** Typos, word order and missing articles are forgiven, and so are
  "FDR" for Franklin D. Roosevelt and "fourteen ninety-two" for 1492. When the judge still
  gets it wrong, "Close enough" overrules it.
- **Share a board.** Every random game has a seed in its URL, and the same link deals another
  member the same game (if both of you have the same clue era selected).
- **Track how you are doing.** Scores, Coryat scores (your score with the wagering taken out)
  and your strongest and weakest categories follow your account across devices.
- **Make it yours.** Choose the clue era, an answer timer, and sound effects. The board
  re-lays itself out for phones.

## How it works

```mermaid
flowchart TB
    B["Browser<br/>React app"] --> CF["CloudFront<br/>one domain for everything"]
    B -->|"sign in"| COG["Cognito + Google"]
    CF -->|"pages"| S3["S3<br/>web build"]
    CF -->|"/api/*"| API["App Runner<br/>FastAPI + SQLite clues"]
    API --> PG[("Postgres<br/>accounts, history")]
```

The browser runs the game; the API deals boards, judges answers and stores history. Clues are
a read-only SQLite file built into the API image. Accounts and history live in Postgres,
because they have to outlive a deploy. Every API route except the health check requires a
signed-in member.

**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains all of this properly**, with diagrams
of the system, the sign-in flow and the game itself.

### Repo layout

```
apps/
  web/     React 19 + TypeScript + Vite + Tailwind/shadcn
           src/routes/ pages · src/game/ rules, stats, history · src/auth/ sign-in ·
           src/components/ board and dialogs (ui/ is vendored shadcn)
  api/     FastAPI + Python 3.12, managed by uv
           src/jeopardy_api/ routers, judging, auth, and the two data stores ·
           migrations/ Postgres schema (Alembic) · scripts/ ingest and invites
infra/     AWS CDK stack: hosting, sign-in, deploy role, alarms
docs/      Architecture, data model, deployment, workflow, roadmap, backlog, decisions
CLAUDE.md  Development standards, for AI agents and humans
```

## Getting started

You need:

- **Node 22 or newer** and [pnpm](https://pnpm.io) (`corepack enable`)
- **[uv](https://docs.astral.sh/uv/)**, which installs Python 3.12 for you
- **Docker**, for a local Postgres

### 1. Install, and build the clue database

```bash
pnpm setup         # JS and Python dependencies, plus the pre-commit hooks
pnpm data:ingest   # downloads the dataset (~100 MB) into apps/api/data/clues.db
```

### 2. Create a local user database

```bash
docker compose up -d --wait db
docker compose exec db createdb -U jeopardy jeopardy_dev
```

Use `jeopardy_dev` for playing and leave `jeopardy_test` to the tests, which empty every table
each time they run.

### 3. Configure the API

The app is private, so without these every route but the health check answers 503. The
Cognito values are identifiers, not secrets. The deployed pool accepts sign-ins from
`http://localhost:5173`, so local sign-in works with your real Google account.

```bash
export DATABASE_URL='postgresql://jeopardy:jeopardy@localhost:55432/jeopardy_dev'
export COGNITO_REGION=us-east-1
export COGNITO_USER_POOL_ID=us-east-1_XNA00QJKs
export COGNITO_CLIENT_ID=6ovqeak37espujk3vm4c0jb6pd
```

### 4. Create the schema and an invite, then start

```bash
cd apps/api
uv run alembic upgrade head
uv run python scripts/manage_invites.py issue --note "local"
cd ../..
pnpm dev           # web on :5173, API on :8000
```

Open <http://localhost:5173/join>, sign in, and enter the code the script printed. (The link it
prints is for production.) Interactive API docs are at <http://localhost:8000/docs>.

### Working on clues or judging only

You need no Postgres and no configuration. `pnpm test:api` covers judging, ingest and board
building on its own, and skips the user-data tests.

### Configuration reference

| Variable                                        | Read by | What it does                                                                       |
| ----------------------------------------------- | ------- | ---------------------------------------------------------------------------------- |
| `DATABASE_URL`                                  | API     | Postgres for accounts and history. Anything but a Postgres URL counts as unset     |
| `COGNITO_REGION`, `_USER_POOL_ID`, `_CLIENT_ID` | API     | Which pool's tokens to accept. All three are required                              |
| `JEOPARDY_DB_PATH`                              | API     | Clue database location. Defaults to `apps/api/data/clues.db`                       |
| `CLOUDFRONT_SECRET`                             | API     | Production only: refuse requests that did not come through CloudFront              |
| `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_CLIENT_ID` | Web     | Point the web app at another pool. Default to the deployed one                     |
| `TEST_DATABASE_URL`                             | Tests   | Postgres for the user-data tests, which are skipped without it. **Gets truncated** |
| `REQUIRE_POSTGRES_TESTS`                        | Tests   | `1` makes a missing test database a failure instead of a skip. CI sets it          |

### When something is off

| You see                               | Usually because                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| "Accounts are unavailable"            | The API is missing a variable from step 3, or cannot reach Postgres           |
| A demand for an invite code           | This Google account has no row in _this_ database. Issue a local invite       |
| Cognito rejects the redirect          | The web app is not on port 5173, the only local address registered            |
| "Clue database not found"             | `pnpm data:ingest` has not run                                                |
| Tests pass locally and fail in CI     | The user-data tests were skipped. Look for "skipped" in the output            |
| Your local account and games are gone | `DATABASE_URL` and `TEST_DATABASE_URL` point at the same database             |
| A production problem                  | Start with the runbook in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#operations) |

## Tests and checks

`pnpm check` runs what CI runs, and must be green before a PR. To include the user-data tests,
which CI always runs:

```bash
export TEST_DATABASE_URL=postgresql://jeopardy:jeopardy@localhost:55432/jeopardy_test
pnpm check
```

| Area  | Tests                                                                 | Static checks         |
| ----- | --------------------------------------------------------------------- | --------------------- |
| Web   | Vitest + Testing Library; integration tests render the routed app     | ESLint, `tsc` strict  |
| API   | pytest against real SQLite and Postgres, with genuinely signed tokens | ruff, `mypy --strict` |
| Infra | Vitest over the synthesized CloudFormation template                   | `tsc` strict          |
| All   |                                                                       | Prettier, ruff format |

## Scripts

Run from the repo root.

| Script                                       | What it does                                                    |
| -------------------------------------------- | --------------------------------------------------------------- |
| `pnpm setup`                                 | Install everything, including the pre-commit hooks              |
| `pnpm dev`                                   | Web and API dev servers together (`dev:web`, `dev:api` for one) |
| `pnpm check`                                 | Everything CI runs: format, lint, typecheck, test, build        |
| `pnpm test` / `pnpm lint` / `pnpm typecheck` | One gate. Add `:web` or `:api` to narrow it                     |
| `pnpm format`                                | Prettier and ruff format, in place                              |
| `pnpm data:ingest`                           | Build or refresh the clue database                              |

## Shipping a change

1. Branch from `main` (`feat/…`, `fix/…`, `docs/…`). Never commit to `main` directly.
2. Open a PR with a [conventional](https://www.conventionalcommits.org) title, wait for CI, and
   squash-merge.
3. release-please keeps a release PR up to date. **Merging it is the release**: it tags the
   version and deploys to production.

[docs/WORKFLOW.md](docs/WORKFLOW.md) has the details, and [CLAUDE.md](CLAUDE.md) the standards
a change is held to.

## Inviting people

Invites are managed from your machine. There is deliberately no admin page: it would be
something to attack, guarding a handful of rows. Point `DATABASE_URL` at the production
database first.

```bash
cd apps/api
uv run python scripts/manage_invites.py issue --note "for Alex"   # prints a code and a link
uv run python scripts/manage_invites.py list --open               # not yet redeemed
uv run python scripts/manage_invites.py revoke ABC123             # unredeemed only
```

## Documentation

| Read this                                    | To find out                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the app works, end to end, with diagrams and the API reference          |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md)     | Every table, column and constraint, and how to change the schema            |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)     | Hosting, first-time setup, costs, and the runbook for when something breaks |
| [docs/WORKFLOW.md](docs/WORKFLOW.md)         | Branches, commits, PRs and releases                                         |
| [docs/ROADMAP.md](docs/ROADMAP.md)           | Where the product is going, phase by phase                                  |
| [docs/BACKLOG.md](docs/BACKLOG.md)           | The itemized work queue, and which release each piece belongs to            |
| [docs/adr/](docs/adr/)                       | Why the contested decisions went the way they did                           |
| [CLAUDE.md](CLAUDE.md)                       | Development standards and the gotchas worth knowing                         |
| [CHANGELOG.md](CHANGELOG.md)                 | What shipped in each version (generated; don't edit)                        |

## Status

The single-player game, hosting, accounts and server-side history have all shipped. Next is a
round of polish and richer stats, including a score timeline for each game. After that come AI
opponents and voice, then a React Native app and playing with friends. See
[docs/ROADMAP.md](docs/ROADMAP.md).

## Data and trademark

The clue dataset is community-collected from publicly aired episodes; use it for personal and
educational projects. "Jeopardy!" is a trademark of Jeopardy Productions, Inc. This project is
non-commercial and unaffiliated, and should stay that way.
