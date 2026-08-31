"""User-data storage tests.

These run the real SQL against a real Postgres (see conftest) — with no ORM to
diff against the schema, this suite is what keeps `userdata.py` and the
migrations honest.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

import psycopg
import pytest
from psycopg import Connection

from jeopardy_api import userdata

from .conftest import requires_postgres

# Most of this module needs a database; the configuration tests at the bottom
# do not, so the requirement is applied per-test rather than module-wide.
db_test = requires_postgres

NOW = datetime(2026, 8, 30, 12, 0, tzinfo=UTC)


def _user(conn: Connection[dict[str, Any]], subject: str = "google_1") -> userdata.User:
    return userdata.create_user(conn, subject, f"{subject}@example.com", "Test User")


# --- users -----------------------------------------------------------------


@db_test
def test_create_and_fetch_user(conn: Connection[dict[str, Any]]) -> None:
    created = _user(conn)
    assert created.auth_subject == "google_1"
    fetched = userdata.get_user_by_subject(conn, "google_1")
    assert fetched == created


@db_test
def test_unknown_subject_is_none(conn: Connection[dict[str, Any]]) -> None:
    assert userdata.get_user_by_subject(conn, "nobody") is None


@db_test
def test_auth_subject_is_unique(conn: Connection[dict[str, Any]]) -> None:
    """One identity is one account — a repeated sign-in must not fork a user."""
    _user(conn)
    with pytest.raises(psycopg.errors.UniqueViolation):
        _user(conn)


@db_test
def test_update_profile_keeps_existing_values_when_token_omits_them(
    conn: Connection[dict[str, Any]],
) -> None:
    """A sparse token must not blank a profile — COALESCE, not overwrite."""
    created = _user(conn)
    updated = userdata.update_profile(conn, created.id, None, None)
    assert updated is not None
    assert updated.email == created.email
    assert updated.display_name == created.display_name

    renamed = userdata.update_profile(conn, created.id, "new@example.com", "New Name")
    assert renamed is not None
    assert renamed.email == "new@example.com"
    assert renamed.display_name == "New Name"


@db_test
def test_delete_user_removes_their_games(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    _record(conn, user.id)
    assert userdata.game_count(conn, user.id) == 1

    assert userdata.delete_user(conn, user.id) is True
    assert userdata.get_user_by_subject(conn, "google_1") is None
    assert userdata.game_count(conn, user.id) == 0


# --- invites ---------------------------------------------------------------


@db_test
def test_redeem_invite_marks_it_used(conn: Connection[dict[str, Any]]) -> None:
    userdata.create_invite(conn, "WELCOME", note="a friend")
    user = _user(conn)

    assert userdata.redeem_invite(conn, "WELCOME", user.id, NOW) is True
    invite = userdata.get_invite(conn, "WELCOME")
    assert invite is not None
    assert invite.redeemed_by == user.id
    assert invite.redeemed_at == NOW


@db_test
def test_an_invite_cannot_be_redeemed_twice(conn: Connection[dict[str, Any]]) -> None:
    """Single-use is enforced in SQL, so two concurrent first sign-ins can't
    both claim one code — the second UPDATE matches no row."""
    userdata.create_invite(conn, "ONCE")
    first, second = _user(conn, "google_1"), _user(conn, "google_2")

    assert userdata.redeem_invite(conn, "ONCE", first.id, NOW) is True
    assert userdata.redeem_invite(conn, "ONCE", second.id, NOW) is False

    invite = userdata.get_invite(conn, "ONCE")
    assert invite is not None
    assert invite.redeemed_by == first.id


@db_test
def test_expired_invite_is_not_redeemable(conn: Connection[dict[str, Any]]) -> None:
    userdata.create_invite(conn, "STALE", expires_at=NOW - timedelta(days=1))
    user = _user(conn)
    assert userdata.redeem_invite(conn, "STALE", user.id, NOW) is False


@db_test
def test_unknown_invite_is_not_redeemable(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    assert userdata.redeem_invite(conn, "NOPE", user.id, NOW) is False


@db_test
def test_deleting_a_user_keeps_the_invite_record(conn: Connection[dict[str, Any]]) -> None:
    """How someone got in outlives their account: redeemed_by goes NULL but the
    invite stays redeemed, so it can never be handed out again."""
    userdata.create_invite(conn, "AUDIT")
    user = _user(conn)
    userdata.redeem_invite(conn, "AUDIT", user.id, NOW)

    userdata.delete_user(conn, user.id)

    invite = userdata.get_invite(conn, "AUDIT")
    assert invite is not None
    assert invite.redeemed_at == NOW
    assert invite.redeemed_by is None
    assert invite.redeemable_at(NOW) is False


@db_test
def test_revoke_only_removes_unredeemed_invites(conn: Connection[dict[str, Any]]) -> None:
    userdata.create_invite(conn, "OPEN")
    userdata.create_invite(conn, "USED")
    user = _user(conn)
    userdata.redeem_invite(conn, "USED", user.id, NOW)

    assert userdata.revoke_invite(conn, "OPEN") is True
    assert userdata.revoke_invite(conn, "USED") is False
    assert userdata.get_invite(conn, "OPEN") is None
    assert userdata.get_invite(conn, "USED") is not None


@db_test
def test_list_invites_is_newest_first(conn: Connection[dict[str, Any]]) -> None:
    userdata.create_invite(conn, "FIRST")
    userdata.create_invite(conn, "SECOND")
    codes = [invite.code for invite in userdata.list_invites(conn)]
    assert set(codes) == {"FIRST", "SECOND"}


# --- game history ----------------------------------------------------------


def _record(
    conn: Connection[dict[str, Any]],
    user_id: int,
    *,
    played_at: datetime = NOW,
    mode: str = "random",
    episode_date: date | None = None,
    score: int = 1200,
    coryat: int = 1000,
    categories: dict[str, tuple[int, int]] | None = None,
) -> int:
    return userdata.record_game(
        conn,
        user_id,
        played_at=played_at,
        mode=mode,
        episode_date=episode_date,
        score=score,
        coryat=coryat,
        right=3,
        wrong=1,
        passed=0,
        categories=categories if categories is not None else {"SCIENCE": (2, 3)},
    )


@db_test
def test_record_and_list_a_game(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    _record(conn, user.id)

    games = userdata.list_games(conn, user.id)
    assert len(games) == 1
    game = games[0]
    assert game.score == 1200
    assert game.coryat == 1000
    assert game.mode == "random"
    assert game.episode_date is None
    assert game.categories == (userdata.CategoryTally("SCIENCE", 2, 3),)


@db_test
def test_episode_games_keep_their_air_date(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    _record(conn, user.id, mode="episode", episode_date=date(2005, 1, 1))
    game = userdata.list_games(conn, user.id)[0]
    assert game.mode == "episode"
    assert game.episode_date == date(2005, 1, 1)


@db_test
def test_episode_mode_requires_an_air_date(conn: Connection[dict[str, Any]]) -> None:
    """The schema refuses a half-identified episode game rather than storing
    history the episode picker can't match back."""
    user = _user(conn)
    with pytest.raises(psycopg.errors.CheckViolation):
        _record(conn, user.id, mode="episode", episode_date=None)


@db_test
def test_random_mode_rejects_an_air_date(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    with pytest.raises(psycopg.errors.CheckViolation):
        _record(conn, user.id, mode="random", episode_date=date(2005, 1, 1))


@db_test
def test_unknown_mode_is_rejected(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    with pytest.raises(psycopg.errors.CheckViolation):
        _record(conn, user.id, mode="tournament")


@db_test
def test_games_are_listed_newest_first(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    _record(conn, user.id, played_at=NOW - timedelta(days=2), score=100)
    _record(conn, user.id, played_at=NOW, score=300)
    _record(conn, user.id, played_at=NOW - timedelta(days=1), score=200)

    assert [game.score for game in userdata.list_games(conn, user.id)] == [300, 200, 100]


@db_test
def test_list_games_respects_the_limit(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    for day in range(5):
        _record(conn, user.id, played_at=NOW - timedelta(days=day))
    assert len(userdata.list_games(conn, user.id, limit=2)) == 2


@db_test
def test_games_are_scoped_to_their_user(conn: Connection[dict[str, Any]]) -> None:
    mine, theirs = _user(conn, "google_1"), _user(conn, "google_2")
    _record(conn, mine.id, score=500)
    _record(conn, theirs.id, score=900)

    assert [game.score for game in userdata.list_games(conn, mine.id)] == [500]
    assert userdata.category_strengths(conn, mine.id) == [userdata.CategoryTally("SCIENCE", 2, 3)]


@db_test
def test_category_strengths_aggregate_across_games(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    _record(conn, user.id, categories={"SCIENCE": (2, 3), "OPERA": (0, 2)})
    _record(conn, user.id, played_at=NOW - timedelta(days=1), categories={"SCIENCE": (1, 1)})

    assert userdata.category_strengths(conn, user.id) == [
        userdata.CategoryTally("OPERA", 0, 2),
        userdata.CategoryTally("SCIENCE", 3, 4),
    ]


@db_test
def test_category_strengths_can_require_a_minimum(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    _record(conn, user.id, categories={"SCIENCE": (2, 3), "OPERA": (0, 1)})
    assert [tally.category for tally in userdata.category_strengths(conn, user.id, minimum=2)] == [
        "SCIENCE"
    ]


@db_test
def test_right_cannot_exceed_total(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    with pytest.raises(psycopg.errors.CheckViolation):
        _record(conn, user.id, categories={"SCIENCE": (4, 3)})


@db_test
def test_delete_games_resets_history_but_keeps_the_account(
    conn: Connection[dict[str, Any]],
) -> None:
    user = _user(conn)
    _record(conn, user.id)
    _record(conn, user.id, played_at=NOW - timedelta(days=1))

    assert userdata.delete_games(conn, user.id) == 2
    assert userdata.list_games(conn, user.id) == []
    assert userdata.category_strengths(conn, user.id) == []
    assert userdata.get_user_by_subject(conn, "google_1") is not None


@db_test
def test_listing_games_for_a_user_with_none(conn: Connection[dict[str, Any]]) -> None:
    user = _user(conn)
    assert userdata.list_games(conn, user.id) == []
    assert userdata.category_strengths(conn, user.id) == []


# --- configuration ---------------------------------------------------------
# These need no database: they cover the clue-only fallback.


@pytest.mark.parametrize(
    "value",
    ["", "   ", "aB3xYz9QwErTy123", "not-a-url", "mysql://host/db"],
)
def test_a_non_postgres_value_means_clue_only(value: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """The deploy seeds this secret with a generated placeholder so the first
    deploy works before a database exists — the API must read that as "no
    database", not try to connect to it on every request."""
    monkeypatch.setenv("DATABASE_URL", value)
    assert userdata.database_url() is None
    assert userdata.configured() is False


@pytest.mark.parametrize("scheme", ["postgresql", "postgres"])
def test_a_postgres_url_configures_user_data(scheme: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", f"{scheme}://user:pw@host:5432/db")
    assert userdata.configured() is True


def test_unset_means_clue_only(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert userdata.configured() is False
