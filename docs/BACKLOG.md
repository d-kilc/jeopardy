# Backlog

Ordered work queue. **P0** = blocks the current phase, **P1** = current phase, **P2** = next
phase up, **P3** = someday. Sizes: S (<half day), M (a day or two), L (several days).
When an item ships, delete it here and note anything surprising in an ADR if it changed a
decision.

## Epic: Core gameplay (Phase 1)

Phase 1 has shipped: board, clue/answer flow, scoring, rounds, Daily Doubles, Final
Jeopardy, summary, error states, and ingest cleanup. Known debt carried forward:

| Pri | Size | Item                       | Notes                                                                                                                      |
| --- | ---- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| P2  | S    | Hide the Daily Double flag | The board response includes `daily_double` (a devtools user can peek). Proper hiding needs server-side sessions (Phase 3). |

## Epic: App shell, navigation & settings (Phase 1.5)

Shipped: React Router (`/` landing, `/play`, `/settings`, themed 404, shared layout),
landing page, and the persisted settings store (`src/settings.tsx`, localStorage key
`jeopardy.settings`, schema v1: `gameMode: 'solo' | 'opponents'`,
`answerInput: 'typing' | 'voice'`) with the future options visible but disabled. Remaining:

| Pri | Size | Item                             | Notes / acceptance criteria                                                                                                                                      |
| --- | ---- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2  | S    | Leave-game guard                 | Navigating away from `/play` mid-game prompts before abandoning (router blocker API).                                                                            |
| P2  | S    | Enable the 'opponents' game mode | Flip the disabled option when Phase 3 ships; `/play` reads `gameMode` to decide what game to create.                                                             |
| P2  | S    | Enable the 'voice' answer input  | Flip the disabled option when Phase 4 ships; the clue modal reads `answerInput` to choose input capture. Both modes feed the same server-side judge.             |
| P2  | S    | Settings: gameplay options       | Wire the existing Game-feel items through the store as they ship: answer timer, era/season filter, category count. One store, one screen — no scattered toggles. |
| P2  | S    | Mode picker on landing (stretch) | Once opponents exist, the Play CTA splits (Play solo / Play vs. AI) prefilled from settings.                                                                     |

## Epic: Judging quality (Phases 1–2)

| Pri | Size | Item                        | Notes                                                                                                                                             |
| --- | ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | S    | Golden judging test set     | A pytest data file of (guess, answer, expected) triples grown every time a judgment surprises us; threshold changes must keep it green.           |
| P1  | S    | Numeric & date answers      | "1492" vs "fourteen ninety-two", "FDR" vs "Franklin D. Roosevelt" (initialisms), ordinals. Extend `matching.py` normalization.                    |
| P2  | M    | "More specific" flow        | When guess matches a _part_ of a multi-part answer (surname of ambiguous family), re-prompt instead of judging wrong — the show does this.        |
| P2  | S    | Judgment telemetry          | Log (locally) every judgment with score; review borderline band (80–92) to tune threshold.                                                        |
| P2  | M    | Semantic fallback (stretch) | Embedding similarity for synonym cases token matching can't catch ("car" vs "automobile" when not annotated). Only if telemetry shows it matters. |

## Epic: Developer experience & CI (Phase 0 leftovers)

| Pri | Size | Item                                | Notes                                                                                                          |
| --- | ---- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| P1  | S    | Pre-commit hook                     | husky or lefthook running prettier/ruff-format + eslint/ruff on staged files, so CI never fails on formatting. |
| P1  | S    | Dependabot/Renovate                 | Weekly grouped dependency PRs for npm, pip (uv), and GitHub Actions ecosystems.                                |
| P2  | S    | Coverage reporting                  | `vitest --coverage` + `pytest --cov` in CI with a visible summary; no hard gate yet.                           |
| P2  | M    | E2E smoke test                      | Playwright: ingest a tiny fixture DB, start both servers, play one clue end-to-end. Runs in CI.                |
| P2  | S    | Fixture dataset                     | A committed ~200-clue TSV so tests and e2e runs don't download 100 MB; ingest script accepts `--tsv`.          |
| P3  | S    | Dev container / setup doc hardening | Codify Node/uv versions (mise or .tool-versions) for contributor machines.                                     |

## Epic: Game feel (Phase 2)

| Pri | Size | Item                                                                       |
| --- | ---- | -------------------------------------------------------------------------- |
| P2  | S    | Answer timer (configurable, default off)                                   |
| P2  | M    | Era/season filter + seeded boards (shareable board URLs)                   |
| P2  | M    | Local stats: history, Coryat score, category strengths                     |
| P2  | M    | Accessibility: keyboard-only play, ARIA on board grid, reduced motion      |
| P2  | M    | Visual polish: board reveal, DD flourish, Final music, mobile-width layout |
| P3  | S    | Sound settings & mute                                                      |

## Epic: AI opponents (Phase 3)

| Pri | Size | Item                            | Notes                                                                                                          |
| --- | ---- | ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| P2  | L    | Server-side game sessions       | `POST /api/games` etc.; state in SQLite; prerequisite for opponents, voice scoring integrity, and multiplayer. |
| P3  | L    | Opponent answer engine          | Claude API; per-category accuracy model so difficulty is believable; cache per board.                          |
| P3  | M    | Buzzer race simulation          | Reaction-time distributions per difficulty tier.                                                               |
| P3  | M    | Personas + wagering strategies  |                                                                                                                |
| P3  | S    | API cost budget + caching layer |                                                                                                                |

## Epic: Voice (Phase 4)

| Pri | Size | Item                                                          |
| --- | ---- | ------------------------------------------------------------- |
| P3  | M    | Push-to-talk input via Web Speech API, feeding existing judge |
| P3  | M    | Server-side Whisper fallback                                  |
| P3  | S    | TTS clue reading                                              |

## Epic: Mobile (Phase 5)

| Pri | Size | Item                                                |
| --- | ---- | --------------------------------------------------- |
| P3  | M    | Extract `packages/shared` (API client + game types) |
| P3  | L    | Expo app: board, clue, answer flow                  |
| P3  | S    | Mobile CI job                                       |

## Epic: Cloud & accounts (Phase 6)

| Pri | Size | Item                                                                         |
| --- | ---- | ---------------------------------------------------------------------------- |
| P3  | L    | IaC + deploy: S3/CloudFront (web), App Runner or Fargate (API), RDS Postgres |
| P3  | M    | CD workflow (deploy on main after CI passes)                                 |
| P3  | L    | Auth (Cognito), synced profiles/stats                                        |
| P3  | M    | Leaderboards + daily challenge board                                         |
| P3  | M    | Observability: Sentry, structured logs, health alarms                        |

## Known risks / open questions

- **Dataset quirks:** media clues, host-remark parentheticals, and category comments that are
  essential context ("all answers begin with B") — the comments column is already stored and
  shown; media clues need the P1 cleanup item.
- **Trademark:** stays personal/non-commercial; no Jeopardy! branding assets, no monetization.
- **Threshold tuning:** 87 is a starting point, not a law; the golden test set is the contract.
- **SQLite → Postgres migration:** keep SQL portable-ish (no SQLite-only features beyond
  `RANDOM()`), and route all queries through `db.py` so the swap stays contained.
