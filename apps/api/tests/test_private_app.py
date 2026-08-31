"""The app is private (ADR 0007).

Invite-only registration is worthless as a gate if the game is playable
without signing in, so these tests exercise the *real* dependency — no
overrides — and assert that an anonymous caller cannot reach anything except
the health check.

The frontend also hides these routes, but that is convenience, not security:
`/api/board` is an HTTP endpoint and hiding a link does not stop a request.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from psycopg import Connection

from jeopardy_api import userdata

from .conftest import requires_postgres
from .test_account_api import GAME, bearer, invited, join

pytestmark = requires_postgres

# Every clue route. If a new one is added without the router dependency, the
# parametrised test below is what should fail.
GAME_ROUTES = [
    ("GET", "/api/board?round=1"),
    ("GET", "/api/board?round=1&date=2005-01-01"),
    ("GET", "/api/final"),
    ("GET", "/api/seasons"),
    ("GET", "/api/episodes?season=21"),
    ("POST", "/api/check-answer"),
]
ACCOUNT_ROUTES = [
    ("GET", "/api/me"),
    ("GET", "/api/games"),
    ("POST", "/api/games"),
    ("GET", "/api/stats"),
    ("DELETE", "/api/games"),
    ("DELETE", "/api/account"),
]


@pytest.fixture
def anonymous(api: TestClient) -> TestClient:
    """The `api` fixture already points at the test database and stubs the
    JWKS lookup; this just names the intent of using it without a token."""
    return api


@pytest.mark.parametrize(("method", "path"), GAME_ROUTES + ACCOUNT_ROUTES)
def test_anonymous_callers_are_refused(anonymous: TestClient, method: str, path: str) -> None:
    response = anonymous.request(method, path, json={})
    assert response.status_code == 401, f"{method} {path} was reachable anonymously"


@pytest.mark.parametrize(("method", "path"), GAME_ROUTES)
def test_the_game_needs_an_invite_not_just_a_google_account(
    api: TestClient, method: str, path: str
) -> None:
    """The point of the whole feature: anyone can get a valid token from the
    pool by signing in with Google, so a token alone must not let them play."""
    response = api.request(method, path, json={}, headers=bearer())
    assert response.status_code == 403, f"{method} {path} was playable without an invite"


def test_a_member_can_play(api: TestClient, conn: Connection[dict[str, Any]]) -> None:
    invited(conn)
    join(api)
    assert api.get("/api/board?round=1", headers=bearer()).status_code == 200
    assert api.get("/api/seasons", headers=bearer()).status_code == 200


def test_health_stays_open(anonymous: TestClient) -> None:
    """App Runner's container health check and the Route53 probe are
    unauthenticated; gating this would take the service down."""
    assert anonymous.get("/api/health").status_code == 200


def test_redeeming_an_invite_is_reachable_without_membership(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    """The one authenticated-but-not-yet-member route — it is how you become
    one, so it must not sit behind the membership gate."""
    invited(conn)
    assert api.post("/api/account", json={"code": "WELCOME"}, headers=bearer()).status_code == 201


def test_losing_membership_ends_access(api: TestClient, conn: Connection[dict[str, Any]]) -> None:
    """Deleting an account must actually revoke play access, not just history."""
    invited(conn)
    join(api)
    assert api.get("/api/board?round=1", headers=bearer()).status_code == 200

    user = userdata.get_user_by_subject(conn, "google_115582")
    assert user is not None
    userdata.delete_user(conn, user.id)
    assert api.get("/api/board?round=1", headers=bearer()).status_code == 403


def test_recording_a_game_still_works_for_members(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    invited(conn)
    join(api)
    assert api.post("/api/games", json=GAME, headers=bearer()).status_code == 201
