# Architecture

## Monorepo

pnpm workspaces hold the JS packages; the Python API lives alongside them and is driven by uv.
Root `package.json` scripts (and CI) fan out to both toolchains so there is one set of commands
regardless of language. A future `packages/` directory will hold shared code (e.g. a typed API
client shared by web and mobile).

| Piece     | Choice                              | Why                                                                                                                                                   |
| --------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web       | React 19 + Vite + TypeScript strict | Fast dev loop; RN later keeps us in the React ecosystem                                                                                               |
| API       | FastAPI + Python 3.12               | Pydantic models double as API docs; Python is the right home for fuzzy matching and later AI-opponent work                                            |
| Clues     | SQLite (`apps/api/data/clues.db`)   | Read-only, rebuilt by the ingest, baked into the image — 550k rows is nothing for SQLite and it stays put                                             |
| User data | Postgres (`userdata.py`, Alembic)   | Accounts/invites/history must outlive a deploy; relational because leaderboards and social play are joins ([ADR 0004](adr/0004-user-data-storage.md)) |
| Matching  | RapidFuzz                           | Fast C++ token-based similarity, no ML infra needed for MVP                                                                                           |
| CI        | GitHub Actions                      | Free for public repos; jobs mirror `pnpm check` exactly                                                                                               |

## Data pipeline

`apps/api/scripts/ingest_data.py` downloads `combined_season1-42.tsv` from the dataset repo and
loads it into SQLite. Dataset columns follow Jeopardy! convention — its `answer` column is the
clue shown to contestants and `question` is the correct response — so we rename them to
`clue_text` and `correct_response` at ingest to keep the code unambiguous. The data directory is
gitignored; every dev machine (and eventually the deploy pipeline) builds it from the script.

## User data (`jeopardy_api/userdata.py`)

Two stores with opposite lifecycles, deliberately kept apart ([ADR 0004](adr/0004-user-data-storage.md)):
clues are read-only and disposable (rebuild from the dataset), user data is written constantly
and cannot be recreated. `db.py` owns clue SQL, `userdata.py` owns accounts, invites, and game
history — no ORM in either, so schema changes are hand-written Alembic migrations in
`apps/api/migrations/`.

`DATABASE_URL` configures it; unset means clue-only, so local clue work and the health check
never need Postgres. `docker compose up -d db` provides a disposable local instance. The
`games`/`game_categories` tables mirror the web client's `GameRecord` so importing local
history on first sign-in is a translation rather than a redesign, and per-category tallies are
a child table rather than JSON so category strength across games is one `GROUP BY`.

## Answer judging (`jeopardy_api/matching.py`)

1. **Normalize** both guess and answer: lowercase, strip diacritics/punctuation, drop
   question framing ("what is…"), drop leading articles, collapse whitespace.
2. **Expand** the canonical answer into acceptable variants using dataset conventions:
   `(William) Shakespeare` → both forms; `Holland (or the Netherlands)` and `car/automobile` →
   alternates.
3. **Score** as the max of three guards, accept ≥ 90: RapidFuzz `ratio` (forgives typos),
   `token_sort_ratio` (forgives word order), and a token-subset rule that accepts partial
   answers like "Lincoln" for "Abraham Lincoln" (but never a stray "of" for "Wizard of Oz").
   Each guard is strict on its own axis, so near-misses like "Austria" for "Australia" fail
   all three.

Judging happens server-side only; the board endpoint never sends `correct_response` to the
client. The threshold and rules will be tuned against real gameplay (see backlog: judging
telemetry + golden test set).

## API surface

- `GET /api/health` — liveness + clue count
- `GET /api/board?round=1&era=modern&seed=abc` — random board: 6 categories × 5 clues
  (grouped by category + air date so difficulty ramps correctly), with one Daily Double in
  round 1 / two in round 2 (never the cheapest row). `era` filters by the 2001-11-26
  value-doubling cutoff; `seed` makes the board and DD placement reproducible (shareable
  games; the RNG is salted per round so one seed drives the whole game).
- `GET /api/board?round=1&date=2003-09-08` — one aired episode's actual board instead
  (`date` takes precedence over era/seed); Daily Doubles come from the dataset's real
  placements, categories keep board order.
- `GET /api/final?seed=abc` / `?date=...` — a seedable random Final, or an episode's actual one
- `GET /api/seasons` — seasons 1–42 with episode counts and date ranges (derived at ingest:
  seasons run September–July, August off-air)
- `GET /api/episodes?season=N` — air dates with clue counts and a `complete` flag (a full
  game is 61 clues; unrevealed/media clues make many partial)
- `POST /api/check-answer` — `{clue_id, guess}` → `{correct, score, correct_response}`

Board responses never include `correct_response`. They do include the `daily_double` flag —
an accepted single-player tradeoff, hidden once server-side sessions exist (Phase 3).

## Frontend structure (`apps/web/src`)

- **Routing**: React Router declarative mode; `routes/` holds the pages (`Landing`, `Play`,
  `Episodes`, `SettingsPage`, `Stats`, `NotFound`), `components/Layout.tsx` the shared
  header/nav. `/play` reads `seed` (random games) or `date` (episode games) from the URL.
- **Board layouts**: `components/Board.tsx` renders the classic grid on desktop and a
  transposed layout (categories down the left, clues as rows) below the sm breakpoint,
  switched via a matchMedia hook so only one board exists in the accessibility tree.
- **Game state**: one pure reducer (`game/reducer.ts`) drives the entire play flow
  (board → wager → clue → rounds → final → summary); components dispatch actions and stay
  presentation-focused. State is client-side until Phase 3's server sessions.
- **Persistence**: two versioned localStorage stores — settings (`settings.tsx`, behind a
  `SettingsProvider` context) and game history/stats (`game/stats.ts`, Coryat scoring and
  category tallies). Both sanitize corrupt data to defaults and move server-side with
  accounts (Phase 6).
- **Styling**: Tailwind v4 with shadcn/ui (vendored in `components/ui/`); the Jeopardy
  palette is mapped onto the shadcn design tokens in `index.css`, with reduced-motion
  handling and the board/wager animations defined there too.
- **Audio**: `game/sounds.ts` synthesizes effects via Web Audio (no assets); everything
  no-ops without `AudioContext`.

Game state lives in the client for now (single player, nothing to cheat but yourself).
When AI opponents/multiplayer arrive, state moves server-side into a game-session model.

## Deployment (ADR 0002)

CDK (TypeScript, `infra/`) provisions: S3 + CloudFront for the web build, with CloudFront
proxying `/api/*` to App Runner running the API container — one domain, no CORS, mirroring
the dev proxy. The container bakes the SQLite DB in at build time (`apps/api/Dockerfile`),
so a deploy is immutable code + data and there is no database server until accounts (then:
RDS Postgres). CD rides release tags via a GitHub OIDC role. Full topology, resource
inventory, deploy mechanics, and operations runbook: **[DEPLOYMENT.md](DEPLOYMENT.md)**.
Live multiplayer will later move the same image to Fargate (App Runner lacks WebSockets).
