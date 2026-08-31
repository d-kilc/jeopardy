"""Shared FastAPI dependencies for authentication and membership.

This app is **private** (ADR 0007): every route except the health check
requires a signed-in member. The gate lives here rather than in the frontend
because the frontend cannot enforce anything — `/api/board` is an HTTP
endpoint, and hiding a link does not stop a request.

Two distinct checks, in order:

1. *Authentication* — is this a genuine token from our pool? (`identity`)
2. *Membership* — has this person redeemed an invite? (`member`)

The second is the one that matters. Anyone with a Google account can obtain a
valid token from the pool; only an invite makes them a user.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import Depends, Header, HTTPException, status
from psycopg import Connection

from jeopardy_api import auth, userdata

UNAUTHENTICATED = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Not authenticated",
    headers={"WWW-Authenticate": "Bearer"},
)
NOT_A_MEMBER = HTTPException(
    status_code=status.HTTP_403_FORBIDDEN,
    detail="This account needs an invite",
)
ACCOUNTS_UNAVAILABLE = HTTPException(
    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
    detail="Accounts are not available",
)


def identity(authorization: Annotated[str | None, Header()] = None) -> auth.Identity:
    """Verify the bearer token and return who the caller is.

    Every rejection is the same opaque 401: telling a caller *why* a token
    failed tells an attacker which part of the forgery to fix.
    """
    config = auth.settings()
    if config is None or not userdata.configured():
        raise ACCOUNTS_UNAVAILABLE
    try:
        return auth.verify_token(
            auth.bearer_token(authorization),
            issuer=config.issuer,
            audience=config.client_id,
            resolve_key=auth.default_resolver(config),
        )
    except auth.InvalidToken as exc:
        raise UNAUTHENTICATED from exc


Caller = Annotated[auth.Identity, Depends(identity)]


def account_for(conn: Connection[dict[str, Any]], caller: auth.Identity) -> userdata.User:
    """The caller's account, or 403 if they have never redeemed an invite."""
    user = userdata.get_user_by_subject(conn, caller.subject)
    if user is None:
        raise NOT_A_MEMBER
    return user


def member(caller: Caller) -> auth.Identity:
    """Require a verified token *and* an account. This is the app's front door.

    Kept separate from `identity` because invite redemption needs a caller who
    is authenticated but deliberately not yet a member.
    """
    with userdata.connection() as conn:
        account_for(conn, caller)
    return caller


Member = Annotated[auth.Identity, Depends(member)]
