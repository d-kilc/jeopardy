# ADR 0007: The app is private — no anonymous play

Date: 2026-08-31 · Status: accepted

## Context

v0.6.0 was scoped as "accounts + durable stats": sign-in existed so game
history could follow a person across devices, and registration was invite-only
so the owner chose who could create an account. Everything else — the board,
episodes, judging — stayed open to anyone with the URL.

That combination is incoherent, and it was pointed out during implementation:
gating _registration_ while leaving the _game_ open means an uninvited visitor
plays the entire product and merely loses their stats. The stated reason for
building auth was to stop arbitrary people using the app. As shipped, it
wouldn't have.

## Decision

**Every route requires a signed-in member.** The only exceptions:

- `GET /api/health` — App Runner's container health check and the Route53
  probe are unauthenticated; gating it takes the service down.
- `POST /api/account` — redeeming an invite is how someone becomes a member,
  so it must accept an authenticated caller who is deliberately not one yet.
- The web `/join` and `/auth/callback` routes — the door and its hinge.

**Two distinct checks, and the second is the one that matters.**
Authentication asks "is this a genuine token from our pool?"; membership asks
"has this person redeemed an invite?". Anyone with a Google account can obtain
a valid token from the pool, so a token alone must never grant access.

**The gate lives on the API, not the frontend.** `/api/board` is an HTTP
endpoint; hiding a link does not stop a request. The route guard in the web app
is convenience — it keeps non-members out of a UI whose every request would
fail — and is explicitly not the security boundary. It mirrors the two checks
above: signing in is not enough to get through it, because an authenticated
non-member would otherwise land in an app where everything 403s, which reads as
a broken site rather than a missing invite.

**Applied at the router, not per-endpoint.** The clue router carries the
dependency, so a new endpoint is private by default. Forgetting to add a
decorator is the obvious way this leaks later.

## Consequences

- **The public demo is gone.** Nobody can see the game without an invite, which
  is the point, but it does mean no shareable link for a stranger. Seeded
  boards remain shareable _between members_.
- **The clue endpoints now require Postgres and Cognito**, because membership
  is a database lookup. The API can no longer serve clues in a degraded
  clue-only mode; unconfigured accounts means unconfigured app. The health
  check still answers, so the service stays diagnosable.
- **A membership check costs a query per request.** Trivial at this scale, and
  worth revisiting only if it shows up in latency.
- **Losing membership ends access immediately** — deleting an account revokes
  play, not just history. There is a test for this.
- README's "playable today" framing changes: the app is a private, invite-only
  product, not a public demo.

## Note

This should have been settled when ADR 0005 was written. The ADR asked _how_
to authenticate without asking _what authentication was for_ — and the answer
("so strangers can't use my app") would have made the scope obvious. Worth
remembering: an ADR about a mechanism should state the goal it serves, or it
can be entirely correct and still build the wrong thing.
