# Backlog

Ordered work queue. **P0** = blocks the current phase, **P1** = current phase, **P2** = next
phase up, **P3** = someday. Sizes: S (<half day), M (a day or two), L (several days).

**Done discipline:** when an item ships, move it into its epic's "✅ Shipped" note (with
enough detail that the epic reads as a record, not a mystery) and delete its row; update
[ROADMAP.md](ROADMAP.md) status in the same PR; record surprising decisions as ADRs in
`docs/adr/`. An epic completed in full gets "— ✅ complete" in its heading.

## Epic: Core gameplay (Phase 1) — ✅ complete

Shipped: board, fuzzy-judged clue/answer flow, scoring, Single → Double → Final round
progression, Daily Doubles with true-daily-double wagering, Final Jeopardy! with the
positive-score rule, end-of-game review, error states, and ingest cleanup (escape artifacts,
media clues dropped, host asides stripped). Known debt carried forward:

| Pri | Size | Item                       | Notes                                                                                                                      |
| --- | ---- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| P2  | S    | Hide the Daily Double flag | The board response includes `daily_double` (a devtools user can peek). Proper hiding needs server-side sessions (Phase 3). |

## Epic: App shell, navigation & settings (Phase 1.5) — ✅ shipped, follow-ups remain

Shipped: React Router (`/` landing, `/play`, `/settings`, `/stats`, themed 404, shared
layout), landing page, and the persisted settings store (`src/settings.tsx`, localStorage key
`jeopardy.settings`, schema v1: gameMode, answerInput, era, timerSeconds, sounds) with future
options visible but disabled. Remaining:

| Pri | Size | Item                             | Notes / acceptance criteria                                                                          |
| --- | ---- | -------------------------------- | ---------------------------------------------------------------------------------------------------- |
| P2  | S    | Leave-game guard                 | Navigating away from `/play` mid-game prompts before abandoning (router blocker API).                |
| P2  | S    | Enable the 'opponents' game mode | Flip the disabled option when Phase 3 ships; `/play` reads `gameMode` to decide what game to create. |
| P2  | S    | Enable the 'voice' answer input  | Flip the disabled option when Phase 4 ships; the clue modal reads `answerInput` for input capture.   |
| P3  | S    | Mode picker on landing (stretch) | Once opponents exist, the Play CTA splits (Play solo / Play vs. AI) prefilled from settings.         |

## Epic: Game feel (Phase 2) — ✅ complete

Shipped in full: era filter + seeded shareable boards, configurable answer timer, local stats
with Coryat score and category strengths (/stats), board reveal + wager flourish animations
with prefers-reduced-motion support, keyboard focus rings and post-dialog focus handling,
horizontally scrolling board on narrow screens, and synthesized sound effects
(correct/wrong/flourish/time-up) with a mute setting.

## Epic: Game modes & history (Phase 2.5) — 🔜 next

Play a specific historical episode, not just random boards — and keep a record of what
you've played. See the roadmap's Phase 2.5 for the narrative.

| Pri | Size | Item                        | Notes / acceptance criteria                                                                                                                                                                                                                         |
| --- | ---- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | M    | Season/episode metadata     | Ingest a `season` column (from the dataset's per-season files or air-date ranges) and an episode identity (air_date already serves as the natural key). Migration: bump the ingest and re-run.                                                      |
| P1  | M    | Episode endpoints           | `GET /api/seasons` (seasons + episode counts), `GET /api/episodes?season=N` (air dates + a teaser, e.g. category names), `GET /api/board?date=YYYY-MM-DD&round=N` returning that episode's actual board, and its real Final via `/api/final?date=`. |
| P1  | M    | Episode play flow           | `/play?date=...` plays that episode's rounds and Final; the summary notes which episode was played. Seeds stay for random mode; date takes precedence over seed.                                                                                    |
| P1  | M    | Episode picker UI           | New route (e.g. `/episodes`): season list → episode list by air date; landing gains the random-vs-episode choice. Played episodes are visibly marked (see history below).                                                                           |
| P1  | M    | Played-game history (local) | Extend the stats store: each game record carries its mode and episode identity (air date) when applicable. Episode picker and `/stats` list played episodes with score/Coryat/right-wrong per game. Server-side persistence arrives with Phase 6.   |
| P1  | S    | Reset stats & history       | Settings action wiping local stats/history behind an explicit confirm. (Server-side reset ships with accounts, Phase 6.)                                                                                                                            |
| P2  | S    | Replay an episode           | Playing an already-played episode is allowed but labeled (replays flagged in history so aggregate stats can exclude them).                                                                                                                          |

## Epic: Mobile web polish (prioritized)

The web app on phone-sized screens, ahead of (and independent from) the future React Native
app. Explicitly prioritized to follow the judging-quality items.

| Pri | Size | Item                        | Notes / acceptance criteria                                                                                                                                           |
| --- | ---- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | M    | Phone-first board           | Board legible and tappable at 375px without horizontal panning being the primary experience: larger touch targets, condensed category headers.                        |
| P1  | S    | Dialog ergonomics           | Clue/wager dialogs sized for small viewports; on-screen keyboard must not cover the answer input (visualViewport handling); autofocus behavior audited on iOS Safari. |
| P1  | S    | Layout & nav at small sizes | Header/nav collapse gracefully; summary/stats/settings pages single-column and thumb-friendly.                                                                        |
| P1  | S    | Real-device verification    | Test pass on actual iOS Safari + Android Chrome (or accurate emulation) — not just narrow desktop windows; fix what it surfaces.                                      |

## Epic: Judging quality (Phases 1–2)

Shipped: the golden judging test set (`apps/api/tests/golden_judgments.py` — the judge's
contract; grow it with every surprising judgment, and rule/threshold changes must keep it
green) and number-aware judging (`numbers.py`: spelled numbers ↔ digits incl. year styles
like "fourteen ninety-two", ordinals ↔ 1st/first, thousands separators) plus initialism
matching ("FDR" for "Franklin D. Roosevelt"). Remaining:

| Pri | Size | Item                                | Notes                                                                                                                                                                                                                                                                                                                |
| --- | ---- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | S    | Golden judging test set             | A pytest data file of (guess, answer, expected) triples grown every time a judgment surprises us; threshold changes must keep it green.                                                                                                                                                                              |
| P2  | S    | Require question phrasing (setting) | New settings toggle (default off, preserving today's lenient behavior): when on, a response must begin with interrogative framing ("what/who/where/when is/are/was/were…") or it is judged incorrect, like the show. Judge API gains a strictness flag; the clue modal surfaces why an unframed answer was rejected. |
| P1  | S    | Numeric & date answers              | "1492" vs "fourteen ninety-two", "FDR" vs "Franklin D. Roosevelt" (initialisms), ordinals. Extend `matching.py` normalization.                                                                                                                                                                                       |
| P2  | M    | "More specific" flow                | When guess matches a _part_ of a multi-part answer (surname of ambiguous family), re-prompt instead of judging wrong — the show does this.                                                                                                                                                                           |
| P2  | S    | Judgment telemetry                  | Log (locally) every judgment with score; review borderline band (80–92) to tune threshold.                                                                                                                                                                                                                           |
| P2  | M    | Semantic fallback (stretch)         | Embedding similarity for synonym cases token matching can't catch ("car" vs "automobile" when not annotated). Only if telemetry shows it matters.                                                                                                                                                                    |

## Epic: Developer experience & CI

Shipped: lefthook pre-commit hooks (prettier + ruff on staged files, auto-installed via
`pnpm setup`/`prepare`) and Dependabot (weekly grouped npm/uv/actions PRs with conventional
prefixes). Remaining:

| Pri | Size | Item                                | Notes                                                                                                 |
| --- | ---- | ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| P2  | S    | Coverage reporting                  | `vitest --coverage` + `pytest --cov` in CI with a visible summary; no hard gate yet.                  |
| P2  | M    | E2E smoke test                      | Playwright: ingest a tiny fixture DB, start both servers, play one clue end-to-end. Runs in CI.       |
| P2  | S    | Fixture dataset                     | A committed ~200-clue TSV so tests and e2e runs don't download 100 MB; ingest script accepts `--tsv`. |
| P3  | S    | Dev container / setup doc hardening | Codify Node/uv versions (mise or .tool-versions) for contributor machines.                            |
| P3  | S    | Bump GitHub Action versions         | checkout/setup-node/setup-uv emit Node 20 deprecation warnings; bump majors when convenient.          |

## Epic: AI opponents (Phase 3)

| Pri | Size | Item                            | Notes                                                                                                                                            |
| --- | ---- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| P2  | L    | Server-side game sessions       | `POST /api/games` etc.; state in SQLite; prerequisite for opponents, voice scoring integrity, and multiplayer; also hides the Daily Double flag. |
| P3  | L    | Opponent answer engine          | Claude API; per-category accuracy model so difficulty is believable; cache per board.                                                            |
| P3  | M    | Buzzer race simulation          | Reaction-time distributions per difficulty tier.                                                                                                 |
| P3  | M    | Personas + wagering strategies  |                                                                                                                                                  |
| P3  | S    | API cost budget + caching layer |                                                                                                                                                  |

## Epic: Voice & audio (Phase 4)

| Pri | Size | Item                         | Notes / acceptance criteria                                                                                                                                                                                                   |
| --- | ---- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2  | S    | AI clue read-aloud (v1)      | Clue text spoken on reveal via Web Speech synthesis (zero infra; ships whenever — doesn't wait for voice input). Own settings toggle (independent of sound effects); if the answer timer is on, it starts after reading ends. |
| P3  | M    | Read-aloud voice upgrade     | Cloud TTS (higher-quality host voice) behind the same toggle; cache generated audio per clue.                                                                                                                                 |
| P3  | M    | Voice answering input        | Push-to-talk via Web Speech API, feeding the existing normalize→judge pipeline; flips the settings 'voice' option on.                                                                                                         |
| P3  | M    | Server-side Whisper fallback | Quality/browser-coverage fallback for voice input.                                                                                                                                                                            |

## Epic: Mobile (Phase 5)

| Pri | Size | Item                                                |
| --- | ---- | --------------------------------------------------- |
| P3  | M    | Extract `packages/shared` (API client + game types) |
| P3  | L    | Expo app: board, clue, answer flow                  |
| P3  | S    | Mobile CI job                                       |

## Epic: Cloud & accounts (Phase 6)

Four tracks; sequencing within the epic is roughly top to bottom.

### Infrastructure & deploy

| Pri | Size | Item                       | Notes / acceptance criteria                                                                                                                 |
| --- | ---- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| P3  | S    | IaC tooling decision (ADR) | CDK vs. Terraform; whichever is chosen, all infra lives in-repo from the first resource.                                                    |
| P3  | L    | Core deploy                | Web build → S3 + CloudFront; API containerized (Dockerfile) → App Runner or ECS Fargate; staging + production environments; secrets in SSM. |
| P3  | M    | Postgres migration         | SQLite → RDS Postgres. All SQL is already routed through `db.py`; add a migration tool (alembic) and portability tests before the switch.   |
| P3  | M    | CD workflow                | Deploy triggered by release tags — extends the existing release-please flow (merge release PR → tag → deploy staging → manual gate → prod). |

### Accounts

| Pri | Size | Item                     | Notes / acceptance criteria                                                                                   |
| --- | ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| P3  | M    | Auth (ADR + impl)        | Cognito hosted UI is the default candidate; decide via ADR. Web + (later) mobile sign-in; API validates JWTs. |
| P3  | M    | Profiles & settings sync | Server-side user record; the versioned local settings store gains a server backend and syncs on sign-in.      |

### Durable stats & history

| Pri | Size | Item                     | Notes / acceptance criteria                                                                                                                                      |
| --- | ---- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3  | M    | Server-side game history | Game records (mode, episode identity, score, Coryat, per-category tallies) persisted per user; `/stats` and the episode picker read from the API when signed in. |
| P3  | S    | Local → account merge    | On first sign-in, offer to import localStorage history; idempotent, no duplicates on repeat sign-ins.                                                            |
| P3  | S    | Stats reset (server)     | Account-level reset behind an explicit confirm; irreversible; audit-logged.                                                                                      |
| P3  | S    | Data export              | Download your history as JSON/CSV.                                                                                                                               |

### Product on top

| Pri | Size | Item            | Notes                                                                                                                |
| --- | ---- | --------------- | -------------------------------------------------------------------------------------------------------------------- |
| P3  | M    | Daily challenge | Same seeded board for everyone each day (the Phase 2 seed infrastructure makes this nearly free); daily leaderboard. |
| P3  | M    | Leaderboards    | Global/friends; requires accounts + server history.                                                                  |
| P3  | M    | Observability   | Sentry, structured logs, health alarms, uptime checks.                                                               |
| P3  | S    | Cost guardrails | Budget alerts; per-service cost review before each new dependency.                                                   |
| P3  | S    | Backups         | Automated RDS snapshots + restore runbook.                                                                           |

## Known risks / open questions

- **Trademark:** stays personal/non-commercial; no Jeopardy! branding assets, no monetization.
- **Threshold tuning:** 90 is a starting point, not a law; the golden test set is the contract.
- **SQLite → Postgres migration:** keep SQL portable-ish (no SQLite-only features beyond
  `RANDOM()`), and route all queries through `db.py` so the swap stays contained.
- **Season metadata:** the combined TSV lacks a season column; deriving it (per-season files
  vs. air-date ranges) needs a data-quality check before the episode picker ships.
- **Read-aloud + timer interplay:** starting the timer after TTS finishes needs a reliable
  "speech ended" signal; Web Speech's events are flaky in some browsers — verify early.
