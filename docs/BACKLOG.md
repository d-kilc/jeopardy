# Backlog

Ordered work queue. **P0** = blocks the current phase, **P1** = current phase, **P2** = next
phase up, **P3** = someday. Sizes: S (<half day), M (a day or two), L (several days).
When an item ships, delete it here and note anything surprising in an ADR if it changed a
decision.

## Epic: Core gameplay (Phase 1)

| Pri | Size | Item                        | Notes / acceptance criteria                                                                                                                                                                      |
| --- | ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0  | M    | Board screen                | Fetch `/api/board`, render 6×5 grid of values with category headers; clicking opens the clue. Used clues grey out.                                                                               |
| P0  | M    | Clue screen + answer input  | Modal/route showing clue text, text input, submit & pass buttons. Submit calls `/api/check-answer`; show correct/incorrect, the canonical response, and score delta.                             |
| P0  | S    | Score tracking              | Running score in header; +value correct, −value incorrect, 0 on pass.                                                                                                                            |
| P0  | M    | Game state machine          | One source of truth for phase (board → clue → answered → round-end → final → summary). Reducer + context is enough; no server state in MVP.                                                      |
| P1  | M    | Round progression           | Single → Double (values double, new board) → Final. Round ends when board exhausted (or "end round" button — nobody finishes 30 clues every time).                                               |
| P1  | M    | Final Jeopardy              | Category reveal → wager (0..max(score, round max)) → clue → answer → resolution.                                                                                                                 |
| P1  | M    | Daily Doubles               | Backend marks 1 (round 1) / 2 (round 2) clues per board as DD; wager UI before clue reveal; true daily double allowed. Board endpoint must not reveal which clue it is.                          |
| P1  | S    | Game summary screen         | Final score + per-clue review (your answer vs. correct response); play-again button.                                                                                                             |
| P1  | S    | Clue text cleanup at ingest | Dataset embeds things like `(Alex: ...)` host remarks and `<a href>` media links in clue text; strip/flag at ingest. Clues whose media (video/audio) was the point should be excluded or marked. |
| P1  | S    | Empty/error states          | API down, DB missing, board fetch failure — every screen has a sane fallback (the health-check pattern in `App.tsx` is the seed).                                                                |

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
