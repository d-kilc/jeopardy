"""Token verification tests.

These sign real tokens with a locally generated RSA key and run them through
the same `verify_token` production uses — only the key source is swapped, so
the signature check, claim validation, and algorithm pinning are all genuinely
exercised. No network, no Cognito.

Several tests here are attacks rather than mistakes: `alg: none` and HS256
confusion both produce tokens that verify happily against a permissive
implementation.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from jeopardy_api import auth

REGION = "us-east-1"
USER_POOL_ID = "us-east-1_TESTPOOL"
CLIENT_ID = "test-client-id"
ISSUER = auth.issuer_url(REGION, USER_POOL_ID)

_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PRIVATE_PEM = _key.private_bytes(
    encoding=serialization.Encoding.PEM,
    format=serialization.PrivateFormat.PKCS8,
    encryption_algorithm=serialization.NoEncryption(),
).decode()
PUBLIC_PEM = (
    _key.public_key()
    .public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    .decode()
)


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def resolve_key(token: str) -> Any:
    """Stand-in for the JWKS lookup: this test suite has exactly one key."""
    return PUBLIC_PEM


def make_token(
    *,
    subject: str = "google_115582",
    email: str | None = "player@example.com",
    name: str | None = "A Player",
    issuer: str = ISSUER,
    audience: str = CLIENT_ID,
    token_use: str = "id",
    expires_in: timedelta = timedelta(hours=1),
    key: str = PRIVATE_PEM,
    algorithm: str = "RS256",
    omit: tuple[str, ...] = (),
) -> str:
    now = datetime.now(UTC)
    claims: dict[str, Any] = {
        "sub": subject,
        "iss": issuer,
        "aud": audience,
        "token_use": token_use,
        "iat": now,
        "exp": now + expires_in,
        "email": email,
        "name": name,
    }
    for claim in omit:
        claims.pop(claim, None)
    return jwt.encode(claims, key, algorithm=algorithm)


def verify(token: str) -> auth.Identity:
    return auth.verify_token(token, issuer=ISSUER, audience=CLIENT_ID, resolve_key=resolve_key)


# --- the happy path --------------------------------------------------------


def test_a_valid_token_yields_the_identity() -> None:
    identity = verify(make_token())
    assert identity.subject == "google_115582"
    assert identity.email == "player@example.com"
    assert identity.name == "A Player"


def test_email_and_name_are_optional() -> None:
    """A token without them is still a valid identity — the subject is what
    identifies the account, and Google may not release a name."""
    identity = verify(make_token(omit=("email", "name")))
    assert identity.subject == "google_115582"
    assert identity.email is None
    assert identity.name is None


def test_blank_email_reads_as_absent() -> None:
    assert verify(make_token(email="")).email is None


# --- attacks ---------------------------------------------------------------


def test_an_unsigned_token_is_rejected() -> None:
    """`alg: none` — the classic. An implementation that doesn't pin
    algorithms accepts this and trusts entirely attacker-authored claims."""
    forged = jwt.encode(
        {
            "sub": "attacker",
            "iss": ISSUER,
            "aud": CLIENT_ID,
            "token_use": "id",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(hours=1),
        },
        key="",
        algorithm="none",
    )
    with pytest.raises(auth.InvalidToken):
        verify(forged)


def test_a_token_signed_with_the_public_key_as_hmac_is_rejected() -> None:
    """Algorithm confusion: the public key is, by definition, public. If the
    verifier accepts HS256, an attacker signs with that public key as the HMAC
    secret and the signature checks out.

    Assembled by hand rather than with jwt.encode, which refuses to use a PEM
    as an HMAC secret — that guard protects signers, and an attacker isn't
    using our library. Going around it is the point: this must fail in
    verification, not in construction.
    """
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    now = int(datetime.now(UTC).timestamp())
    payload = _b64url(
        json.dumps(
            {
                "sub": "attacker",
                "iss": ISSUER,
                "aud": CLIENT_ID,
                "token_use": "id",
                "iat": now,
                "exp": now + 3600,
            }
        ).encode()
    )
    signing_input = f"{header}.{payload}".encode()
    signature = _b64url(hmac.new(PUBLIC_PEM.encode(), signing_input, hashlib.sha256).digest())
    with pytest.raises(auth.InvalidToken):
        verify(f"{header}.{payload}.{signature}")


def test_a_token_signed_by_a_different_key_is_rejected() -> None:
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    other_pem = other.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    with pytest.raises(auth.InvalidToken):
        verify(make_token(key=other_pem))


def test_a_tampered_payload_is_rejected() -> None:
    header, _payload, signature = make_token().split(".")
    other_payload = make_token(subject="attacker").split(".")[1]
    with pytest.raises(auth.InvalidToken):
        verify(f"{header}.{other_payload}.{signature}")


# --- claim validation ------------------------------------------------------


def test_an_expired_token_is_rejected() -> None:
    with pytest.raises(auth.InvalidToken):
        verify(make_token(expires_in=timedelta(minutes=-5)))


def test_a_token_from_another_pool_is_rejected() -> None:
    """Same algorithm, same shape, different issuer — this is what stops a
    token minted by any other Cognito pool from working here."""
    with pytest.raises(auth.InvalidToken):
        verify(make_token(issuer=auth.issuer_url(REGION, "us-east-1_OTHERPOOL")))


def test_a_token_for_another_client_is_rejected() -> None:
    with pytest.raises(auth.InvalidToken):
        verify(make_token(audience="some-other-client"))


def test_an_access_token_is_rejected() -> None:
    """An access token from our own pool is signed by the same keys and passes
    every other check, so token_use is the only thing separating them."""
    with pytest.raises(auth.InvalidToken):
        verify(make_token(token_use="access"))


@pytest.mark.parametrize("claim", ["exp", "iat", "iss", "aud", "sub"])
def test_required_claims_must_be_present(claim: str) -> None:
    with pytest.raises(auth.InvalidToken):
        verify(make_token(omit=(claim,)))


def test_garbage_is_rejected() -> None:
    for value in ["", "not-a-token", "a.b.c"]:
        with pytest.raises(auth.InvalidToken):
            verify(value)


# --- the Authorization header ----------------------------------------------


def test_bearer_token_is_extracted() -> None:
    assert auth.bearer_token("Bearer abc.def.ghi") == "abc.def.ghi"


def test_the_bearer_scheme_is_case_insensitive() -> None:
    """RFC 7235 says the scheme is case-insensitive and clients differ."""
    assert auth.bearer_token("bearer abc") == "abc"
    assert auth.bearer_token("BEARER abc") == "abc"


@pytest.mark.parametrize(
    "header", [None, "", "abc.def", "Basic dXNlcjpwdw==", "Bearer", "Bearer   "]
)
def test_malformed_authorization_headers_are_rejected(header: str | None) -> None:
    with pytest.raises(auth.InvalidToken):
        auth.bearer_token(header)


# --- configuration ---------------------------------------------------------


def test_settings_come_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("COGNITO_REGION", REGION)
    monkeypatch.setenv("COGNITO_USER_POOL_ID", USER_POOL_ID)
    monkeypatch.setenv("COGNITO_CLIENT_ID", CLIENT_ID)
    config = auth.settings()
    assert config is not None
    assert config.issuer == ISSUER
    assert config.jwks_uri == f"{ISSUER}/.well-known/jwks.json"


@pytest.mark.parametrize("missing", ["COGNITO_REGION", "COGNITO_USER_POOL_ID", "COGNITO_CLIENT_ID"])
def test_partial_configuration_means_accounts_are_unavailable(
    missing: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A half-provisioned deployment should serve clues, not fail every
    request — the same posture userdata takes without a database."""
    monkeypatch.setenv("COGNITO_REGION", REGION)
    monkeypatch.setenv("COGNITO_USER_POOL_ID", USER_POOL_ID)
    monkeypatch.setenv("COGNITO_CLIENT_ID", CLIENT_ID)
    monkeypatch.delenv(missing)
    assert auth.configured() is False
