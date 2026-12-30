# CLAUDE.md — development standards for this repo

Guidance for AI agents (and humans) working in this repository. These are established
practices, not suggestions — deviations should be deliberate and discussed.

## What this is

A Jeopardy! game: React web app (`apps/web`) + FastAPI backend (`apps/api`) + AWS CDK infra
(`infra/`) in a pnpm/uv monorepo. ~544k real clues in a SQLite DB built by an ingest script
(baked into the API container for deploys). **The app is private and invite-only**
([ADR 0007](docs/adr/0007-private-app.md)) — every route but `/api/health` requires a
signed-in member. Product direction lives in `docs/ROADMAP.md`;
the work queue in `docs/BACKLOG.md`; architecture and decision records in
`docs/ARCHITECTURE.md` and `docs/adr/`; the database schema in `docs/DATA-MODEL.md`; hosting and operations in `docs/DEPLOYMENT.md`.

## Commands (run from the repo root)

| Command                                      | Purpose                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm setup`                                 | Install JS + Python deps (pnpm install, uv sync)                                                 |
| `pnpm dev`                                   | Web (:5173) + API (:8000) dev servers                                                            |
| `pnpm check`                                 | Everything CI runs: format check, lint, typecheck, test, build — **must be green before any PR** |
| `pnpm format`                                | Prettier + ruff format (run before committing)                                                   |
| `pnpm test` / `pnpm typecheck` / `pnpm lint` | Individual gates (each has `:web` / `:api` variants)                                             |
| `pnpm data:ingest`                           | Build/refresh `apps/api/data/clues.db` (gitignored)                                              |

## Workflow (non-negotiable)

1. **Never commit to `main`.** Branch from main with a conventional prefix:
   `feat/…`, `fix/…`, `chore/…`, `ci/…`, `docs/…`, `refactor/…`, `test/…`.
2. **Conventional commits** (`feat:`, `fix:`, …) — they drive release-please's version bumps
   and changelog. `feat:` → minor, `fix:` → patch, `feat!:`/`BREAKING CHANGE:` → major.
3. Open a PR (`gh pr create`) with a conventional title; wait for CI; **squash-merge** so
   main history stays one conventional commit per PR.
4. **Releases**: release-please maintains a standing release PR; merging it tags the version
   and publishes the GitHub Release. Never edit `CHANGELOG.md` by hand (it's generated and
   Prettier-ignored). The release PR gets no CI (bot-created) — that's expected; merge on
   sight. Merging it also deploys to production. Full details: `docs/WORKFLOW.md`.

## Quality gates

- `pnpm check` green locally before pushing — CI runs exactly the same steps, so "green
  locally" must mean "green in CI".
- **Every behavior change ships with tests.** Web: Vitest + Testing Library (query by role/
  label, not test-ids; integration tests render through the router via `MemoryRouter`).
  API: pytest via `TestClient` with a tmp SQLite fixture. Pure logic (reducer, matching,
  stats) gets direct unit tests. Infra: Vitest over the synthesized template
  (`infra/test/`) — a stack property that something else relies on gets pinned there.
- **Watch a regression test fail before you trust it.** Revert the fix (or neuter the branch
  it depends on), confirm the new test goes red for the stated reason, then restore. A test
  that has never failed is a claim, not evidence. Three ways they pass against the very bug
  they describe, all seen in this repo:
  - **Seeding the state the code should produce.** Writing `sessionStorage.returnTo` by hand
    tests "given a destination, return there" — while the bug was that nothing ever wrote
    one. Drive the flow from the user's entry point.
  - **Asserting what was already true.** A result built with `correct: true` counts as right
    in `buildRecord` whether or not the feature exists. Assert on output the change actually
    produces — run the reducer, then summarize its state.
  - **Instant mocks closing the window.** A promise that resolves in a microtask hides every
    bug that lives in the gap between request and response. Where the defect is a stale
    intermediate state, hang the mock (`new Promise(() => {})`) so the gap is observable.
- Strict typing everywhere: `tsc` strict and `mypy --strict` are CI gates. Don't weaken
  configs to make an error go away.
- Formatting is enforced (`prettier --check`, `ruff format --check`) — run `pnpm format`
  before committing; docs/markdown count.
- **UI changes get verified live**, not just through jsdom: run `pnpm dev` and check the real
  browser (the Chrome extension tooling works for this) before opening the PR.

## Documentation discipline (high importance)

Robust, current documentation is an explicit priority for this project.

- **When an item ships, mark it done in the same PR**: move it into its epic's "✅ Shipped"
  note in `docs/BACKLOG.md` (keep enough detail that the epic reads as a record), delete its
  row, and update the phase status in `docs/ROADMAP.md`. Fully finished epics get
  "— ✅ complete" in the heading.
- New product ideas get roadmapped and backlogged (with priority + size + acceptance
  criteria) even when they won't be built soon.
- Surprising or contested technical decisions become ADRs in `docs/adr/` (numbered, dated,
  with context/decision/consequences).
- **Schema changes update [docs/DATA-MODEL.md](docs/DATA-MODEL.md) in the same PR** as the
  migration — tables, columns, constraints, and the new Alembic head. A schema doc that
  drifts is worse than none, because it gets believed.
- **Keep every doc fresh, not just the backlog**: when shipping touches API surface, routes,
  stores, or commands, sweep the whole docs set — README (quickstart, scripts, "playable
  today"), ARCHITECTURE (API surface, frontend structure), WORKFLOW, and this file — in the
  shipping PR. Periodically audit for drift even without a trigger; stale docs are bugs.
- **Each topic has one home; everywhere else links to it.** README: what this is and how to
  run it. ARCHITECTURE: how it works (its diagrams change with the code). DATA-MODEL: tables.
  DEPLOYMENT: hosting and the runbook. WORKFLOW: shipping. ROADMAP: direction. BACKLOG: the
  queue. Two copies of a fact drift apart, which is how most of the stale docs here started.
- **Release milestones live in BACKLOG.md**: the milestone table maps epics to versions;
  when a release is cut, mark its row released with the date. New epics get assigned to a
  milestone when added.
- This file is part of the discipline: when a standard or practice changes, update CLAUDE.md
  in the same PR.

## Code conventions

### Frontend (`apps/web`)

- React 19 + TypeScript strict + Vite; React Router in declarative mode (`react-router`
  imports); routes live in `src/routes/`, shared chrome in `src/components/Layout.tsx`.
- **shadcn/ui** components are vendored into `src/components/ui/` (generated; exempt from the
  react-refresh lint rule; regenerate via `pnpm dlx shadcn@latest add <component>` rather
  than hand-rolling equivalents). Styling is Tailwind v4; the Jeopardy palette is mapped onto
  the shadcn tokens in `src/index.css` (`--background` = stage blue, `--card`/`--popover` =
  board blue, `--primary` = gold). Use the tokens, not raw hex, in components.
- Game state is a **pure reducer** (`src/game/reducer.ts`) — new game mechanics go through
  reducer actions with unit tests, not component-local state.
- **Auth** lives in `src/auth/` (PKCE, token lifecycle, `AuthProvider`). Components ask for
  `user`/`getToken`, never for raw tokens; `api.ts` gets its token through
  `setTokenProvider` so it stays React-free. The `RequireMember` guard checks **membership**
  (`useAuth().membership`), not merely that someone is signed in — a Google token is free to
  anyone, and only a redeemed invite creates an account. It is still convenience, not
  security: the API is the boundary, so never rely on a hidden route.
- **Game history is server-side** (`game/history.ts`, `useHistory`). `game/stats.ts` keeps
  the pure summarizing helpers; its localStorage store now only holds pre-accounts games
  awaiting import. Don't add new writes to it.
- User preferences go through the **versioned settings store** (`src/settings.tsx`,
  localStorage `jeopardy.settings`): add a field, a sanitizing fallback in `load()`, a
  Settings card, and tests. Never scatter one-off localStorage keys — stats live in
  `src/game/stats.ts` (`jeopardy.stats.v1`) for the same reason.
- Animations must respect `prefers-reduced-motion` (a global collapse rule exists in
  `index.css`); sounds are synthesized in `src/game/sounds.ts` and must no-op safely without
  `AudioContext`.

### Backend (`apps/api`)

- FastAPI + Pydantic schemas (`schemas.py`); Python 3.12 (pinned in `.python-version`).
- **Two stores, one rule: all SQL for a store lives in its module** ([ADR 0004](docs/adr/0004-user-data-storage.md)).
  `db.py` owns clue reads (read-only SQLite, baked into the image, rebuilt by the ingest);
  `userdata.py` owns accounts, invites, and game history (Postgres, must outlive deploys).
  The clue DB is **not** migrating to Postgres — don't "finish the migration".
- **No ORM.** Queries are hand-written in both modules; schema changes are Alembic
  migrations (`apps/api/migrations/`) containing raw SQL. `--autogenerate` does not apply —
  there is no model metadata to diff, and it would not produce the CHECK constraints the
  schema relies on. Scaffold with `uv run alembic revision -m "..."`, then write the DDL.
- **User-data tests run against a real Postgres** — with no ORM there is no model to diff
  against the schema, so executing the real SQL is what catches drift. `docker compose up -d db`,
  then `export TEST_DATABASE_URL=postgresql://jeopardy:jeopardy@localhost:55432/jeopardy_test`.
  Without it those tests skip (clue-only work needs no database); CI sets
  `REQUIRE_POSTGRES_TESTS=1` so a missing database fails instead of skipping silently.
- **Never send `correct_response` to the client** except from the check-answer endpoint after
  a guess. Judging is server-side only.
- **New endpoints are private by default.** The clue router carries the `member` dependency
  ([ADR 0007](docs/adr/0007-private-app.md)); add routes to a gated router rather than
  remembering a decorator. The only unauthenticated route is `/api/health` (App Runner and
  Route53 probe it) and the only member-optional one is invite redemption. A valid Google
  token is _not_ membership — anyone can get one; only a redeemed invite creates an account.
- **Auth changes need the attack tests.** `tests/test_auth.py` builds `alg: none` and HS256
  confusion forgeries by hand (going around PyJWT's signing guard on purpose), and
  `test_private_app.py` walks every route anonymously and with a valid-but-uninvited token.
  Both must stay green; a new route belongs in that route list.
- Answer judging (`matching.py` + `numbers.py`): normalization + variant expansion + digit/
  ordinal/initialism forms + a three-guard max score (ratio / token_sort_ratio /
  token-subset), threshold 90. **Any judging surprise becomes a row in
  `apps/api/tests/golden_judgments.py`** — that file is the judge's contract; threshold or
  rule changes must keep every entry green.
- Ingest changes (`scripts/ingest_data.py`, `cleaning.py`) require re-running
  `pnpm data:ingest` locally and sanity-checking the printed sample row.

### Infra (`infra/`)

- AWS CDK in TypeScript; `infra` typechecks as part of `pnpm check`. Deploys: see
  `docs/DEPLOYMENT.md`. Never create AWS resources by hand — everything goes through the
  stack, and stack changes ship like any other PR.

## Gotchas worth knowing

- **CloudFront custom error responses are distribution-wide** — they rewrite `/api/*`
  responses too. One (403 → 200 `/index.html`, for SPA routing) turned the API's "not a
  member" into a cacheable HTML page and locked the owner out for days. SPA routing is a
  CloudFront Function on the S3 behavior instead; don't add `errorResponses` back.
  `infra/test/distribution.test.ts` pins this, and the deploy workflow smoke-tests the live
  site for it after every deploy.
- **API responses are never cacheable**: `Cache-Control: no-store` from a middleware in
  `main.py`, and `cache: 'no-store'` on every fetch in `api.ts`. New fetches go through
  `api.ts` so they inherit it.
- **Pooled Postgres connections go stale.** The managed database closes idle ones, and an
  unchecked pool made the first request of nearly every visit a 500. Keep `check=` on the
  pool in `userdata.py`, and get connections only through `userdata.connection()`.
- **`index.html` must stay `no-cache`** (and only the hashed assets `immutable`). Without a
  policy, browsers keep running the previous release for days after a deploy. When a fixed
  bug "comes back", check which bundle the browser is running before reopening it.
- `pnpm ci` is a reserved pnpm command — ours is `pnpm check`.
- The board response includes `daily_double` (accepted MVP tradeoff, hidden once server-side
  sessions exist — see backlog).
- Era cutoff is `2001-11-26` (clue values doubled); `era=modern` is the client default.
- Board/final endpoints accept `seed` for deterministic, shareable games — keep new
  randomness flowing through the seeded RNG or seeds break.
- Dataset column semantics are inverted from quiz convention: the TSV's `answer` is the clue
  text, `question` is the correct response; the DB renames them `clue_text` /
  `correct_response`.
- "Jeopardy!" is a trademark — this project stays personal and non-commercial; don't add
  official branding assets.
