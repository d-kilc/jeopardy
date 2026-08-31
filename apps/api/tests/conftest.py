"""Shared fixtures.

User-data tests run against a real Postgres, not a stand-in. That is
deliberate: with no ORM there is no model to diff against the schema
(ADR 0004), so the thing that catches drift between `userdata.py` and the
migrations is executing the real queries against a real database. A fake would
verify nothing about the CHECK constraints, cascades, or SQL that matter here.

Set TEST_DATABASE_URL (CI provides one; locally see docker-compose.yml). Tests
that need it are skipped without it rather than failing, so clue-only work
doesn't require Postgres.
"""

from __future__ import annotations

import os
import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from psycopg import Connection

from jeopardy_api import auth, userdata
from jeopardy_api.db import SCHEMA
from jeopardy_api.main import app

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")

# CI sets REQUIRE_POSTGRES_TESTS so a missing database is a failure there rather
# than a silent skip — a suite that skips itself and reports green is worse than
# no suite. Locally the skip is the point: clue-only work needs no Postgres.
if os.environ.get("REQUIRE_POSTGRES_TESTS") and TEST_DATABASE_URL is None:
    raise RuntimeError(
        "REQUIRE_POSTGRES_TESTS is set but TEST_DATABASE_URL is not — "
        "the user-data tests would have been skipped silently."
    )

requires_postgres = pytest.mark.skipif(
    TEST_DATABASE_URL is None,
    reason="TEST_DATABASE_URL is not set (see docker-compose.yml for a local database)",
)


@pytest.fixture(scope="session")
def migrated_database() -> Iterator[str]:
    """Apply migrations once per session against TEST_DATABASE_URL."""
    if TEST_DATABASE_URL is None:
        pytest.skip("TEST_DATABASE_URL is not set")

    from alembic import command
    from alembic.config import Config

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    config = Config(os.path.join(root, "alembic.ini"))
    previous = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        command.upgrade(config, "head")
        yield TEST_DATABASE_URL
    finally:
        if previous is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous


@pytest.fixture
def conn(
    migrated_database: str, monkeypatch: pytest.MonkeyPatch
) -> Iterator[Connection[dict[str, Any]]]:
    """A connection with every table emptied first, so tests can't leak into
    each other through a shared database."""
    monkeypatch.setenv("DATABASE_URL", migrated_database)
    userdata.reset_pool()
    with userdata.connection() as connection:
        # Autocommit matters: API tests drive endpoints that open their *own*
        # pooled connection. Holding this one in an open transaction would make
        # the TRUNCATE's locks block those requests until the test timed out,
        # and would hide setup rows from them.
        connection.set_autocommit(True)
        connection.execute(
            "TRUNCATE game_categories, games, invites, users RESTART IDENTITY CASCADE"
        )
        yield connection
    userdata.reset_pool()


# --- clue database ---------------------------------------------------------

CLUES = [
    # (round, value, category, clue_text, correct_response, air_date)
    (1, 200, "PRESIDENTS", "He was the 16th U.S. president", "Abraham Lincoln", "2005-01-01"),
    (1, 400, "PRESIDENTS", "First U.S. president", "George Washington", "2005-01-01"),
    (1, 200, "SCIENCE", "Symbol Fe", "iron", "2005-01-01"),
    (2, 800, "OPERA", "Composer of Aida", "Verdi", "2005-01-01"),
    (
        3,
        None,
        "WORLD RIVERS",
        "River mentioned most often in the Bible",
        "the Jordan",
        "2001-01-01",
    ),
    (1, 100, "OLD TIMES", "A classic-era clue", "the answer", "1990-01-01"),
    (1, 200, "OLD TIMES", "Another classic-era clue", "the answer", "1990-01-01"),
]


def season_of(air_date: str) -> int:
    year, month = int(air_date[:4]), int(air_date[5:7])
    return year - 1983 if month >= 9 else year - 1984


@pytest.fixture
def clue_database(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A throwaway SQLite clue database, pointed at by JEOPARDY_DB_PATH."""
    db_file = tmp_path / "clues.db"
    conn = sqlite3.connect(db_file)
    conn.executescript(SCHEMA)
    for round_, value, category, clue_text, response, air_date in CLUES:
        conn.execute(
            """INSERT INTO clues
               (round, value, category, clue_text, correct_response, air_date, season,
                daily_double_value)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                round_,
                value,
                category,
                clue_text,
                response,
                air_date,
                season_of(air_date),
                # Mark the $400 PRESIDENTS clue as the episode's Daily Double.
                1000 if clue_text == "First U.S. president" else None,
            ),
        )
    conn.commit()
    conn.close()
    monkeypatch.setenv("JEOPARDY_DB_PATH", str(db_file))
    return db_file


# --- a fully wired API client ----------------------------------------------

TEST_REGION = "us-east-1"
TEST_USER_POOL_ID = "us-east-1_TESTPOOL"
TEST_CLIENT_ID = "test-client-id"


@pytest.fixture
def api(
    conn: Connection[dict[str, Any]],
    clue_database: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    """The real app against the test database, with only the JWKS lookup
    stubbed — tokens are genuinely signed and genuinely verified, so the
    invite gate is exercised rather than mocked past.
    """
    from .test_auth import resolve_key

    monkeypatch.setenv("COGNITO_REGION", TEST_REGION)
    monkeypatch.setenv("COGNITO_USER_POOL_ID", TEST_USER_POOL_ID)
    monkeypatch.setenv("COGNITO_CLIENT_ID", TEST_CLIENT_ID)
    monkeypatch.setattr(auth, "default_resolver", lambda config: resolve_key)
    with TestClient(app) as client:
        yield client
