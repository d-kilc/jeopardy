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

Table-by-table detail, constraints, and the procedure for changing the schema live in
[DATA-MODEL.md](DATA-MODEL.md).

Two stores with opposite lifecycles, deliberately kept apart ([ADR 0004](adr/0004-user-data-storage.md)):
clues are read-only and disposable (rebuild from the dataset), user data is written constantly
and cannot be recreated. `db.py` owns clue SQL, `userdata.py` owns accounts, invites, and game
history — no ORM in either, so schema changes are hand-written Alembic migrations in
`apps/api/migrations/`.

The managed Postgres closes connections that sit idle, so the pool checks each one before
handing it out (`check=` in `userdata.pool`) and replaces it if it is dead. If the database
cannot be reached at all, `main.py` turns the error into a 503.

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

**Everything except `/api/health` requires a signed-in member**
([ADR 0007](adr/0007-private-app.md)). Two checks, applied by `deps.py`: the bearer token
must verify against the Cognito pool's JWKS (`auth.py`), and the caller must have an
account — which only redeeming an invite creates. A valid Google token is not membership.

The gate is applied at the clue router rather than per-endpoint, so a new endpoint is
private by default.

- `GET /api/health` — liveness + clue count. **Unauthenticated by design**: App Runner's
  container check and the Route53 probe hit it directly, so gating it takes the service
  down.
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

Accounts, invites, and history (all require a verified token; only the first tolerates a
non-member, since it is how you become one):

- `POST /api/account` — redeem an invite. This is registration. Idempotent for an existing
  account, so signing in twice never burns a second invite; a failed redemption deletes the
  user it just created, so a bad code cannot leave an account that bypassed the gate.
- `GET /api/me` — the account, refreshing email/name from the token on each read so a
  changed Google profile lands without a separate sync. Never returns the auth subject.
- `GET /api/games` / `POST /api/games` / `DELETE /api/games` — history: list, record, reset.
- `GET /api/stats` — per-category strength aggregated across every game (one `GROUP BY`).
- `DELETE /api/account` — deletes the account and its history. The redeemed invite survives
  with a NULL redeemer, so it cannot be recycled by deleting and re-joining.

Request schemas mirror the database CHECK constraints (episode games require an air date,
random games must not carry one, `right <= total`), so a malformed body is a 422 rather
than a 500 surfacing Postgres.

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
  presentation-focused. State is client-side until Phase 3's server sessions. Scoring
  corrections go through it too: `answerOverridden` ("Close enough") reverses a wrong
  judgment the player disagrees with, rewriting the review entry as well as the board result
  so the summary and the recorded stats follow from one change.
- **Auth** (`src/auth/`): authorization code + PKCE against the Cognito hosted UI.
  `pkce.ts` generates a per-attempt verifier and state (sessionStorage, removed as read —
  a leftover verifier is a replay opportunity); `AuthCallback` verifies the returned state
  before exchanging anything, which is what stops a code injected by someone else being
  redeemed here. `tokens.ts` owns storage and refresh; `AuthProvider` restores on load,
  refreshes before expiry, and registers a token supplier with `api.ts` so every request
  carries a bearer token. Tokens live in localStorage — the tradeoff (XSS becomes account
  access for the life of the refresh token; a cookie-based BFF is the upgrade path) is
  documented in `tokens.ts`.
- **Route guard**: `RequireMember` in `App.tsx` sends non-members to `/join`. It reads the
  membership state `AuthProvider` resolves per account — the check is keyed on the token's
  `sub`, so a token refresh (which swaps the token but not the person) does not re-run it and
  blank the page. It distinguishes signed-out from signed-in-but-uninvited from "we could not
  tell": a 5xx shows an unavailable notice rather than blaming the visitor for an outage, a
  401 means the API refused the token and ends the session on the spot, and
  no route (`/join` included) renders a decision while the answer is still unknown. That
  unknown window costs a round trip, so it renders through `components/Pending.tsx`, which
  stays silent for 250ms and only then says what it is doing — quick checks pass unremarked,
  a cold API start reads as working rather than broken. For a signed-in non-member, `/join`
  names the Google account in use and offers to switch: membership belongs to one Google
  identity, and a member signed in with another is indistinguishable from a stranger.
  This is convenience, not security — `/api/board` is an HTTP endpoint, and the API is the
  boundary.
- **Persistence**: settings stay in a versioned localStorage store (`settings.tsx`, behind
  `SettingsProvider`), sanitizing corrupt data to defaults. **Game history is server-side**
  (`game/history.ts` + `useHistory`); `game/stats.ts` keeps the pure summarizing helpers and
  its localStorage store now holds only pre-accounts games awaiting import. The import
  uploads oldest-first and clears local storage only after every upload succeeds — that
  ordering is what makes it idempotent without risking data loss on a partial run.
- **Styling**: Tailwind v4 with shadcn/ui (vendored in `components/ui/`); the Jeopardy
  palette is mapped onto the shadcn design tokens in `index.css`, with reduced-motion
  handling and the board/wager animations defined there too.
- **Audio**: `game/sounds.ts` synthesizes effects via Web Audio (no assets); everything
  no-ops without `AudioContext`.

Game state lives in the client for now (single player, nothing to cheat but yourself).
When AI opponents/multiplayer arrive, state moves server-side into a game-session model.

## Authentication (`jeopardy_api/auth.py`, ADR 0005)

Cognito federates to Google; the API verifies **ID tokens** locally against the pool's JWKS
and never calls Cognito per request. ID rather than access tokens because Cognito's access
token carries no email or name, which first sign-in needs to create a user row.

Two pins carry the security, both covered by tests that build the forgery by hand:

- **RS256 only** — an open algorithm list admits `alg: none` and HS256 confusion, where a
  token signed with the _public_ key as an HMAC secret verifies.
- **`token_use` must be `id`** — an access token from the same pool is signed by the same
  keys and passes every other check, so this is the only thing separating them.

Every rejection is the same opaque 401: saying which check failed tells an attacker which
part of the forgery to fix.

## Deployment (ADR 0002)

CDK (TypeScript, `infra/`) provisions: S3 + CloudFront for the web build, with CloudFront
proxying `/api/*` to App Runner running the API container — one domain, no CORS, mirroring
the dev proxy. The container bakes the SQLite DB in at build time (`apps/api/Dockerfile`),
so a clue deploy is immutable code + data. User data lives on managed Postgres outside AWS
([ADR 0006](adr/0006-managed-postgres-off-aws.md)) — an App Runner VPC connector would route
all egress through the VPC and cut the API off from Cognito's JWKS, and restoring that costs
more than the budget allows. Identity is a Cognito user pool with Google federated in. CD
rides release tags via a GitHub OIDC role. Full topology, resource
inventory, deploy mechanics, and operations runbook: **[DEPLOYMENT.md](DEPLOYMENT.md)**.
Live multiplayer will later move the same image to Fargate (App Runner lacks WebSockets).
