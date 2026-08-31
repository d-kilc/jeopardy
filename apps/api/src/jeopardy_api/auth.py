"""Token verification for Cognito-issued identities (ADR 0005).

Cognito authenticates (federating to Google); this module is the API's half of
that contract: given a bearer token, decide whether it is genuine and whose it
is. It never talks to Cognito to answer a request — verification is a local
signature check against the pool's published keys.

**Why ID tokens, not access tokens.** ADR 0005 said access tokens. Cognito's
access token carries no email or name, so the first sign-in would need a second
call to /userInfo just to create a user row. The ID token carries both and is
signed by the same keys with the same guarantees, and API and client are one
trust domain here. Accepting ID tokens is the simpler correct choice; the
verification below is strict about `token_use` so an access token is rejected
rather than silently accepted as something it is not.

The JWKS source is injectable so tests exercise the real verification path
against a locally generated key — no network, no Cognito.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any, Protocol

import jwt
from jwt import PyJWKClient

# Cognito signs with RS256. Pinning it is not a formality: leaving the
# algorithm open invites `alg: none` and the HS256 confusion attack, where a
# token is signed with the *public* key as an HMAC secret and verifies.
ALLOWED_ALGORITHMS = ["RS256"]


class InvalidToken(Exception):
    """The token is missing, malformed, expired, or not ours."""


@dataclass(frozen=True)
class Identity:
    """Who a verified token says the caller is.

    `subject` is Cognito's `sub` — stable for the life of the account and the
    key `users.auth_subject` stores (never the email, which can change).
    """

    subject: str
    email: str | None
    name: str | None


class SigningKeyResolver(Protocol):
    """Resolves the key a token was signed with, from its `kid` header."""

    def __call__(self, token: str) -> Any: ...


def issuer_url(region: str, user_pool_id: str) -> str:
    return f"https://cognito-idp.{region}.amazonaws.com/{user_pool_id}"


def jwks_url(region: str, user_pool_id: str) -> str:
    return f"{issuer_url(region, user_pool_id)}/.well-known/jwks.json"


def verify_token(
    token: str,
    *,
    issuer: str,
    audience: str,
    resolve_key: SigningKeyResolver,
) -> Identity:
    """Verify a Cognito ID token and return who it belongs to.

    Raises InvalidToken for anything that fails — callers should not need to
    distinguish why, and saying why to a client is an information leak.
    """
    if not token:
        raise InvalidToken("no token supplied")

    try:
        signing_key = resolve_key(token)
    except Exception as exc:  # PyJWKClient raises several unrelated types
        raise InvalidToken("could not resolve the signing key") from exc

    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            signing_key,
            algorithms=ALLOWED_ALGORITHMS,
            issuer=issuer,
            audience=audience,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.InvalidTokenError as exc:
        # Covers expiry, bad signature, wrong issuer/audience, and disallowed
        # algorithms — all "not a token we accept", with no detail leaked.
        raise InvalidToken("token failed verification") from exc

    # An access token from the same pool is signed by the same keys and would
    # otherwise pass every check above, so this is the guard that keeps the two
    # apart. Cognito sets token_use to "id" or "access".
    if claims.get("token_use") != "id":
        raise InvalidToken("not an ID token")

    subject = claims.get("sub")
    if not isinstance(subject, str) or not subject:
        raise InvalidToken("token has no subject")

    return Identity(
        subject=subject,
        email=_optional_str(claims.get("email")),
        name=_optional_str(claims.get("name")),
    )


def _optional_str(value: object) -> str | None:
    return value if isinstance(value, str) and value else None


# --- configuration ---------------------------------------------------------


@dataclass(frozen=True)
class AuthSettings:
    region: str
    user_pool_id: str
    client_id: str

    @property
    def issuer(self) -> str:
        return issuer_url(self.region, self.user_pool_id)

    @property
    def jwks_uri(self) -> str:
        return jwks_url(self.region, self.user_pool_id)


def settings() -> AuthSettings | None:
    """Auth configuration from the environment, or None when unconfigured.

    Unconfigured means accounts are unavailable and the API serves clues only —
    the same posture `userdata.configured()` takes, so a half-provisioned
    deployment degrades instead of failing every request.
    """
    region = os.environ.get("COGNITO_REGION", "").strip()
    user_pool_id = os.environ.get("COGNITO_USER_POOL_ID", "").strip()
    client_id = os.environ.get("COGNITO_CLIENT_ID", "").strip()
    if not (region and user_pool_id and client_id):
        return None
    return AuthSettings(region=region, user_pool_id=user_pool_id, client_id=client_id)


def configured() -> bool:
    return settings() is not None


_jwks_client: PyJWKClient | None = None
_jwks_uri: str | None = None


def default_resolver(config: AuthSettings) -> SigningKeyResolver:
    """A JWKS-backed key resolver, cached across requests.

    PyJWKClient caches the fetched key set, so steady-state verification makes
    no network call; a rotated key triggers one refetch.
    """
    global _jwks_client, _jwks_uri
    if _jwks_client is None or _jwks_uri != config.jwks_uri:
        _jwks_client = PyJWKClient(config.jwks_uri, cache_keys=True)
        _jwks_uri = config.jwks_uri
    client = _jwks_client

    def resolve(token: str) -> Any:
        return client.get_signing_key_from_jwt(token).key

    return resolve


def reset_jwks_cache() -> None:
    """Drop the cached JWKS client. For tests, which repoint configuration."""
    global _jwks_client, _jwks_uri
    _jwks_client = None
    _jwks_uri = None


def bearer_token(header_value: str | None) -> str:
    """Pull the token out of an Authorization header.

    The scheme match is case-insensitive because RFC 7235 says it is, and
    clients differ.
    """
    if not header_value:
        raise InvalidToken("no Authorization header")
    parts = header_value.split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise InvalidToken("malformed Authorization header")
    return parts[1].strip()
