# Backlog

Ordered work queue. **P0** = blocks the current phase, **P1** = current phase, **P2** = next
phase up, **P3** = someday. Sizes: S (<half day), M (a day or two), L (several days).

## Release milestones

Each milestone maps epics to the release that ships them (release-please cuts the version
when its release PR is merged). Mark a milestone released with its date and tag.

| Milestone  | Contents                                                                                                  | Status                 |
| ---------- | --------------------------------------------------------------------------------------------------------- | ---------------------- |
| **v0.1.0** | Foundation + single-player MVP core loop                                                                  | ✅ released 2026-08-29 |
| **v0.2.0** | Full game flow (rounds, DDs, Final), app shell, ingest cleanup                                            | ✅ released 2026-08-29 |
| **v0.3.0** | Game feel (era/seeds/timer/stats/sounds), judging quality, mobile web polish, episode play                | ✅ released 2026-08-29 |
| **v0.4.0** | Deployment: hosted web + API (Phase 6 infra track) — live on CloudFront                                   | ✅ released 2026-08-30 |
| **v0.5.0** | Deployment hardening: cost caps, origin guard, working release→deploy CD chain                            | ✅ released 2026-08-30 |
| **v0.6.0** | Accounts (invite-only), the private-app gate, durable server-side stats/history                           | ✅ released 2026-08-31 |
| **v0.7.0** | "Close enough" overrides; routes gated on membership rather than sign-in                                  | ✅ released 2026-09-17 |
| **v0.7.1** | Two sign-in incidents: rewritten and cached 403s, and stale database connections                          | ✅ released 2026-12-30 |
| **v0.8.0** | Polish & insight: UI polish, richer stats, per-game score timeline, episode picker, operational hardening | 📋 next up             |
| **v0.9.0** | AI: clue read-aloud, then server sessions + opponents (order may split into two releases)                 | 📋 planned             |
| **v1.0.0** | The full solo product, hosted, with accounts — cut when the above feel stable                             | 📋 planned             |

**Done discipline:** when an item ships, move it into its epic's "✅ Shipped" note (with
enough detail that the epic reads as a record, not a mystery) and delete its row; update
[ROADMAP.md](ROADMAP.md) status in the same PR; record surprising decisions as ADRs in
`docs/adr/`. An epic completed in full gets "— ✅ complete" in its heading. When a release
is cut, update its milestone row above with the date.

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

## Epic: Game modes & history (Phase 2.5) — ✅ shipped, follow-up remains

Shipped: season metadata at ingest (Sept–Jul seasons, exactly 1–42), episode endpoints
(`/api/seasons`, `/api/episodes?season=`, `date` param on board/final returning an aired
episode's real boards with the dataset's actual Daily Double placements), episode play via
`/play?date=`, the `/episodes` season → air-date picker with played/partial badges and
per-episode scores, played-game history in the stats store (mode + episode identity;
episode games labeled in /stats), and a confirm-guarded local stats reset in Settings.
Remaining:

| Pri | Size | Item                     | Notes                                                                                 |
| --- | ---- | ------------------------ | ------------------------------------------------------------------------------------- |
| P2  | S    | Exclude replays in stats | Aggregate stats currently count replays; flag and exclude repeat plays of an episode. |
| P2  | S    | Episode search/jump      | Superseded by the episode-picker rework in the Polish & insight epic (v0.8.0).        |

## Epic: Mobile web polish (prioritized)

Shipped: transposed phone board (categories run down the left column, each category's
clues extend rightward as a row — the whole board fits a 390px screen with no scrolling;
layout switches via matchMedia at the sm breakpoint), top-anchored clue/wager dialogs so
the on-screen keyboard doesn't cover the answer input (max-height + internal scroll), and
compact header/nav/score at small widths. Verified at 390px via in-browser emulation.
Remaining:

| Pri | Size | Item                     | Notes / acceptance criteria                                                                                                       |
| --- | ---- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| P1  | S    | Real-device verification | Test pass on actual iOS Safari + Android Chrome (needs the user's devices or hosted preview) — audit autofocus/keyboard behavior. |

## Epic: Judging quality (Phases 1–2)

Shipped: the golden judging test set (`apps/api/tests/golden_judgments.py` — the judge's
contract; grow it with every surprising judgment, and rule/threshold changes must keep it
green) and number-aware judging (`numbers.py`: spelled numbers ↔ digits incl. year styles
like "fourteen ninety-two", ordinals ↔ 1st/first, thousands separators) plus initialism
matching ("FDR" for "Franklin D. Roosevelt"). Also **"Close enough"**: the player can
overrule a wrong judgment from the clue modal, which reverses the loss and awards the stake
(a swing of twice the stake) through the `answerOverridden` reducer action. It is offered
only on a judged wrong answer — a pass has nothing to overrule — and the result is marked
`overridden` so the modal says "Counted as correct" and the summary says "close enough"
rather than pretending the matcher agreed. An overruled answer counts as right in the Coryat
and the category tallies, which is the point. Remaining:

| Pri | Size | Item                                | Notes                                                                                                                                                                                                                                                                                                                |
| --- | ---- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2  | S    | Require question phrasing (setting) | New settings toggle (default off, preserving today's lenient behavior): when on, a response must begin with interrogative framing ("what/who/where/when is/are/was/were…") or it is judged incorrect, like the show. Judge API gains a strictness flag; the clue modal surfaces why an unframed answer was rejected. |
| P2  | M    | "More specific" flow                | When guess matches a _part_ of a multi-part answer (surname of ambiguous family), re-prompt instead of judging wrong — the show does this.                                                                                                                                                                           |
| P2  | S    | Judgment telemetry                  | Log (locally) every judgment with score; review borderline band (80–92) to tune threshold. "Close enough" overrides are the highest-signal rows here — each one is a judgment the matcher got wrong, already labelled by the player.                                                                                 |
| P2  | M    | Semantic fallback (stretch)         | Embedding similarity for synonym cases token matching can't catch ("car" vs "automobile" when not annotated). Only if telemetry shows it matters.                                                                                                                                                                    |

## Epic: Developer experience & CI

Shipped: lefthook pre-commit hooks (prettier + ruff on staged files, auto-installed via
`pnpm setup`/`prepare`); Dependabot (weekly grouped npm/uv/actions PRs with conventional
prefixes); tests over the synthesized CDK template; a smoke test of the live site after every
deploy (API status codes and cache policies arrive as sent, client routes load); and a README
and architecture guide that each cover their topic once, with diagrams. Remaining:

| Pri | Size | Item                                | Notes                                                                                                 |
| --- | ---- | ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| P2  | S    | Coverage reporting                  | `vitest --coverage` + `pytest --cov` in CI with a visible summary; no hard gate yet.                  |
| P2  | M    | E2E smoke test                      | Playwright: ingest a tiny fixture DB, start both servers, play one clue end-to-end. Runs in CI.       |
| P2  | S    | Fixture dataset                     | A committed ~200-clue TSV so tests and e2e runs don't download 100 MB; ingest script accepts `--tsv`. |
| P3  | S    | Dev container / setup doc hardening | Codify Node/uv versions (mise or .tool-versions) for contributor machines.                            |

## Epic: Polish & insight (v0.8.0)

Planned as v0.7.0; that number went to a smaller release (see the milestone table).

The game works and is private; this is the pass that makes it feel finished and makes your
history worth looking at. Sequenced ahead of the AI phases deliberately — a polished small
product beats a rough ambitious one, and two of the rows below protect data that cannot be
recreated.

### Operational (do first)

| Pri | Size | Item                     | Notes / acceptance criteria                                                                                                                                                                                          |
| --- | ---- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | S    | Database backups         | Confirm the managed provider's backup/retention settings ([ADR 0006](adr/0006-managed-postgres-off-aws.md)) and **test a restore**, then document both. The only item here whose downside is irreversible data loss. |
| P1  | S    | Real-device verification | The oldest open row, now finally possible against the live URL: iOS Safari + Android Chrome, auditing autofocus and keyboard behaviour. Closes the mobile-web-polish epic.                                           |
| P2  | S    | End-to-end smoke pass    | Sign in → play a clue → see it in stats, run against production after each release. Manual for now; the Playwright row in the quality epic is the automated version.                                                 |

### Per-game history & the score timeline

| Pri | Size | Item                     | Notes / acceptance criteria                                                                                                                                                                                                                                                                                             |
| --- | ---- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | M    | Persist per-clue results | **Prerequisite for the timeline** — `games` stores aggregates only, so there is currently nothing to plot. New `game_clues` table (ordinal, clue id, round, value, correct/wrong/passed, delta, running total) written when a game is recorded, plus the Alembic migration and a `GET /api/games/{id}` detail endpoint. |
| P1  | M    | Score timeline chart     | Line graph of balance through a game — every clue as a step, Daily Doubles and Final marked, wagers visible as the big swings. The single most interesting view of a game and the reason the row above exists.                                                                                                          |
| P2  | S    | Game detail page         | A game in history opens to its timeline, per-category breakdown, and the clues you missed.                                                                                                                                                                                                                              |

### Stats & the episode picker

| Pri | Size | Item                     | Notes / acceptance criteria                                                                                                                                                                                          |
| --- | ---- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2  | M    | Enhanced stats views     | Beyond four tiles: Coryat trend over time, accuracy by clue value (do you fall apart on the bottom row?), performance by round, and category strength with enough games to be meaningful.                            |
| P2  | M    | Episode picker rework    | The current picker lists whole seasons (150–230 rows). A calendar view — month grid per season, played episodes marked, jump to a date — plus search. Replaces the "episode search/jump" row in the game-modes epic. |
| P2  | S    | Exclude replays in stats | Aggregate stats still count replays of the same episode; flag and exclude repeat plays. Carried from the local-stats era.                                                                                            |

### Feel & polish

| Pri | Size | Item                   | Notes / acceptance criteria                                                                                                                                                                                            |
| --- | ---- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2  | S    | Loading & empty states | Spinners and skeletons instead of "Loading…" text; consistent empty and error states across stats, episodes, and play. Respect `prefers-reduced-motion`.                                                               |
| P2  | S    | 5-second timer preset  | Add 5s to the answer-timer options — the show's actual buzzer window, and a genuinely different game. Settings store already carries `timerSeconds`, so this is a preset plus a check that the UI reads at that speed. |
| P2  | S    | General visual polish  | Owner-driven pass on spacing, type, and motion. Deliberately not specified here — taste, not acceptance criteria.                                                                                                      |

### Ideas worth considering (unscheduled)

Proposed while planning this epic; none committed. Each is small enough to slot in if it earns
its place.

| Pri | Size | Item                | Why it might be worth it                                                                                                                                                                                                                      |
| --- | ---- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3  | M    | Practice mode       | Re-drill the clues you got wrong, drawn from your own history. The app already stores every miss once per-clue results land, so this is mostly a new board source — and it is the feature that would actually make someone better.            |
| P3  | S    | Streaks             | Days played in a row, and longest correct-answer run within a game. Cheap to compute from data already stored; the kind of thing that makes you play tomorrow.                                                                                |
| P3  | M    | Daily challenge     | Already in the Phase 6 epic as a P3, but it changes character now that the app is private: the same seeded board for everyone each day, with a leaderboard among the handful of people you invited, is a much better shape than a public one. |
| P3  | S    | Clue search         | Search the 544k-clue corpus by text or category. Trivial server-side (one indexed query), useful for building practice sets, and a nice way to explore the dataset.                                                                           |
| P3  | S    | Keyboard-first play | Pick clues and submit answers without the mouse. Small, and it makes the game feel considerably faster to a regular player.                                                                                                                   |
| P3  | S    | Accessibility audit | Screen-reader pass over the board and dialogs, focus order, and colour contrast against the Jeopardy palette. Partly handled (reduced motion, focus rings) but never audited end to end.                                                      |

## Epic: AI opponents (Phase 3)

| Pri | Size | Item                            | Notes                                                                                                                                            |
| --- | ---- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| P2  | L    | Server-side game sessions       | `POST /api/games` etc.; state in SQLite; prerequisite for opponents, voice scoring integrity, and multiplayer; also hides the Daily Double flag. |
| P3  | L    | Opponent answer engine          | Claude API; per-category accuracy model so difficulty is believable; cache per board.                                                            |
| P3  | M    | Buzzer race simulation          | Reaction-time distributions per difficulty tier.                                                                                                 |
| P3  | M    | Personas + wagering strategies  |                                                                                                                                                  |
| P3  | S    | API cost budget + caching layer |                                                                                                                                                  |

## Epic: Voice, audio & the AI host (Phase 4)

The "AI host" arc: a voice that reads clues (v1), sounds good (v2), then hosts with
personality — Trebek/Jennings-style banter. Banter deliberately lives here, not in its own
epic: it reuses this epic's TTS pipeline plus the LLM plumbing Phase 3 introduces.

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

## Epic: Social play (Phase 7)

Groups and multiplayer. Blocked on accounts (Phase 6) and server-side game sessions
(Phase 3) — both are prerequisites, not optional.

| Pri | Size | Item                         | Notes / acceptance criteria                                                                                                                                                     |
| --- | ---- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3  | M    | Groups                       | Create/join a group by invite; membership management; a group page. Reuses the invite plumbing from invite-only registration.                                                   |
| P3  | M    | Group leaderboards           | Rank members over a shared board (the daily challenge or a group-chosen seed/episode). Scoped to group membership; needs server-side stats (Phase 6) as the source of truth.    |
| P3  | L    | Async multiplayer            | "Same board, everyone plays by tonight" — the cheap first cut of head-to-head: shared seed/episode, per-player results compared when all have played or the window closes.      |
| P3  | L    | Live multiplayer             | Shared realtime game session: synchronized clue reveal, buzzer race between humans (reuses the AI buzz-timing model), per-player scores and wagers, disconnect/rejoin handling. |
| P3  | M    | Multiplayer judging fairness | Judging must be server-side and simultaneous-safe (no peeking at another player's result); wagers hidden until reveal.                                                          |

## Epic: Buzzer remote — Kahoot-style (Phase 8, exploratory)

One shared screen hosts the game; each player's phone is their buzzer. A different product
shape from both the current web app and the Phase 5 RN port — same backend, new clients.
**Everything here is exploratory**: settle the open questions before committing to build.

| Pri | Size | Item                        | Notes / acceptance criteria                                                                                                                                                                                                                                   |
| --- | ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3  | S    | Concept spike + ADR         | Decide: host-screen as a `/host` route in the existing web app vs. separate client; phone client as mobile web (zero install — likely right for a party game) vs. React Native; guest nicknames vs. required accounts. Write it up as an ADR before any code. |
| P3  | M    | Realtime transport decision | WebSocket on the API vs. a hosted realtime service; must survive phone sleep/reconnect. Prototype buzz round-trip latency on real phones before choosing.                                                                                                     |
| P3  | M    | Room lifecycle              | Create room → room code → players join → lobby → play → results; host controls (start, skip, end); rejoin after disconnect.                                                                                                                                   |
| P3  | L    | Buzz ordering & fairness    | Server-authoritative buzz ordering with client-timestamp compensation; a fairness model documented and tested (variable phone latency must not decide winners).                                                                                               |
| P3  | M    | Host screen UI              | Big-screen layout: board, clue, player scores, buzz indicator, answer reveal — legible across a room, no interaction required on the host device beyond the host's own controls.                                                                              |
| P3  | M    | Phone buzzer UI             | Join by code, buzzer button, answer entry, your score; deliberately never shows the clue text (the room screen is the shared source of truth).                                                                                                                |
| P3  | S    | Judging in room mode        | Typed answers judged by the existing engine vs. spoken answers with host adjudication (a "correct/incorrect" host control). Decide in the spike; likely support both.                                                                                         |

## Epic: Cloud & accounts (Phase 6)

Four tracks; sequencing within the epic is roughly top to bottom.

### Infrastructure & deploy (v0.4.0–v0.5.0)

Shipped in **v0.4.0** per [ADR 0002](adr/0002-deployment-architecture.md): the API
Dockerfile (DB baked in), the CDK stack (S3+CloudFront with /api/\* proxy, App Runner,
GitHub OIDC deploy role, budget alert, uptime alarm), the deploy workflow (dispatched by
release-please on each release, since GITHUB_TOKEN tags can't trigger workflows), and the
first production deploy (live URL in [DEPLOYMENT.md](DEPLOYMENT.md)).

Shipped in **v0.5.0**: cost hardening (App Runner capped at min 1 / max 2 instances — the
construct requires max > min, so ~$30/mo is the ceiling; CloudFront origin-secret guard)
and a genuinely working release→deploy CD chain. The last part took three attempts: the
OIDC trust policy had to match the immutable-id `sub` GitHub actually sends
(`repo:owner@id/repo@id:...`), and an intermediate deploy applied a policy that didn't,
locking CD out of AWS for ~17h — recoverable only by a local `cdk deploy`. That hazard is
now [ADR 0003](adr/0003-oidc-trust-policy-lockout.md) with a runbook in
[DEPLOYMENT.md](DEPLOYMENT.md); v0.5.0 is deployed and verified green from the tag.
Also fixed en route: `apps/api/.dockerignore` missed nested `__pycache__`, so local and CI
computed different CDK asset hashes and every deploy churned the API image.

Remaining:

| Pri | Size | Item              | Notes / acceptance criteria                                                                                                                                                                                                                             |
| --- | ---- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | S    | Real-device pass  | Run the mobile real-device verification against the live URL (closes that row).                                                                                                                                                                         |
| P3  | S    | Custom domain     | Route53 + ACM + domainNames on the distribution, when a domain is chosen.                                                                                                                                                                               |
| P3  | S    | WAF rate limiting | ~$6+/mo; add only if logs/bills show abuse (see DEPLOYMENT.md cost posture).                                                                                                                                                                            |
| P2  | S    | Database backups  | [ADR 0006](adr/0006-managed-postgres-off-aws.md) moved user data to managed Postgres off-AWS; confirm the provider's backup/retention settings and document a tested restore. "Rebuild from the dataset" stopped being an answer once accounts existed. |

### Accounts — ✅ shipped (v0.6.0), follow-ups remain

Shipped: Cognito with Google federated in, hosted UI, authorization code + PKCE; the API
verifies ID tokens against the pool's keys and keeps its own `users` table keyed by `sub`
([ADR 0005](adr/0005-authentication.md)). Registration is redeeming a single-use, optionally
expiring invite, issued, listed and revoked with `scripts/manage_invites.py` rather than an
admin page. The whole app sits behind membership ([ADR 0007](adr/0007-private-app.md)).

Hardened in **v0.7.0–v0.7.1**, each after something real: the route guard checks membership
rather than sign-in; `/join` names the Google account in use and offers to switch; API answers
are never cached or rewritten on the way to the browser; the database pool replaces connections
the provider closed while idle, which had been failing the first request of nearly every visit;
a token the API rejects signs you out; and browsers revalidate `index.html`, so a deploy
reaches people who have been here before. Both incidents are written up in
[DEPLOYMENT.md](DEPLOYMENT.md#operations). Remaining:

| Pri | Size | Item                          | Notes / acceptance criteria                                                                                                                                                                                                |
| --- | ---- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3  | S    | Return to the page you wanted | A signed-out member who opens `/episodes` is sent to `/join` and lands on `/stats` after signing in. The guard passes the original path along in route state; nothing reads it yet. Invite links already survive the trip. |
| P3  | M    | Profiles & settings sync      | Server-side user record; the versioned local settings store gains a server backend and syncs on sign-in.                                                                                                                   |

### Durable stats & history — ✅ shipped (v0.6.0)

Shipped: game records (mode, episode identity, score, Coryat, per-category tallies)
persisted per user in Postgres, with `/stats` and the episode picker reading from the API;
category strength aggregated in one `GROUP BY` over a child table rather than JSON, which is
much of why [ADR 0004](adr/0004-user-data-storage.md) chose relational. Local→account import
is offered rather than automatic (it's someone's data), uploads oldest-first so server
ordering matches play order, preserves original timestamps so a year of history doesn't land
as "today", and clears local storage only after every upload succeeds — that last part is
what makes it idempotent without risking loss on a partial run. Server-side reset ships with
the existing confirm. Remaining:

| Pri | Size | Item              | Notes / acceptance criteria                                                                  |
| --- | ---- | ----------------- | -------------------------------------------------------------------------------------------- |
| P3  | S    | Data export       | Download your history as JSON/CSV.                                                           |
| P3  | S    | Reset audit trail | Account-level reset is irreversible but not audit-logged; log it if it ever matters.         |
| P2  | S    | Exclude replays   | Aggregate stats still count replays of the same episode (carried over from the local store). |

### Product on top

| Pri | Size | Item            | Notes                                                                                                                                                                                                     |
| --- | ---- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3  | M    | Daily challenge | Same seeded board for everyone each day (the Phase 2 seed infrastructure makes this nearly free); daily leaderboard.                                                                                      |
| P3  | M    | Leaderboards    | Global/friends; requires accounts + server history.                                                                                                                                                       |
| P3  | M    | Observability   | Sentry, structured logs, and an alarm on API 5xx responses. An uptime check exists, but it only probes `/api/health`, so it stayed green through a week of failing `/api/me` calls (2026-12-23 to 12-30). |
| P3  | S    | Cost guardrails | Per-service cost review before each new dependency. (Budget alerts and the instance cap shipped in v0.4.0–v0.5.0.)                                                                                        |

## Known risks / open questions

- **Trademark:** stays personal/non-commercial; no Jeopardy! branding assets, no monetization.
- **Threshold tuning:** 90 is a starting point, not a law; the golden test set is the contract.
- **Storage split ([ADR 0004](adr/0004-user-data-storage.md)):** the clue DB is _not_
  migrating — it stays read-only SQLite baked into the image. Only user data goes to
  Postgres, so the risk isn't portability of clue SQL; it's that the API becomes stateful
  and rollback stops being "redeploy the previous tag".
- **Read-aloud + timer interplay:** starting the timer after TTS finishes needs a reliable
  "speech ended" signal; Web Speech's events are flaky in some browsers — verify early.
