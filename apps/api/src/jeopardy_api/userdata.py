"""Postgres access for user data: accounts, invites, and game history.

Per [ADR 0004] the clue corpus stays read-only SQLite in ``db.py``; this module
owns everything that must outlive a deploy. The split is the point — clues are
rebuilt by the ingest and baked into the image, user data cannot be recreated.

All user-data SQL lives here, the same rule ``db.py`` follows for clues. There
is no ORM: queries are hand-written, and Alembic migrations own the schema.

Configured by ``DATABASE_URL``; when unset the API runs clue-only (every
account feature 503s), which keeps local clue work and the health check
independent of Postgres.

[ADR 0004]: ../../../docs/adr/0004-user-data-storage.md
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

_pool: ConnectionPool[Connection[dict[str, Any]]] | None = None


_URL_SCHEMES = ("postgresql://", "postgres://")

# How long a request may wait for a usable connection. Long enough for a managed
# database to wake from idle, and short enough that our own 503 is what the
# browser sees: CloudFront gives up on the origin at 30s with an HTML error page.
_CONNECT_TIMEOUT_SECONDS = 10.0


def database_url() -> str | None:
    """The configured connection string, or None for clue-only mode.

    Anything that isn't a Postgres URL counts as unset. That is not pedantry:
    the deploy provisions this secret with a generated placeholder so the first
    deploy can succeed before a database exists (see infra/lib/jeopardy-stack.ts),
    and the API must treat that placeholder as "no database" rather than
    failing every request trying to connect to it.
    """
    url = os.environ.get("DATABASE_URL", "").strip()
    return url if url.startswith(_URL_SCHEMES) else None


def configured() -> bool:
    """Whether user data is available. False means clue-only mode."""
    return database_url() is not None


def pool() -> ConnectionPool[Connection[dict[str, Any]]]:
    """The process-wide connection pool, opened on first use.

    App Runner runs one container per instance, so a small pool is plenty; it
    is created lazily so importing this module never requires a database.

    `check` tests each connection before handing it out, and replaces a dead
    one. The managed Postgres closes sessions that sit idle, and the pool only
    finds out by using one, so without this the first request after a quiet
    spell fails. For this app that is the first request of nearly every visit.
    It costs one round trip per checkout.
    """
    global _pool
    if _pool is None:
        url = database_url()
        if url is None:
            raise RuntimeError("DATABASE_URL is not set")
        _pool = ConnectionPool(
            url,
            min_size=1,
            max_size=4,
            kwargs={"row_factory": dict_row},
            check=ConnectionPool.check_connection,
            timeout=_CONNECT_TIMEOUT_SECONDS,
            open=True,
        )
    return _pool


def reset_pool() -> None:
    """Close and forget the pool. For tests, which repoint DATABASE_URL."""
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def connection() -> Iterator[Connection[dict[str, Any]]]:
    """A pooled connection wrapped in a transaction, committed on clean exit."""
    with pool().connection() as conn:
        yield conn


@dataclass(frozen=True)
class User:
    id: int
    auth_subject: str
    email: str | None
    display_name: str | None
    created_at: datetime


@dataclass(frozen=True)
class Invite:
    code: str
    note: str | None
    created_at: datetime
    expires_at: datetime | None
    redeemed_at: datetime | None
    redeemed_by: int | None

    def redeemable_at(self, now: datetime) -> bool:
        if self.redeemed_at is not None:
            return False
        return self.expires_at is None or self.expires_at > now


@dataclass(frozen=True)
class CategoryTally:
    category: str
    right: int
    total: int


@dataclass(frozen=True)
class Game:
    id: int
    played_at: datetime
    mode: str
    episode_date: date | None
    score: int
    coryat: int
    right: int
    wrong: int
    passed: int
    categories: tuple[CategoryTally, ...]


# --- users -----------------------------------------------------------------


def get_user_by_subject(conn: Connection[dict[str, Any]], auth_subject: str) -> User | None:
    row = conn.execute(
        """
        SELECT id, auth_subject, email, display_name, created_at
        FROM users WHERE auth_subject = %s
        """,
        (auth_subject,),
    ).fetchone()
    return _user(row) if row else None


def create_user(
    conn: Connection[dict[str, Any]],
    auth_subject: str,
    email: str | None,
    display_name: str | None,
) -> User:
    row = conn.execute(
        """
        INSERT INTO users (auth_subject, email, display_name)
        VALUES (%s, %s, %s)
        RETURNING id, auth_subject, email, display_name, created_at
        """,
        (auth_subject, email, display_name),
    ).fetchone()
    assert row is not None  # RETURNING always yields a row
    return _user(row)


def update_profile(
    conn: Connection[dict[str, Any]],
    user_id: int,
    email: str | None,
    display_name: str | None,
) -> User | None:
    """Refresh the fields the identity provider owns. COALESCE keeps existing
    values when a token omits them, so a sparse token never blanks a profile."""
    row = conn.execute(
        """
        UPDATE users
        SET email = COALESCE(%s, email), display_name = COALESCE(%s, display_name)
        WHERE id = %s
        RETURNING id, auth_subject, email, display_name, created_at
        """,
        (email, display_name, user_id),
    ).fetchone()
    return _user(row) if row else None


def delete_user(conn: Connection[dict[str, Any]], user_id: int) -> bool:
    """Remove the account and everything joined to it. Games cascade; a
    redeemed invite keeps its row but loses its redeemer (ON DELETE SET NULL)
    so the audit trail survives the account."""
    cur = conn.execute("DELETE FROM users WHERE id = %s", (user_id,))
    return cur.rowcount > 0


# --- invites ---------------------------------------------------------------


def create_invite(
    conn: Connection[dict[str, Any]],
    code: str,
    note: str | None = None,
    expires_at: datetime | None = None,
) -> Invite:
    row = conn.execute(
        """
        INSERT INTO invites (code, note, expires_at)
        VALUES (%s, %s, %s)
        RETURNING code, note, created_at, expires_at, redeemed_at, redeemed_by
        """,
        (code, note, expires_at),
    ).fetchone()
    assert row is not None
    return _invite(row)


def get_invite(conn: Connection[dict[str, Any]], code: str) -> Invite | None:
    row = conn.execute(
        """
        SELECT code, note, created_at, expires_at, redeemed_at, redeemed_by
        FROM invites WHERE code = %s
        """,
        (code,),
    ).fetchone()
    return _invite(row) if row else None


def list_invites(conn: Connection[dict[str, Any]]) -> list[Invite]:
    rows = conn.execute(
        """
        SELECT code, note, created_at, expires_at, redeemed_at, redeemed_by
        FROM invites ORDER BY created_at DESC
        """
    ).fetchall()
    return [_invite(row) for row in rows]


def redeem_invite(
    conn: Connection[dict[str, Any]],
    code: str,
    user_id: int,
    now: datetime,
) -> bool:
    """Mark an invite redeemed. The guards live in the WHERE clause so two
    concurrent first sign-ins can't both redeem one code — the second matches
    no row. Returns False for unknown, expired, or already-redeemed codes."""
    cur = conn.execute(
        """
        UPDATE invites
        SET redeemed_at = %s, redeemed_by = %s
        WHERE code = %s
          AND redeemed_at IS NULL
          AND (expires_at IS NULL OR expires_at > %s)
        """,
        (now, user_id, code, now),
    )
    return cur.rowcount > 0


def revoke_invite(conn: Connection[dict[str, Any]], code: str) -> bool:
    """Delete an unredeemed invite. Redeemed invites are left alone — they are
    the record of how someone got in."""
    cur = conn.execute(
        "DELETE FROM invites WHERE code = %s AND redeemed_at IS NULL",
        (code,),
    )
    return cur.rowcount > 0


# --- game history ----------------------------------------------------------


def record_game(
    conn: Connection[dict[str, Any]],
    user_id: int,
    *,
    played_at: datetime,
    mode: str,
    episode_date: date | None,
    score: int,
    coryat: int,
    right: int,
    wrong: int,
    passed: int,
    categories: dict[str, tuple[int, int]],
) -> int:
    """Persist one finished game. ``categories`` maps category → (right, total),
    mirroring the web client's GameRecord so the local→account import is a
    straight translation."""
    row = conn.execute(
        """
        INSERT INTO games
            (user_id, played_at, mode, episode_date, score, coryat, right_count,
             wrong_count, passed_count)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING id
        """,
        (user_id, played_at, mode, episode_date, score, coryat, right, wrong, passed),
    ).fetchone()
    assert row is not None
    game_id = int(row["id"])
    for category, (cat_right, cat_total) in categories.items():
        conn.execute(
            """
            INSERT INTO game_categories (game_id, category, right_count, total_count)
            VALUES (%s, %s, %s, %s)
            """,
            (game_id, category, cat_right, cat_total),
        )
    return game_id


def list_games(conn: Connection[dict[str, Any]], user_id: int, limit: int = 200) -> list[Game]:
    """A user's games, newest first, each with its category tallies."""
    rows = conn.execute(
        """
        SELECT id, played_at, mode, episode_date, score, coryat,
               right_count, wrong_count, passed_count
        FROM games WHERE user_id = %s
        ORDER BY played_at DESC, id DESC
        LIMIT %s
        """,
        (user_id, limit),
    ).fetchall()
    if not rows:
        return []
    ids = [int(row["id"]) for row in rows]
    tallies = conn.execute(
        """
        SELECT game_id, category, right_count, total_count
        FROM game_categories WHERE game_id = ANY(%s)
        ORDER BY category
        """,
        (ids,),
    ).fetchall()
    by_game: dict[int, list[CategoryTally]] = {}
    for tally in tallies:
        by_game.setdefault(int(tally["game_id"]), []).append(
            CategoryTally(
                category=str(tally["category"]),
                right=int(tally["right_count"]),
                total=int(tally["total_count"]),
            )
        )
    return [_game(row, tuple(by_game.get(int(row["id"]), []))) for row in rows]


def category_strengths(
    conn: Connection[dict[str, Any]], user_id: int, minimum: int = 1
) -> list[CategoryTally]:
    """Per-category totals across every game. This aggregate is why user data
    is relational (ADR 0004) — it is a single group-by rather than a scan of
    every stored game."""
    rows = conn.execute(
        """
        SELECT gc.category,
               SUM(gc.right_count) AS right_count,
               SUM(gc.total_count) AS total_count
        FROM game_categories gc
        JOIN games g ON g.id = gc.game_id
        WHERE g.user_id = %s
        GROUP BY gc.category
        HAVING SUM(gc.total_count) >= %s
        ORDER BY gc.category
        """,
        (user_id, minimum),
    ).fetchall()
    return [
        CategoryTally(
            category=str(row["category"]),
            right=int(row["right_count"]),
            total=int(row["total_count"]),
        )
        for row in rows
    ]


def game_count(conn: Connection[dict[str, Any]], user_id: int) -> int:
    row = conn.execute("SELECT COUNT(*) AS n FROM games WHERE user_id = %s", (user_id,)).fetchone()
    return int(row["n"]) if row else 0


def delete_games(conn: Connection[dict[str, Any]], user_id: int) -> int:
    """Reset a user's history without deleting the account."""
    cur = conn.execute("DELETE FROM games WHERE user_id = %s", (user_id,))
    return cur.rowcount


# --- row mapping -----------------------------------------------------------


def _user(row: dict[str, Any]) -> User:
    return User(
        id=int(row["id"]),
        auth_subject=str(row["auth_subject"]),
        email=row["email"],
        display_name=row["display_name"],
        created_at=row["created_at"],
    )


def _invite(row: dict[str, Any]) -> Invite:
    return Invite(
        code=str(row["code"]),
        note=row["note"],
        created_at=row["created_at"],
        expires_at=row["expires_at"],
        redeemed_at=row["redeemed_at"],
        redeemed_by=row["redeemed_by"],
    )


def _game(row: dict[str, Any], categories: tuple[CategoryTally, ...]) -> Game:
    return Game(
        id=int(row["id"]),
        played_at=row["played_at"],
        mode=str(row["mode"]),
        episode_date=row["episode_date"],
        score=int(row["score"]),
        coryat=int(row["coryat"]),
        right=int(row["right_count"]),
        wrong=int(row["wrong_count"]),
        passed=int(row["passed_count"]),
        categories=categories,
    )
