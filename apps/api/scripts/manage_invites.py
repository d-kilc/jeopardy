"""Issue, list, and revoke invites.

The app is invite-only (ADR 0007), so this is how anyone gets in. Run against
the production database from your machine — there is deliberately no admin API
for it: invites are rare, and an admin endpoint is an attack surface that would
need its own authorization model to protect a handful of rows.

    DATABASE_URL='postgresql://...?sslmode=require' uv run python scripts/manage_invites.py list
    ... scripts/manage_invites.py issue --note "for Alex"
    ... scripts/manage_invites.py revoke ABC123
"""

from __future__ import annotations

import argparse
import secrets
import sys
from datetime import UTC, datetime, timedelta

from jeopardy_api import userdata

# Unambiguous alphabet: no O/0, I/1/L. These get typed by hand, often from a
# screenshot or a text message.
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 8


def generate_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


def issue(note: str | None, expires_in_days: int | None) -> int:
    expires_at = datetime.now(UTC) + timedelta(days=expires_in_days) if expires_in_days else None
    with userdata.connection() as conn:
        invite = userdata.create_invite(conn, generate_code(), note=note, expires_at=expires_at)
    print(f"Invite code: {invite.code}")
    if invite.expires_at:
        print(f"Expires:     {invite.expires_at:%Y-%m-%d %H:%M UTC}")
    print(f"Share:       https://d10klp8tisxm5n.cloudfront.net/join?code={invite.code}")
    return 0


def show(only_open: bool) -> int:
    with userdata.connection() as conn:
        invites = userdata.list_invites(conn)
    now = datetime.now(UTC)
    rows = [i for i in invites if i.redeemable_at(now)] if only_open else invites
    if not rows:
        print("No invites." if not only_open else "No unredeemed invites.")
        return 0
    for invite in rows:
        if invite.redeemed_at:
            state = f"redeemed {invite.redeemed_at:%Y-%m-%d}"
        elif not invite.redeemable_at(now):
            state = "expired"
        else:
            state = "open"
        print(f"{invite.code:<10} {state:<20} {invite.note or ''}")
    return 0


def revoke(code: str) -> int:
    with userdata.connection() as conn:
        if userdata.revoke_invite(conn, code):
            print(f"Revoked {code}.")
            return 0
    # Redeemed invites are deliberately not revocable: the row is the record of
    # how someone got in, and deleting it would let the code be reissued.
    print(f"Could not revoke {code} — unknown, or already redeemed.", file=sys.stderr)
    return 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    issue_cmd = commands.add_parser("issue", help="create a new invite code")
    issue_cmd.add_argument("--note", help="who it is for (recorded, not shown to them)")
    issue_cmd.add_argument("--expires-in-days", type=int, help="optional expiry")

    list_cmd = commands.add_parser("list", help="show invites")
    list_cmd.add_argument("--open", action="store_true", help="only unredeemed, unexpired")

    revoke_cmd = commands.add_parser("revoke", help="delete an unredeemed invite")
    revoke_cmd.add_argument("code")

    args = parser.parse_args()

    if not userdata.configured():
        print(
            "DATABASE_URL is not set to a Postgres URL — see docs/DEPLOYMENT.md.",
            file=sys.stderr,
        )
        return 2

    if args.command == "issue":
        return issue(args.note, args.expires_in_days)
    if args.command == "list":
        return show(args.open)
    return revoke(args.code)


if __name__ == "__main__":
    raise SystemExit(main())
