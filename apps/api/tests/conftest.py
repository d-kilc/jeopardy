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
from collections.abc import Iterator
from typing import Any

import pytest
from psycopg import Connection

from jeopardy_api import userdata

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
