"""Account, invite, and game-history endpoints (ADRs 0004, 0005).

Everything here needs both a verified identity and a database. When either is
unconfigured the routes answer 503 rather than 500 — a half-provisioned
deployment should say "accounts aren't available" while continuing to serve
clues, which is the posture `auth.configured()` and `userdata.configured()`
already take.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, status
from psycopg import Connection

from jeopardy_api import auth, userdata
from jeopardy_api.schemas import (
    AccountResponse,
    CategoryStrengthResponse,
    GameHistoryResponse,
    RecordedGameResponse,
    RecordGameRequest,
    RedeemInviteRequest,
)

router = APIRouter(prefix="/api", tags=["account"])

UNAUTHENTICATED = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Not authenticated",
    headers={"WWW-Authenticate": "Bearer"},
)


def identity(authorization: Annotated[str | None, Header()] = None) -> auth.Identity:
    """Verify the bearer token and return who the caller is.

    Every rejection is the same 401 with no detail: telling a caller *why* a
    token failed tells an attacker which part of the forgery to fix.
    """
    config = auth.settings()
    if config is None or not userdata.configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Accounts are not available",
        )
    try:
        token = auth.bearer_token(authorization)
        return auth.verify_token(
            token,
            issuer=config.issuer,
            audience=config.client_id,
            resolve_key=auth.default_resolver(config),
        )
    except auth.InvalidToken as exc:
        raise UNAUTHENTICATED from exc


Caller = Annotated[auth.Identity, Depends(identity)]


def _account(conn: Connection[dict[str, Any]], caller: auth.Identity) -> userdata.User:
    """The caller's account, or 403 if they have never redeemed an invite.

    Holding a valid token is not membership: anyone with a Google account can
    obtain one from the pool. The invite is what makes them a user, so an
    account row is the authorization check (ADR 0005).
    """
    user = userdata.get_user_by_subject(conn, caller.subject)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account needs an invite",
        )
    return user


@router.get("/me")
def get_me(caller: Caller) -> AccountResponse:
    """The signed-in account. 403 until an invite is redeemed."""
    with userdata.connection() as conn:
        user = _account(conn, caller)
        # The identity provider owns email and name, so refresh them on read:
        # a Google profile change should not need a separate sync.
        refreshed = userdata.update_profile(conn, user.id, caller.email, caller.name) or user
        return _account_response(refreshed, userdata.game_count(conn, refreshed.id))


@router.post("/account", status_code=status.HTTP_201_CREATED)
def redeem_invite(body: RedeemInviteRequest, caller: Caller) -> AccountResponse:
    """Redeem an invite to create the account. This is registration.

    Idempotent for an existing account: signing in twice is not an error and
    must not consume a second invite.
    """
    with userdata.connection() as conn:
        existing = userdata.get_user_by_subject(conn, caller.subject)
        if existing is not None:
            return _account_response(existing, userdata.game_count(conn, existing.id))

        # Create first, then redeem: redemption records who redeemed it, and
        # the UPDATE's guards are what make the code single-use, so a race
        # leaves an accountless user rather than two users sharing one invite.
        user = userdata.create_user(conn, caller.subject, caller.email, caller.name)
        if not userdata.redeem_invite(conn, body.code.strip(), user.id, datetime.now(UTC)):
            # Undo the user we just created, then refuse. Without this a failed
            # redemption would leave an account that bypasses the invite gate.
            userdata.delete_user(conn, user.id)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="That invite is not valid",
            )
        return _account_response(user, 0)


@router.get("/games")
def list_games(caller: Caller, limit: int = 200) -> list[GameHistoryResponse]:
    with userdata.connection() as conn:
        user = _account(conn, caller)
        return [
            _game_response(game)
            for game in userdata.list_games(conn, user.id, limit=max(1, min(limit, 500)))
        ]


@router.post("/games", status_code=status.HTTP_201_CREATED)
def record_game(body: RecordGameRequest, caller: Caller) -> RecordedGameResponse:
    with userdata.connection() as conn:
        user = _account(conn, caller)
        game_id = userdata.record_game(
            conn,
            user.id,
            played_at=body.played_at or datetime.now(UTC),
            mode=body.mode,
            episode_date=body.episode_date,
            score=body.score,
            coryat=body.coryat,
            right=body.right,
            wrong=body.wrong,
            passed=body.passed,
            categories={
                name: (tally.right, tally.total) for name, tally in body.categories.items()
            },
        )
        return RecordedGameResponse(id=game_id)


@router.get("/stats")
def get_stats(caller: Caller) -> list[CategoryStrengthResponse]:
    """Per-category strength across every stored game."""
    with userdata.connection() as conn:
        user = _account(conn, caller)
        return [
            CategoryStrengthResponse(category=t.category, right=t.right, total=t.total)
            for t in userdata.category_strengths(conn, user.id)
        ]


@router.delete("/games", status_code=status.HTTP_204_NO_CONTENT)
def reset_history(caller: Caller) -> None:
    """Irreversible; the client confirms before calling this."""
    with userdata.connection() as conn:
        user = _account(conn, caller)
        userdata.delete_games(conn, user.id)


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(caller: Caller) -> None:
    """Delete the account and its history. The redeemed invite survives with a
    NULL redeemer, so it can never be handed out again."""
    with userdata.connection() as conn:
        user = _account(conn, caller)
        userdata.delete_user(conn, user.id)


def _account_response(user: userdata.User, game_count: int) -> AccountResponse:
    return AccountResponse(
        email=user.email,
        display_name=user.display_name,
        created_at=user.created_at,
        game_count=game_count,
    )


def _game_response(game: userdata.Game) -> GameHistoryResponse:
    return GameHistoryResponse(
        id=game.id,
        played_at=game.played_at,
        mode=game.mode,
        episode_date=game.episode_date,
        score=game.score,
        coryat=game.coryat,
        right=game.right,
        wrong=game.wrong,
        passed=game.passed,
        categories={
            tally.category: CategoryStrengthResponse(
                category=tally.category, right=tally.right, total=tally.total
            )
            for tally in game.categories
        },
    )
