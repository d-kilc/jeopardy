"""Account endpoint tests: real Postgres, real token verification.

The only thing stubbed is the JWKS lookup — tokens are genuinely signed and
genuinely verified, so authorization is exercised end to end rather than
mocked past. That matters most for the negative cases: a forged token and an
uninvited-but-validly-signed token must both be refused by the real code path.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from psycopg import Connection

from jeopardy_api import auth, userdata
from jeopardy_api.main import app

from .conftest import requires_postgres
from .test_auth import CLIENT_ID, REGION, USER_POOL_ID, make_token, resolve_key

pytestmark = requires_postgres

NOW = datetime(2026, 8, 30, 12, 0, tzinfo=UTC)
SUBJECT = "google_115582"


@pytest.fixture
def api(conn: Connection[dict[str, Any]], monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """A client wired to the test database, with the pool's public key stubbed
    in place of a JWKS fetch. Verification itself is untouched."""
    monkeypatch.setenv("COGNITO_REGION", REGION)
    monkeypatch.setenv("COGNITO_USER_POOL_ID", USER_POOL_ID)
    monkeypatch.setenv("COGNITO_CLIENT_ID", CLIENT_ID)
    monkeypatch.setattr(auth, "default_resolver", lambda config: resolve_key)
    with TestClient(app) as client:
        yield client


def bearer(**kwargs: Any) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(**kwargs)}"}


def invited(conn: Connection[dict[str, Any]], code: str = "WELCOME") -> None:
    userdata.create_invite(conn, code)


def join(api: TestClient, code: str = "WELCOME", **kwargs: Any) -> None:
    response = api.post("/api/account", json={"code": code}, headers=bearer(**kwargs))
    assert response.status_code == 201, response.text


# --- authentication --------------------------------------------------------


def test_an_unauthenticated_request_is_refused(api: TestClient) -> None:
    assert api.get("/api/me").status_code == 401


def test_a_forged_token_is_refused(api: TestClient) -> None:
    """The endpoint runs the same verification the unit tests attack."""
    forged = make_token(issuer=auth.issuer_url(REGION, "us-east-1_OTHERPOOL"))
    assert api.get("/api/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_an_expired_token_is_refused(api: TestClient) -> None:
    headers = bearer(expires_in=timedelta(minutes=-1))
    assert api.get("/api/me", headers=headers).status_code == 401


def test_rejections_do_not_explain_themselves(api: TestClient) -> None:
    """Saying which check failed tells an attacker what to fix next."""
    expired = api.get("/api/me", headers=bearer(expires_in=timedelta(minutes=-1)))
    wrong_audience = api.get("/api/me", headers=bearer(audience="another-client"))
    assert expired.json() == wrong_audience.json()


# --- the invite gate -------------------------------------------------------


def test_a_valid_token_without_an_invite_is_not_an_account(api: TestClient) -> None:
    """The gate that matters: anyone with a Google account can get a valid
    token from the pool, so a token alone must not be membership."""
    response = api.get("/api/me", headers=bearer())
    assert response.status_code == 403


def test_redeeming_an_invite_creates_the_account(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    invited(conn)
    response = api.post("/api/account", json={"code": "WELCOME"}, headers=bearer())
    assert response.status_code == 201
    assert response.json()["email"] == "player@example.com"
    assert api.get("/api/me", headers=bearer()).status_code == 200


def test_an_unknown_invite_is_refused_and_creates_nothing(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    """A failed redemption must not leave an account behind — that account
    would have bypassed the invite gate entirely."""
    assert api.post("/api/account", json={"code": "NOPE"}, headers=bearer()).status_code == 403
    assert userdata.get_user_by_subject(conn, SUBJECT) is None
    assert api.get("/api/me", headers=bearer()).status_code == 403


def test_an_invite_cannot_admit_two_people(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    invited(conn)
    join(api)
    second = api.post(
        "/api/account", json={"code": "WELCOME"}, headers=bearer(subject="google_other")
    )
    assert second.status_code == 403
    assert userdata.get_user_by_subject(conn, "google_other") is None


def test_signing_up_twice_is_idempotent(api: TestClient, conn: Connection[dict[str, Any]]) -> None:
    """Signing in again must not burn a second invite or fail."""
    invited(conn)
    invited(conn, "SPARE")
    join(api)
    again = api.post("/api/account", json={"code": "SPARE"}, headers=bearer())
    assert again.status_code == 201
    spare = userdata.get_invite(conn, "SPARE")
    assert spare is not None and spare.redeemed_at is None


def test_an_expired_invite_is_refused(api: TestClient, conn: Connection[dict[str, Any]]) -> None:
    userdata.create_invite(conn, "STALE", expires_at=datetime.now(UTC) - timedelta(days=1))
    assert api.post("/api/account", json={"code": "STALE"}, headers=bearer()).status_code == 403


# --- profile ---------------------------------------------------------------


def test_me_refreshes_the_profile_from_the_token(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    """Google owns email and name, so a changed profile should land without a
    separate sync step."""
    invited(conn)
    join(api)
    response = api.get("/api/me", headers=bearer(email="new@example.com", name="New Name"))
    assert response.json()["email"] == "new@example.com"
    assert response.json()["display_name"] == "New Name"


def test_the_auth_subject_is_never_returned(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    invited(conn)
    join(api)
    assert SUBJECT not in api.get("/api/me", headers=bearer()).text


# --- game history ----------------------------------------------------------

GAME = {
    "mode": "random",
    "score": 1200,
    "coryat": 1000,
    "right": 3,
    "wrong": 1,
    "passed": 0,
    "categories": {"SCIENCE": {"right": 2, "total": 3}},
}


def test_record_and_list_a_game(api: TestClient, conn: Connection[dict[str, Any]]) -> None:
    invited(conn)
    join(api)
    assert api.post("/api/games", json=GAME, headers=bearer()).status_code == 201

    games = api.get("/api/games", headers=bearer()).json()
    assert len(games) == 1
    assert games[0]["score"] == 1200
    assert games[0]["categories"]["SCIENCE"] == {"category": "SCIENCE", "right": 2, "total": 3}


def test_history_is_private_to_its_owner(api: TestClient, conn: Connection[dict[str, Any]]) -> None:
    """The one that would matter most if it broke."""
    invited(conn, "MINE")
    invited(conn, "THEIRS")
    join(api, "MINE")
    api.post("/api/games", json=GAME, headers=bearer())

    other = bearer(subject="google_other", email="other@example.com")
    api.post("/api/account", json={"code": "THEIRS"}, headers=other)
    assert api.get("/api/games", headers=other).json() == []


def test_an_episode_game_without_a_date_is_rejected(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    """Caught by the schema as a 422, rather than reaching the database and
    surfacing its CHECK constraint as a 500."""
    invited(conn)
    join(api)
    response = api.post("/api/games", json={**GAME, "mode": "episode"}, headers=bearer())
    assert response.status_code == 422


def test_a_random_game_with_a_date_is_rejected(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    invited(conn)
    join(api)
    body = {**GAME, "episode_date": "2005-01-01"}
    assert api.post("/api/games", json=body, headers=bearer()).status_code == 422


def test_more_right_than_total_is_rejected(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    invited(conn)
    join(api)
    body = {**GAME, "categories": {"SCIENCE": {"right": 5, "total": 3}}}
    assert api.post("/api/games", json=body, headers=bearer()).status_code == 422


def test_imported_history_keeps_its_original_timestamp(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    """The local→account import replays old games; they must not all land as
    played today."""
    invited(conn)
    join(api)
    body = {**GAME, "played_at": "2026-01-15T10:00:00Z"}
    assert api.post("/api/games", json=body, headers=bearer()).status_code == 201
    assert api.get("/api/games", headers=bearer()).json()[0]["played_at"].startswith("2026-01-15")


def test_stats_aggregate_across_games(api: TestClient, conn: Connection[dict[str, Any]]) -> None:
    invited(conn)
    join(api)
    api.post("/api/games", json=GAME, headers=bearer())
    api.post(
        "/api/games",
        json={**GAME, "categories": {"SCIENCE": {"right": 1, "total": 1}}},
        headers=bearer(),
    )
    assert api.get("/api/stats", headers=bearer()).json() == [
        {"category": "SCIENCE", "right": 3, "total": 4}
    ]


def test_resetting_history_keeps_the_account(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    invited(conn)
    join(api)
    api.post("/api/games", json=GAME, headers=bearer())
    assert api.delete("/api/games", headers=bearer()).status_code == 204
    assert api.get("/api/games", headers=bearer()).json() == []
    assert api.get("/api/me", headers=bearer()).status_code == 200


def test_deleting_the_account_leaves_the_invite_spent(
    api: TestClient, conn: Connection[dict[str, Any]]
) -> None:
    """Otherwise a user could delete their account to free up the invite."""
    invited(conn)
    join(api)
    assert api.delete("/api/account", headers=bearer()).status_code == 204
    assert api.get("/api/me", headers=bearer()).status_code == 403

    invite = userdata.get_invite(conn, "WELCOME")
    assert invite is not None and invite.redeemed_at is not None
    assert api.post("/api/account", json={"code": "WELCOME"}, headers=bearer()).status_code == 403


# --- degraded configuration ------------------------------------------------


def test_accounts_report_unavailable_when_unconfigured(
    api: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A half-provisioned deployment should say so, and keep serving clues."""
    monkeypatch.delenv("COGNITO_USER_POOL_ID")
    assert api.get("/api/me", headers=bearer()).status_code == 503
    assert api.get("/api/health").status_code == 200
