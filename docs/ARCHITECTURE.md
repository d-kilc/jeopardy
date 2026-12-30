# Architecture

How the app works, end to end. For running it locally see the [README](../README.md); for
operating it in production see [DEPLOYMENT.md](DEPLOYMENT.md); for every table and column see
[DATA-MODEL.md](DATA-MODEL.md).

**Contents:** [The system](#the-system) · [A visit, start to finish](#a-visit-start-to-finish) ·
[Identity and access](#identity-and-access) · [The game](#the-game) ·
[Judging answers](#judging-answers) · [Data](#data) · [API reference](#api-reference) ·
[Web app structure](#web-app-structure) · [Hosting and delivery](#hosting-and-delivery) ·
[Rules that hold everywhere](#rules-that-hold-everywhere) ·
[Known limits](#known-limits) · [Decision records](#decision-records)

## The system

```mermaid
flowchart TB
    subgraph device["Player's browser"]
        WEB["React app<br/>game rules and state<br/>settings, sign-in tokens"]
    end

    subgraph aws["AWS (one CDK stack)"]
        CF["CloudFront<br/>the only public address"]
        S3["S3<br/>web build"]
        subgraph runner["App Runner container"]
            API["FastAPI<br/>access checks, boards,<br/>judging, history"]
            SQLITE[("SQLite<br/>543,868 clues<br/>read-only")]
        end
        COG["Cognito<br/>issues tokens"]
        SEC["Secrets Manager<br/>database URL,<br/>Google client secret"]
    end

    GOOGLE["Google<br/>holds the passwords"]
    PG[("Managed Postgres<br/>accounts, invites, history")]

    WEB -->|"pages and /api/*"| CF
    CF -->|"everything else"| S3
    CF -->|"/api/*, never cached"| API
    API --- SQLITE
    API -->|"TLS, pooled"| PG
    API -.->|"public signing keys"| COG
    API -.->|"injected at start"| SEC
    WEB -->|"sign in"| COG
    COG -->|"federates to"| GOOGLE
```

Four ideas explain most of it:

1. **The browser runs the game.** Phases, score and wagers live in a reducer in the web app.
   The server deals boards, judges answers, and remembers finished games.
2. **The API is the only thing that decides.** It verifies who is asking and whether they are a
   member on every request. Anything the web app hides is a convenience.
3. **Two databases with opposite lives.** Clues never change at runtime and can be rebuilt, so
   they ship inside the container. Accounts and history change constantly and cannot be
   recreated, so they live in Postgres ([ADR 0004](adr/0004-user-data-storage.md)).
4. **One domain.** CloudFront serves the web build and forwards `/api/*`, exactly as the Vite
   dev server does locally. The web app has no environment-specific API address, and CORS
   never comes up.

| Piece     | Choice                              | Why                                                                                                                                                           |
| --------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web       | React 19 + Vite + TypeScript strict | Fast dev loop; React Native later stays in the same ecosystem                                                                                                 |
| API       | FastAPI + Python 3.12               | Pydantic models double as API docs; Python suits fuzzy matching and later AI-opponent work                                                                    |
| Clues     | SQLite, baked into the image        | Read-only and rebuilt by the ingest; half a million rows is nothing for SQLite, and it needs no network hop                                                   |
| User data | Postgres, hand-written SQL, Alembic | Relational because leaderboards and social play are joins ([ADR 0004](adr/0004-user-data-storage.md)); off AWS ([0006](adr/0006-managed-postgres-off-aws.md)) |
| Identity  | Cognito, federated to Google        | No passwords to hold, and the same tokens will work for the mobile app ([ADR 0005](adr/0005-authentication.md))                                               |
| Matching  | RapidFuzz                           | Fast token-based similarity with no ML infrastructure                                                                                                         |
| Hosting   | App Runner, S3, CloudFront, CDK     | The simplest managed container on AWS, described entirely in code ([ADR 0002](adr/0002-deployment-architecture.md))                                           |

It is one repository: pnpm workspaces hold the JavaScript packages (`apps/web`, `infra`), and
the Python API (`apps/api`) sits beside them, driven by uv. Root scripts fan out to both, so
there is one set of commands. A future `packages/` will hold code shared with the mobile app.

## A visit, start to finish

```mermaid
sequenceDiagram
    autonumber
    actor P as Player
    participant W as Web app
    participant C as Cognito + Google
    participant A as API
    participant D as Postgres

    P->>W: open the app
    W->>W: read stored tokens
    alt no tokens, or the refresh is refused
        W-->>P: "Sign in with Google"
        P->>C: sign in
        C-->>W: one-time code
        W->>C: code + PKCE verifier
        C-->>W: ID token (1 hour), refresh token (30 days)
    else ID token expired
        W->>C: refresh token
        C-->>W: new ID token
    end
    W->>A: GET /api/me with the ID token
    A->>A: verify the signature
    A->>D: is there an account for this person?
    alt account exists
        A-->>W: 200
        W-->>P: the app
    else no account
        A-->>W: 403
        W-->>P: "Enter your invite code"
        P->>A: POST /api/account with the code
        A->>D: create the user, spend the invite
        A-->>W: 201, now a member
    end
```

Once in, a game is a handful of requests: one for each round's board, one for Final, one per
answer to judge, and one at the end to record the result.

## Identity and access

**Signed in and a member are different states** ([ADR 0007](adr/0007-private-app.md)). Anyone
with a Google account can get a valid token from the pool. Only redeeming an invite creates an
account. Most of the care in this area goes into never confusing the two.

### What the API checks

`deps.py` applies two checks, in order:

1. **Authentication** (`identity`): is this token genuine? `auth.py` verifies it locally
   against the pool's published keys, so no request waits on Cognito.
2. **Membership** (`member`): does this person have a row in `users`?

The clue router carries the `member` dependency as a whole, so a new clue endpoint is private
unless someone goes out of their way. The account router's endpoints take the verified caller
and look the account up themselves, because one of them (redeeming an invite) has to accept a
non-member. Only `/api/health` is open: App Runner and the uptime probe call it, and gating it
would take the service down.

The API verifies **ID tokens**, not access tokens, because Cognito's access tokens carry no
email or name and the first sign-in needs both. Two rules carry the security, and
`tests/test_auth.py` attacks each with a hand-built forgery:

- **RS256 only.** An open algorithm list admits `alg: none`, and tokens signed with the
  _public_ key as if it were a shared secret.
- **`token_use` must be `id`.** An access token from the same pool is signed by the same keys
  and passes every other check.

Every rejection is the same bare 401. Saying which check failed tells an attacker what to fix.

### What the web app does with the answer

`AuthProvider` resolves one membership state per person and everything else reads it. The nav,
the route guard (`RequireMember` in `App.tsx`) and `/join` must never disagree about who
someone is.

| The account check says                              | Meaning                          | The app shows                                     |
| --------------------------------------------------- | -------------------------------- | ------------------------------------------------- |
| 200                                                 | A member                         | The app                                           |
| 401, or the refresh token is refused                | The session is over              | "Sign in"; the stored tokens are dropped          |
| 403                                                 | A real person without an account | The invite form, naming the Google account in use |
| 503, any other error, or something that is not JSON | **We could not tell**            | "Accounts are unavailable"; the session is kept   |

The last row matters most. An outage must not look like a lost account, or people burn second
invites on accounts they already have. The two production incidents in
[DEPLOYMENT.md](DEPLOYMENT.md#operations) were both a version of that mistake.

Details worth knowing:

- The check is keyed on the person (the token's `sub`), not the token. The hourly refresh
  swaps the token without re-running the check, which would blank the page mid-game.
- While the answer is unknown, no page guesses. `components/Pending.tsx` stays silent for
  250 ms and only then says what it is doing, so quick checks don't flash a message.
- Membership belongs to one Google identity. A member who signs in with another address is
  indistinguishable from a stranger, which is why `/join` names the account and offers to
  switch.
- A refresh that fails for any reason, being offline included, counts as signed out.
- An invite link's code survives the trip through Google. The page a signed-out member was
  heading for does not yet: they land on `/stats`.

### Tokens in the browser

Sign-in uses the authorization code flow with PKCE (`src/auth/pkce.ts`). A per-attempt
verifier and state sit in sessionStorage and are removed as they are read, since a leftover
verifier is a replay opportunity. The callback checks the state before exchanging anything,
which stops a code injected by someone else from being redeemed here.

Tokens live in localStorage (`src/auth/tokens.ts`) so a sign-in survives a reload. The cost is
explicit: a cross-site scripting bug would expose the account for as long as the refresh token
lasts. A cookie-based backend is the upgrade path if this ever holds anything worth stealing.

## The game

One pure reducer (`apps/web/src/game/reducer.ts`) owns the whole flow. Components dispatch
actions and draw the current phase.

```mermaid
stateDiagram-v2
    [*] --> loading
    loading --> board: board dealt
    loading --> error: request failed
    error --> loading: retry

    board --> clue: pick a clue
    board --> wager: pick a Daily Double
    wager --> clue: place wager
    clue --> clue: answer, pass, or overrule
    clue --> board: close, clues remain

    board --> loading: round 1 over
    clue --> loading: round 1 over
    board --> loadingFinal: round 2 over
    clue --> loadingFinal: round 2 over
    board --> summary: round 2 over, score not positive
    clue --> summary: round 2 over, score not positive

    loadingFinal --> finalWager: clue dealt
    loadingFinal --> error: request failed
    finalWager --> finalClue: place wager
    finalClue --> finalClue: answer, pass, or overrule
    finalClue --> summary: close
    summary --> loading: play again
    summary --> [*]
```

- **What decides the board.** `/play?seed=…` is a random game and `/play?date=…` a real
  episode. A visit with neither gets a fresh seed written into the URL, so every random game is
  shareable by its link. The server mixes the seed with the round, so one seed drives the whole
  game. The clue era is a personal setting rather than part of the link, so two people see the
  same boards only if they share it.
- **Random boards are built from real categories.** Six category-and-air-date pairs are drawn,
  so a column's five clues belong together and get harder downwards. One Daily Double lands in
  round 1 and two in round 2, never in the cheapest row. Episode boards use the placements that
  actually aired.
- **Scoring.** A right answer adds the stake and a wrong one subtracts it. Passing is free,
  except on a wagered clue, where it loses the wager.
- **"Close enough"** (`answerOverridden`) lets the player overrule a wrong judgment. It
  rewrites the stored result as well as the score, so the summary and the recorded stats follow
  from the one change. It applies once, and only to a judged wrong answer.
- **At the end**, the summary is reduced to one record (score, Coryat, right/wrong/passed,
  per-category tallies) and posted to `/api/games`. This is best effort: a failure is silent,
  because losing a stats row should not spoil the end of a game.

State is client-side because there is one player and nobody to cheat but yourself. AI
opponents and multiplayer move it into server-side sessions (roadmap Phase 3).

## Judging answers

Judging happens only on the server (`jeopardy_api/matching.py`, with number handling in
`numbers.py`). The correct response never reaches the browser until a guess is in.

1. **Normalize** the guess and the answer: lowercase; strip accents and punctuation; drop
   "what is…" framing and leading articles; collapse spaces.
2. **Expand** the answer into acceptable variants, following the dataset's conventions.
   `(William) Shakespeare` gives both forms; `Holland (or the Netherlands)` and
   `car/automobile` give alternates. Numbers get a digit form, so "fourteen ninety-two" meets
   `1492` and "1st" meets "first".
3. **Compare** with several measures and keep the best score. 90 or more is correct.

| Measure            | Forgives                          | Stays strict because                                          |
| ------------------ | --------------------------------- | ------------------------------------------------------------- |
| `ratio`            | Typos ("Lincon")                  | "Austria" for "Australia" scores 87.5                         |
| `token_sort_ratio` | Word order ("Lincoln, Abraham")   | Same                                                          |
| Token subset       | Partial answers ("Lincoln")       | Needs the last word or half of them, so "of" ≠ "Wizard of Oz" |
| Initialism         | "FDR" for "Franklin D. Roosevelt" | Must match every initial exactly                              |

`tests/golden_judgments.py` is the judge's contract. Every surprising judgment becomes a row
there, and any change to the rules or the threshold has to keep them all green.

## Data

```mermaid
flowchart LR
    TSV["Public dataset<br/>TSV, about 100 MB"] -->|"ingest_data.py<br/>clean, rename, add seasons"| DB[("clues.db")]
    DB -->|"baked in at image build"| IMG["API image"]
    IMG -->|"db.py, read-only"| API["API"]
    MIG["Alembic migrations<br/>run by hand"] --> PG[("Postgres")]
    API <-->|"userdata.py"| PG
```

|                    | Clues                    | User data                                |
| ------------------ | ------------------------ | ---------------------------------------- |
| Store              | SQLite, inside the image | Managed Postgres, outside AWS            |
| All SQL lives in   | `db.py`                  | `userdata.py`                            |
| Changes when       | The image is rebuilt     | People play                              |
| Schema changes via | The ingest's `SCHEMA`    | Alembic migrations, applied deliberately |
| If lost            | Re-run the ingest        | Gone, so backups matter                  |

There is no ORM in either. Tests run the real SQL against real databases, because with no
model to compare against the schema, that is what catches drift.

**The ingest** downloads one TSV and loads it into SQLite, dropping clues marked as
depending on audio or video and stripping host asides. The dataset names its columns the way the show talks: its
`answer` is the clue on the board and its `question` is the correct response. They become
`clue_text` and `correct_response` on the way in, so the code stays unambiguous.

**Postgres connections go stale.** The managed database closes sessions that sit idle, which
for an app visited now and then is most of them. The pool (`userdata.pool`) tests each
connection before handing it out and replaces a dead one. If the database cannot be reached
at all, `main.py` turns the error into a 503, within 10 seconds so that CloudFront's own
30-second timeout never answers first.

**`DATABASE_URL` unset** (or not a Postgres URL) means no accounts, and since the whole app is
private, every route except the health check then answers 503.

Tables, constraints and the procedure for changing the schema are in
[DATA-MODEL.md](DATA-MODEL.md).

## API reference

Interactive docs are at `/docs` on a local API. Requests carry `Authorization: Bearer <ID
token>`, and every response is `Cache-Control: no-store`.

| Endpoint                 | Who may call     | What it does                                                                                                |
| ------------------------ | ---------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET /api/health`        | Anyone           | Liveness and clue count                                                                                     |
| `GET /api/board`         | Members          | One round's board. `round` (1 or 2), then either `date` for an aired episode or `era` and `seed` for random |
| `GET /api/final`         | Members          | A Final clue, by `date` or `seed`                                                                           |
| `GET /api/seasons`       | Members          | Seasons 1–42 with episode counts and date ranges                                                            |
| `GET /api/episodes`      | Members          | One `season`'s air dates, clue counts, and whether each game is complete (61 clues)                         |
| `POST /api/check-answer` | Members          | `{clue_id, guess}` → `{correct, score, correct_response}`                                                   |
| `GET /api/me`            | Members          | The account. Refreshes email and name from the token on each read                                           |
| `POST /api/account`      | Anyone signed in | Redeem an invite. **This is registration**                                                                  |
| `DELETE /api/account`    | Members          | Delete the account and its history                                                                          |
| `GET /api/games`         | Members          | Game history, newest first                                                                                  |
| `POST /api/games`        | Members          | Record a finished game                                                                                      |
| `DELETE /api/games`      | Members          | Reset history                                                                                               |
| `GET /api/stats`         | Members          | Per-category strength across every game. The web app computes its own from the history for now              |

- **`date` beats `era` and `seed`** on a board. `era` splits at 2001-11-26, when clue values
  doubled. The API defaults to every era; the web app asks for `modern`.
- **Redeeming is safe to repeat.** An existing member gets their account back without spending
  a second invite. A failed redemption deletes the user it had just created, so a bad code
  cannot leave an account that skipped the gate.
- **A spent invite stays spent.** Deleting an account leaves its invite redeemed with nobody
  attached, so it cannot be recycled by deleting and rejoining.
- **Request rules mirror the database's constraints** (an episode game needs an air date, a
  random one must not have one, `right <= total`), so a malformed body is a 422 and not a 500.
- **Boards never include `correct_response`.** They do include `daily_double`, so a curious
  player with dev tools can peek. That is accepted until sessions move server-side.

## Web app structure

Everything is under `apps/web/src`.

| Where                | What lives there                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `App.tsx`, `routes/` | Pages and the membership guard. React Router in declarative mode; only `/join`, `/auth/callback` and the 404 page are ungated |
| `game/`              | The reducer, stats and Coryat math, server-backed history, synthesized sounds. No React in the rules                          |
| `auth/`              | PKCE, token storage and refresh, `AuthProvider`                                                                               |
| `api.ts`             | The only place that calls the API. React-free: it gets its token through `setTokenProvider`                                   |
| `settings.tsx`       | Preferences in one versioned localStorage store, where corrupt values fall back to defaults                                   |
| `components/`        | Board, clue and wager dialogs, summary. `ui/` is vendored shadcn                                                              |
| `index.css`          | Tailwind v4 theme: the Jeopardy palette mapped onto shadcn's tokens, animations, reduced-motion handling                      |

- **Two board layouts.** A grid on desktop; on phones, categories run down the left with their
  clues beside them. Only one is rendered at a time, so assistive technology sees one board.
- **Sounds** are generated with Web Audio, so there are no files to load, and they do nothing
  where Web Audio is missing.
- **Games from before accounts existed** may still sit in a browser's localStorage. `/stats`
  offers to import them; it never does so unasked. The import uploads oldest first and clears
  the local copy only once every upload has succeeded, so a partial run loses nothing.

## Hosting and delivery

```mermaid
flowchart LR
    PR["Pull request"] -->|"CI green, squash-merge"| MAIN["main"]
    MAIN -->|"release-please"| REL["Release PR"]
    REL -->|"merge = release"| TAG["Tag vX.Y.Z"]
    TAG --> DEP["Deploy workflow<br/>OIDC, no stored keys"]
    DEP -->|"cdk deploy"| PROD["Production"]
    PROD --> SMOKE["Smoke test<br/>on the live site"]
```

One CDK stack (`infra/lib/jeopardy-stack.ts`) describes everything on AWS. There is no VPC,
deliberately: attaching App Runner to one would cut the API off from Cognito's signing keys,
and restoring that costs more than the whole budget
([ADR 0006](adr/0006-managed-postgres-off-aws.md)). That is why Postgres lives outside AWS.

What is in the stack, how to set it up from nothing, what it costs and what to do when it
breaks are in [DEPLOYMENT.md](DEPLOYMENT.md). How a change gets there is in
[WORKFLOW.md](WORKFLOW.md).

## Rules that hold everywhere

Several of these were learned from production incidents, and each is pinned by a test.

| Rule                                                      | Because                                                                                       | Held by                                   |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------- |
| New routes are private by default                         | A forgotten check is how a private app leaks                                                  | `tests/test_private_app.py`               |
| The correct response leaves the server only after a guess | Otherwise every answer is one dev-tools tab away                                              | `tests/test_api.py`                       |
| API responses are never cached, by anyone                 | The URL doesn't say who is asking, so a cache hands one person's answer to another            | `tests/test_api.py`, `account.test.tsx`   |
| CloudFront never rewrites an API response                 | Its error pages apply to every path. One once turned "not a member" into a cacheable web page | `infra/test/distribution.test.ts`         |
| Browsers always revalidate `index.html`                   | It names the current bundle; a stale copy keeps running the previous release                  | `infra/test/distribution.test.ts`         |
| An outage never looks like a lost account                 | People act on it, by burning invites or making second accounts                                | `account.test.tsx`, `test_account_api.py` |
| Randomness flows through the seeded generator             | Otherwise the same link stops dealing the same game                                           | `tests/test_api.py`                       |

The deploy workflow then asks the live site about the caching and error-page rules after every
release, because a green deploy is not the same as a working site.

## Known limits

- **No WebSockets on App Runner.** Live multiplayer will move the same image to Fargate.
- **Game state is client-side**, so scores are only as honest as the player. Server-side
  sessions arrive with AI opponents.
- **Membership is checked in the database on every request**, which costs a few round trips.
  Unnoticeable at this scale.
- **One environment.** There is no staging; the safety nets are CI and the live smoke test.

## Decision records

| ADR                                           | Decision                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| [0001](adr/0001-bootstrap-choices.md)         | The starting stack                                                        |
| [0002](adr/0002-deployment-architecture.md)   | CDK, App Runner, S3 + CloudFront, and the clue database inside the image  |
| [0003](adr/0003-oidc-trust-policy-lockout.md) | How the deploy role's trust policy can lock CD out of AWS, and how not to |
| [0004](adr/0004-user-data-storage.md)         | Clues stay in SQLite; user data goes to Postgres                          |
| [0005](adr/0005-authentication.md)            | Cognito federated to Google, ID tokens, and our own `users` table         |
| [0006](adr/0006-managed-postgres-off-aws.md)  | Postgres runs outside AWS                                                 |
| [0007](adr/0007-private-app.md)               | The whole app is private, not just registration                           |
