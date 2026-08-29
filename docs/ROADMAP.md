# Product Roadmap

The destination: a polished Jeopardy! experience you can play solo or against AI opponents, by
typing or by voice, on web and mobile, hosted on AWS. We get there in phases — each phase ends
with something genuinely playable, and nothing in a later phase blocks shipping an earlier one.

## Phase 0 — Foundation ✅ (this bootstrap)

Monorepo, tooling (ESLint/Prettier/tsc/Vitest, ruff/mypy/pytest), VS Code integration, GitHub
Actions CI, data ingestion from the clue dataset, and the answer-judging engine with tests.

## Phase 1 — Single-player MVP (current)

**Goal: a complete, honest game of Jeopardy! against the board.**

- Render a 6×5 board from real categories; click a clue, read it, type an answer.
- Fuzzy judging via the backend (`/api/check-answer`) — no exact-match frustration.
- Real scoring: correct adds the clue value, incorrect subtracts it, pass costs nothing.
- Single Jeopardy → Double Jeopardy → Final Jeopardy round flow, with a Final wager.
- Daily Doubles with wagering (true daily double allowed).
- End-of-game summary: final score, right/wrong review of every clue attempted.
- Answer feedback that shows the correct response and your similarity score when wrong.

**Non-goals for MVP:** timers, buzzing, accounts, persistence beyond one session, opponents.

## Phase 2 — Game feel & depth

**Goal: something you want to play daily, not just demo.**

- App shell: React Router (`/` landing, `/play`, `/settings`), a landing page with a Play
  CTA, and a persisted settings store — game mode (solo now, vs. AI when Phase 3 ships) and
  answer input (typing now, voice when Phase 4 ships). See the backlog's "App shell" epic.
- Per-clue answer timer (classic 5s pressure, configurable/off by default).
- Game settings: era filter (clue values doubled in 2001; old boards feel cheap), category
  count, round selection, seeded games (share a board with a friend).
- Local stats & history (localStorage first): games played, average score, Coryat score,
  category strengths/weaknesses.
- Polish: board reveal animation, Daily Double flourish, sound effects (think music for Final),
  responsive layout down to phone width.
- Accessibility pass: full keyboard play, screen-reader-sensible board, reduced-motion mode.
- Judging quality loop: log borderline judgments, build a golden test set from them, tune the
  threshold; "be more specific" handling for under-specified answers (e.g. "Roosevelt").

## Phase 3 — AI opponents

**Goal: the trivia-night feeling — you can lose.**

- Server-side game sessions (state moves out of the client; groundwork for multiplayer too).
- Opponent engine: LLM-answered clues (Claude API) with a tunable knowledge model — accuracy
  by category/difficulty so opponents feel human, not omniscient.
- Buzzer simulation: reaction-time distributions; you race opponents to answer.
- Opponent personas (names, avatars, playing styles: aggressive Daily Double hunter, cautious
  wagerer) and difficulty tiers.
- Opponent wagering strategy for Daily Doubles and Final Jeopardy.
- Cost control: cache/precompute opponent answers per board, batch requests.

## Phase 4 — Voice answering

**Goal: play it like the show.**

- Push-to-talk answering: Web Speech API first (zero infra), server-side Whisper as fallback
  for quality/browser coverage.
- Voice pipeline feeds the same normalize→judge path as text (it already strips the "what is"
  framing spoken answers will include).
- Optional: TTS clue reading for the full host experience.

## Phase 5 — Mobile (React Native)

**Goal: same game in your pocket.**

- Expo app in `apps/mobile`, joining the pnpm workspace.
- Extract shared TypeScript API client + game types into `packages/shared`.
- Reuse the server-session model from Phase 3 so web and mobile are thin clients.

## Phase 6 — Cloud (AWS) & accounts

**Goal: a real deployed product.**

- Deploy: web to S3+CloudFront, API to App Runner/ECS Fargate, SQLite → RDS Postgres,
  IaC from the start (CDK or Terraform), CD jobs appended to the existing CI workflow.
- Accounts & sync (Cognito or similar): stats/history across devices, resumable games.
- Leaderboards, daily challenge board (same board for everyone each day).
- Observability: structured logs, error tracking (Sentry), uptime checks.

## Beyond (unscheduled ideas)

Head-to-head online multiplayer with real buzzing; tournaments; custom/user-authored boards;
spaced-repetition practice mode from your missed clues; Watson-style confidence display for AI
opponents; Twitch-style spectator mode.
