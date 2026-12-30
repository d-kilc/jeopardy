# Product Roadmap

The destination: a polished Jeopardy! experience you can play solo or against AI opponents, by
typing or by voice, on web and mobile, hosted on AWS. We get there in phases — each phase ends
with something genuinely playable, and nothing in a later phase blocks shipping an earlier one.

**Status legend:** ✅ shipped · 🔜 next up · 📋 planned

## ✅ Phase 0 — Foundation _(shipped 2026-08-29)_

Monorepo, tooling (ESLint/Prettier/tsc/Vitest, ruff/mypy/pytest), VS Code integration, GitHub
Actions CI, release automation (release-please + conventional commits), data ingestion from
the clue dataset (~544k clues, cleaned), and the fuzzy answer-judging engine with tests.

## ✅ Phase 1 — Single-player MVP _(shipped 2026-08-29, v0.1.0+)_

A complete, honest game of Jeopardy! against the board: 6×5 board from real categories,
fuzzy-judged text answers, real scoring, Single → Double → Final round flow, Daily Doubles
with true-daily-double wagering, Final Jeopardy! with the positive-score rule, end-of-game
review, and clue-text cleanup at ingest.

## ✅ Phase 1.5 — App shell _(shipped 2026-08-29)_

React Router navigation (`/` landing, `/play`, `/settings`, `/stats`, themed 404), landing
page, and a versioned persisted settings store (game mode and answer input selectors ready
for Phases 3–4, era, timer, sounds).

## ✅ Phase 2 — Game feel _(shipped 2026-08-29)_

Era filter (modern/classic/all; modern default so value scales match), seeded shareable
boards (same link = same board, Daily Doubles, and Final), configurable answer timer, local
stats with Coryat score and category strengths, board/wager animations with
`prefers-reduced-motion` support, keyboard focus handling, mobile-width board, and
synthesized sound effects with a mute setting.

## ✅ Phase 2.5 — Game modes & history _(shipped 2026-08-29)_

Shipped: episode play by season + air date (real boards, real Daily Double placements,
the episode's actual Final), the `/episodes` picker with played/partial marking and
per-episode scores, local played-game history, and a confirm-guarded stats reset.
Original goal statement follows.

- **Episode play**: choose a specific historical game by season + episode or by air date, and
  play its actual boards (both rounds + that episode's Final) rather than a random mix.
  Requires season/episode metadata at ingest (the combined dataset carries air dates; season
  numbers derive from the per-season source files or air-date ranges).
- **Random play** (today's mode) remains the default; the landing page grows a mode choice.
- **Played-game history**: a browsable list of episodes you've played, with your score,
  Coryat, and right/wrong breakdown for each — so the episode picker can show what's done.
  History starts in local storage (extending the Phase 2 stats store) and moves server-side
  with accounts (Phase 6).
- **Stats reset**: a settings action to wipe local stats/history (confirm-before-delete).
- **Question-phrasing strictness**: a setting to require responses phrased as questions
  ("What is…", "Who are…"), like the show. Today's lenient behavior — framing accepted but
  optional — remains the default.

## 🔜 Mobile web polish _(prioritized alongside Phase 2.5)_

**Goal: the web app is genuinely pleasant on a phone** — ahead of, and independent from, the
Phase 5 React Native app. Phone-first board layout, dialog/keyboard ergonomics, collapsed
navigation, and a real-device verification pass. (Epic details in the backlog.)

> **Sequencing note (updated 2026-12-30):** v0.7.0 went out as a smaller release than planned
> ("Close enough" and a stricter membership check), and v0.7.1 fixed two sign-in incidents. The
> plan itself has not changed, only its numbers: **Polish & insight is now v0.8.0** and the AI
> phases follow as **v0.9.0**.
>
> **Earlier note (2026-08-31):** accounts shipped in **v0.6.0**, and with them
> the app became private and invite-only — there is no anonymous play and no public demo.
> Polish & insight moved ahead of the AI phases:
> a polished small product beats a rough ambitious one, and the operational rows in that
> milestone protect data that cannot be recreated. Phase numbers below keep their names for
> continuity; the milestone table in [BACKLOG.md](BACKLOG.md) is the order of execution.
>
> **Earlier note (2026-08-30):** deployment moved ahead of the AI phases — real
> users first, expensive architecture after. Phase 6's infrastructure track shipped as
> **v0.4.0** (hosted web + API, no accounts yet) and was hardened in **v0.5.0** (cost caps,
> origin guard, a working release→deploy CD chain). Accounts + durable stats are next as
> **v0.6.0**, and only then the AI phases. Phase numbers below keep their names for
> continuity; the milestone table in [BACKLOG.md](BACKLOG.md) is the order of execution.

## 🔜 Polish & insight _(v0.8.0 — next)_

**Goal: the game feels finished, and your history is worth looking at.** Deliberately ahead
of the AI phases: the product is complete enough to enjoy, and what it lacks is refinement
and reflection rather than more capability.

- **Operational first.** Confirm and _test_ database backups now that user data is
  irreplaceable ([ADR 0006](adr/0006-managed-postgres-off-aws.md)), and finally run the
  real-device pass against the live URL.
- **The score timeline.** A line graph of your balance through a game — every clue a step,
  Daily Doubles and Final visible as the big swings. This needs per-clue results persisted
  first; today only aggregates are stored, so there is nothing to plot. That prerequisite is
  the real work, and it also unlocks a game detail view and a practice mode later.
- **Richer stats.** Coryat trend over time, accuracy by clue value, performance by round —
  the questions "am I improving?" and "where do I fall apart?" that four tiles can't answer.
- **A better episode picker.** 9,354 episodes behind a list of 150–230 rows per season is a
  filing cabinet, not an interface. A calendar view with played episodes marked.
- **Feel.** Spinners and skeletons over "Loading…" text, consistent empty and error states,
  a 5-second timer preset (the show's real buzzer window — a genuinely different game), and
  an owner-driven visual pass.

Ideas parked but not committed, in the backlog: practice mode drawn from your own misses,
streaks, a daily challenge with a leaderboard among invited friends, clue search across the
full corpus, keyboard-first play, and an accessibility audit.

## 📋 Phase 3 — AI opponents _(v0.9.0)_

**Goal: the trivia-night feeling — you can lose.**

- Server-side game sessions (state moves out of the client; also hides the Daily Double flag
  and lays groundwork for multiplayer).
- Opponent engine: LLM-answered clues (Claude API) with a tunable knowledge model — accuracy
  by category/difficulty so opponents feel human, not omniscient.
- Buzzer simulation with reaction-time distributions; personas and difficulty tiers;
  opponent wagering strategy; cost control via per-board caching.
- The settings "Versus AI opponents" option flips on here.

## 📋 Phase 4 — Voice, audio & the AI host

**Goal: play it like the show — hear it, speak to it, and be hosted by it.**

- **AI clue read-aloud** _(independently shippable, can land before voice input)_: clues read
  aloud on reveal — Web Speech synthesis first (zero infra), upgradeable to a cloud TTS voice
  later. Own mute toggle alongside sound effects; timer (if enabled) starts after the reading
  finishes, like the show.
- **Voice answering**: push-to-talk via Web Speech API, server-side Whisper fallback; feeds
  the same normalize→judge pipeline as typing. The settings "Voice" option flips on here.
- **AI host banter** _(the read-aloud voice grows a personality)_: the host reacts and
  banters the way Alex Trebek or Ken Jennings would — acknowledging streaks and comebacks
  ("you're on a roll"), reacting to bold Daily Double wagers, adding a dry aside on a
  near-miss, opening categories with a quip, closing the game with a sign-off. LLM-generated
  (Claude API) with a host persona, spoken through the same TTS pipeline and muted by the
  same toggle. Deliberately part of this epic rather than its own: banter is the same voice
  pipeline plus the LLM infrastructure Phase 3's opponents already introduce — but it's
  scoped as its own backlog rows so it ships incrementally (canned lines first, generative
  later).

## 📋 Phase 5 — Mobile (React Native)

**Goal: same game in your pocket.**

- Expo app in `apps/mobile`, joining the pnpm workspace.
- Extract shared TypeScript API client + game types into `packages/shared`.
- Reuse the server-session model from Phase 3 so web and mobile are thin clients.

## 🚧 Phase 6 — Cloud & accounts (AWS) _(infrastructure v0.4.0–v0.5.0, accounts v0.6.0)_

**Goal: a real deployed product with durable identity and data.**

Fleshed out into four tracks (detailed rows in the backlog):

- **Infrastructure & deploy** — ✅ shipped: CDK in TypeScript ([ADR 0002](adr/0002-deployment-architecture.md)),
  web build to S3 + CloudFront, API containerized to App Runner, and a release-tag CD
  workflow on GitHub OIDC ([ADR 0003](adr/0003-oidc-trust-policy-lockout.md) covers the
  trust-policy lockout hazard). User data went to managed Postgres outside AWS
  ([ADR 0006](adr/0006-managed-postgres-off-aws.md)) with its credentials in Secrets Manager;
  the clue database stays SQLite in the image ([ADR 0004](adr/0004-user-data-storage.md)).
  Still open: verified database backups, a custom domain, and a staging environment if schema
  changes become frequent enough to want one.
- **Accounts** — ✅ shipped: Cognito with Google federated in
  ([ADR 0005](adr/0005-authentication.md)), invite-only registration, and — corrected during
  implementation — **the whole app behind the gate**
  ([ADR 0007](adr/0007-private-app.md)). Invite-gated signup while the game stayed publicly
  playable would have gated nothing that mattered. Settings sync is the one piece still
  local-only.
- **Durable stats & history** — ✅ shipped: game history, per-episode results, and aggregate
  category strength persisted per account, with an offered (not automatic) import of
  pre-accounts local games and a server-side reset. Data export remains.
- **Product on top**: leaderboards, daily challenge board (same seeded board for everyone
  each day — the Phase 2 seed infrastructure makes this nearly free), and observability (Sentry,
  structured logs, an alarm on API errors).

## 📋 Phase 7 — Social play

**Goal: play with the people you know.** Depends on accounts (Phase 6) and server-side game
sessions (Phase 3), so it lands after both.

- **Groups & private leaderboards**: create or join a group with friends by invite; group
  leaderboards over shared boards — the seeded-board and daily-challenge infrastructure
  already makes "everyone plays the same game" trivial, so groups mostly add membership and
  scoping.
- **Multiplayer games**: real head-to-head play — a shared game session, a buzzer race
  between humans (reusing the buzz timing model built for AI opponents), synchronized clue
  reveal, and per-player scoring/wagering. Async ("same board, play by tonight") is the
  cheaper first cut; live simultaneous play is the full version.

## 📋 Phase 8 — Buzzer remote (Kahoot-style) _(exploratory)_

**Goal: one screen hosts the game in a room; everyone's phone is their buzzer.**

The idea: a game runs on a big shared screen (laptop on a TV, a smart TV browser, a
projector) showing the board, the clue, and every player's score. Each player joins from
their phone with a room code — the phone shows a buzzer button and an answer input, not
the clue. That's a genuinely different product shape from the current single-player web app
and from Phase 5's port-the-game-to-mobile RN app, which is why it's its own phase.

Open questions to settle before building (see backlog for the itemized list): how rooms are
created and joined; the realtime transport (WebSocket vs. hosted realtime service) and how
buzz ordering stays fair under variable phone latency; whether the host screen is just the
existing web app in a "host mode" route; whether the phone client is a mobile web page
(zero install, likely the right v1) or the React Native app; how answers are judged (typed
on the phone vs. spoken and judged by a human host); and how it interacts with accounts —
guests with a nickname are probably the right call for a party game.

## Beyond (unscheduled ideas)

Tournaments; custom/user-authored boards; spaced-repetition practice mode from your missed
clues; confidence display for AI opponents; spectator mode; open (non-invite) registration.
