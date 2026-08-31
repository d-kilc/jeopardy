# Data model

Two stores with opposite lifecycles, deliberately kept apart
([ADR 0004](adr/0004-user-data-storage.md)). Keep this document in step with the code: a
schema change is not finished until the migration, the access module, and this file agree.

|                 | Clues                                                     | User data                                                                      |
| --------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Engine          | SQLite                                                    | Postgres (managed, off-AWS — [ADR 0006](adr/0006-managed-postgres-off-aws.md)) |
| Source of truth | `scripts/ingest_data.py`, rebuilt from the public dataset | The database itself                                                            |
| Lifecycle       | Read-only at runtime, baked into the image                | Written constantly, must outlive every deploy                                  |
| Schema owner    | `SCHEMA` in `db.py`                                       | Alembic migrations in `apps/api/migrations/`                                   |
| Access          | `db.py`                                                   | `userdata.py`                                                                  |
| If lost         | Re-run the ingest                                         | Unrecoverable                                                                  |

---

## Clues (SQLite, read-only)

Built by the ingest and baked into the API image, so a deploy is immutable code + data
([ADR 0002](adr/0002-deployment-architecture.md)). Never written at runtime.

### `clues`

| Column               | Type             | Notes                                                                                              |
| -------------------- | ---------------- | -------------------------------------------------------------------------------------------------- |
| `id`                 | INTEGER PK       |                                                                                                    |
| `round`              | INTEGER NOT NULL | 1 = Jeopardy!, 2 = Double Jeopardy!, 3 = Final                                                     |
| `value`              | INTEGER          | Board value in dollars; NULL for Final                                                             |
| `daily_double_value` | INTEGER          | Non-NULL marks the clue as that episode's Daily Double, and carries the wager actually made on air |
| `category`           | TEXT NOT NULL    |                                                                                                    |
| `comments`           | TEXT             | Category-level aside from the host                                                                 |
| `clue_text`          | TEXT NOT NULL    | What the contestant is shown                                                                       |
| `correct_response`   | TEXT NOT NULL    | **Never sent to the client** except from check-answer after a guess                                |
| `air_date`           | TEXT             | ISO date; identifies an episode                                                                    |
| `season`             | INTEGER          | Derived at ingest (seasons run Sept–Jul; August is off-air)                                        |
| `notes`              | TEXT             |                                                                                                    |

Indexes on `air_date`, `category`, and `round`.

> **Column naming is inverted from the dataset.** The TSV follows quiz-show convention: its
> `answer` column is the clue shown, and `question` is the correct response. The ingest
> renames them to `clue_text` / `correct_response` so the code is unambiguous.

---

## User data (Postgres)

Accounts, invites, and game history. Schema changes are hand-written Alembic migrations —
there is no ORM, so `--autogenerate` does not apply (no model metadata to diff, and it would
not produce the CHECK constraints below). Scaffold with `alembic revision -m "..."`, then
write the DDL.

Current head: `e3d5d213c97b` (initial user data).

### `users`

| Column         | Type                 | Notes                                                                                                                              |
| -------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | BIGSERIAL PK         | Internal; never sent to clients                                                                                                    |
| `auth_subject` | TEXT NOT NULL UNIQUE | Cognito's `sub` claim ([ADR 0005](adr/0005-authentication.md)). The join key for everything, and **not** the email — emails change |
| `email`        | TEXT                 | Refreshed from the token on each `/api/me` read                                                                                    |
| `display_name` | TEXT                 | Same                                                                                                                               |
| `created_at`   | TIMESTAMPTZ NOT NULL | Defaults to `now()`                                                                                                                |

The UNIQUE constraint on `auth_subject` is what makes one identity exactly one account, so a
repeated sign-in cannot fork a user.

### `invites`

Membership is what an invite creates; a valid Google token on its own is not access
([ADR 0007](adr/0007-private-app.md)).

| Column        | Type                 | Notes                                                                                                |
| ------------- | -------------------- | ---------------------------------------------------------------------------------------------------- |
| `code`        | TEXT PK              | Issued by `scripts/manage_invites.py`; alphabet avoids O/0 and I/1/L because these get typed by hand |
| `note`        | TEXT                 | Who it was for — recorded, never shown to them                                                       |
| `created_at`  | TIMESTAMPTZ NOT NULL |                                                                                                      |
| `expires_at`  | TIMESTAMPTZ          | NULL means no expiry                                                                                 |
| `redeemed_at` | TIMESTAMPTZ          | NULL while unredeemed                                                                                |
| `redeemed_by` | BIGINT → `users(id)` | **ON DELETE SET NULL**                                                                               |

- `CHECK invites_redeemer_implies_redemption` — a redeemer implies a redemption. The reverse
  is deliberately allowed: deleting an account NULLs `redeemed_by` while the invite stays
  redeemed, so the record of how someone got in outlives their account **and the code can
  never be reissued**.
- Single use is enforced in the redeeming `UPDATE`'s `WHERE` clause, not in application
  code, so two concurrent first sign-ins cannot both claim one code — the second matches no
  row.

### `games`

Mirrors the web client's `GameRecord` (`apps/web/src/game/stats.ts`) so importing
pre-accounts local history is a translation rather than a redesign.

| Column                                         | Type                          | Notes                                                         |
| ---------------------------------------------- | ----------------------------- | ------------------------------------------------------------- |
| `id`                                           | BIGSERIAL PK                  |                                                               |
| `user_id`                                      | BIGINT NOT NULL → `users(id)` | **ON DELETE CASCADE** — deleting an account takes its history |
| `played_at`                                    | TIMESTAMPTZ NOT NULL          | Set explicitly on import so old games keep their real dates   |
| `mode`                                         | TEXT NOT NULL                 | `random` or `episode`                                         |
| `episode_date`                                 | DATE                          | The aired episode, for `episode` games                        |
| `score`                                        | INTEGER NOT NULL              | Final score including wagers                                  |
| `coryat`                                       | INTEGER NOT NULL              | Board values only, wagers factored out; Final excluded        |
| `right_count` / `wrong_count` / `passed_count` | INTEGER NOT NULL              |                                                               |

- `CHECK games_mode_known` — `mode IN ('random', 'episode')`.
- `CHECK games_episode_date_matches_mode` — `(mode = 'episode') = (episode_date IS NOT NULL)`.
  An episode game without its air date could not be matched back by the episode picker, and
  a random game with one is meaningless.
- Index on `(user_id, played_at DESC)` — the shape of every history query.

### `game_categories`

| Column                        | Type                          | Notes             |
| ----------------------------- | ----------------------------- | ----------------- |
| `game_id`                     | BIGINT NOT NULL → `games(id)` | ON DELETE CASCADE |
| `category`                    | TEXT NOT NULL                 |                   |
| `right_count` / `total_count` | INTEGER NOT NULL              |                   |

Primary key `(game_id, category)`; index on `category`.

- `CHECK game_categories_right_within_total` — `0 <= right_count <= total_count`.
- **A child table rather than JSON on purpose**: category strength across every game is then
  one `GROUP BY` instead of reading and summing every stored game. That aggregate is much of
  why ADR 0004 chose relational.

---

## Changing the schema

1. `cd apps/api && uv run alembic revision -m "what it does"`, then write raw DDL in the
   generated file. Prefer a CHECK constraint over a comment: the database is the only place a
   rule cannot be forgotten.
2. Update `userdata.py` (all user-data SQL lives there, as clue SQL lives in `db.py`).
3. Update **this file** in the same PR, including the new head revision.
4. Add tests. User-data tests run against a real Postgres — with no ORM there is no model to
   diff against the schema, so executing the real SQL is what catches drift.
5. Verify `upgrade` **and** `downgrade` against a real database. An untested `downgrade()` is
   decoration.
6. Apply to production deliberately (`alembic upgrade head`), never automatically on
   container start — a rollback against an already-migrated schema is how data is lost.
