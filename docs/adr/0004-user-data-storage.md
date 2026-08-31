# ADR 0004: Split storage — clues stay baked SQLite, user data goes to Postgres

Date: 2026-08-30 · Status: accepted; decision 2 superseded by [ADR 0006](0006-managed-postgres-off-aws.md)

## Context

Accounts and durable stats (v0.6.0) are the first feature that makes the API **stateful**.
Everything shipped so far rests on the database being read-only: ADR 0002 bakes
`clues.db` into the container image, which is what makes a deploy immutable code + data,
with no database server, no migrations, and no backup story.

The backlog has long carried a row reading "SQLite → RDS Postgres when server-side writes
begin". Taken literally that means moving everything, including the clue corpus. That
reading is wrong, and this ADR exists to say why before someone implements it.

The two datasets have opposite characteristics:

|           | Clues                                                   | User data                 |
| --------- | ------------------------------------------------------- | ------------------------- |
| Size      | ~544k rows, ~113 MB                                     | Kilobytes per user        |
| Writes    | Never at runtime                                        | Constantly                |
| Lifecycle | Rebuilt by `pnpm data:ingest`, versioned with the image | Must outlive every deploy |
| Loss      | Rebuild it                                              | Unacceptable              |

## Decisions

1. **The clue database stays SQLite baked into the image.** It is read-only, immutable,
   requires no network hop, costs nothing, and is already correct. Moving 544k static rows
   into Postgres would add cost and latency, require an ingest-to-RDS pipeline, and give up
   the immutable-deploy property for no gain. ADR 0002's reasoning still holds _for this
   dataset_, and this ADR narrows rather than supersedes it.

2. **User data goes to RDS Postgres** — accounts, invites, game history, aggregate stats.
   **Superseded by [ADR 0006](0006-managed-postgres-off-aws.md): the host moved to managed
   Postgres outside AWS.** The reasoning below for _relational_ still holds; only where it
   runs changed, because an App Runner VPC connector would have cut the API off from
   Cognito (see the consequences note).
   Relational is the right shape: the roadmap's leaderboards, daily challenge, and Phase 7
   social play are all joins and aggregates over exactly this data. A key-value store
   (DynamoDB) would be cheaper and is genuinely tempting at this scale, but it would make
   those features harder in the order we plan to build them, and migrating away later is
   worse than paying now.

3. **`db.py` splits into two modules** — `db.py` keeps clue reads (SQLite, unchanged);
   a new module owns user data (Postgres). The existing rule that all SQL lives in `db.py`
   becomes: all SQL lives in the module for its store. Both stay hand-written SQL; there is
   no ORM today and this is not the moment to introduce one.

4. **Migrations use Alembic**, versioned in-repo, applied as a deliberate step — not
   automatically on container start, where a rollback plus an already-migrated schema is
   how you lose data.

## Consequences

- **A deploy is no longer immutable code + data.** Schema and data now outlive the
  container, so rollback stops being "redeploy the previous tag" and becomes a question of
  whether the schema is compatible. This is the real cost of accounts and it is
  unavoidable.
- **Cost goes up.** RDS is the first always-on, per-hour resource in the stack; the
  smallest instance is a meaningful fraction of the $30/mo budget the guardrails assume.
  Confirm current pricing and free-tier eligibility before provisioning, and revisit the
  budget alarm threshold in the same PR.
- ~~**App Runner needs a VPC connector** to reach RDS in private subnets... this avoids a
  NAT gateway.~~ **Wrong, and corrected by [ADR 0006](0006-managed-postgres-off-aws.md):** a
  VPC connector routes _all_ App Runner egress through the VPC, so the API would also lose
  the public internet it needs for Cognito's JWKS. Restoring that costs a NAT gateway
  (~$32/mo) or interface endpoints — more than the budget allows.
- **Backups become real.** Automated snapshots and a tested restore, because "rebuild it
  from the dataset" stops being an answer for user data.
- Tests gain a Postgres fixture; the existing tmp-SQLite fixture keeps covering clue reads.
