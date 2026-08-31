# ADR 0005: Authentication — Cognito user pool with Google as the identity provider

Date: 2026-08-30 · Status: accepted

## Context

v0.6.0 introduces invite-only accounts so game history can be durable and per-user. The
requirements are small and specific:

- A handful of invited people at launch; open registration is a later config flip, not a
  rewrite.
- **No password storage.** Owning credentials for a hobby project is liability with no
  upside.
- Works for the React web app now and the **React Native app in Phase 5** — the roadmap
  says web and mobile are thin clients over the same server model, so the auth mechanism
  must be identical for both.
- The API validates the caller's identity on every stateful request.
- Provisioned by CDK like everything else; hobby budget.

"Cognito or OAuth" is a false choice — Cognito speaks OAuth/OIDC. The real question is
**who holds identity and stores credentials.**

## Decisions

1. **A Cognito user pool is the identity provider, with Google federated in**, using the
   hosted UI and authorization-code flow with PKCE. Google holds credentials; we never see
   a password. Cognito issues standard OIDC tokens.

2. **The API validates JWTs against the pool's JWKS** (cached), and trusts nothing else.
   The CloudFront origin guard stays as it is and is unrelated to user identity.

   **Amended 2026-08-30 (during implementation): the bearer token is the _ID_ token, not
   the access token.** Cognito's access token carries no email or name, so first sign-in
   would need a second call to `/userInfo` purely to create a user row. The ID token
   carries both, is signed by the same keys with the same guarantees, and client and API
   are one trust domain here. Verification pins `token_use: "id"`, so an access token from
   our own pool — which passes every other check, being signed by the same keys — is
   rejected rather than quietly accepted as something it is not. Verification also pins
   RS256: leaving algorithms open invites `alg: none` and the HS256 confusion attack, and
   both are covered by tests that construct the forgery by hand.

3. **We keep our own `users` table** keyed by the token's `sub`. Cognito owns
   authentication; the application owns the user record, invites, and everything joined to
   them (ADR 0004). The directory is not the source of truth for application data.

4. **Invites are enforced in our data, not in Cognito** — a first sign-in without a valid,
   unredeemed invite creates no user record and is rejected. This keeps the invite model
   in SQL where it can be queried, audited, and revoked, and makes open registration a
   matter of skipping the check.

## Why this over the alternatives

**Direct Google OIDC, no Cognito** (Authlib in FastAPI, our own session cookie) is the
serious competitor and is genuinely simpler _for the web app alone_: no second directory,
no hosted UI to fight, roughly a hundred lines. It loses on mobile. Cookie sessions are
awkward in React Native, so Phase 5 would push us into issuing and refreshing our own
tokens — writing a small auth server, which is exactly the code most worth not owning.
**If mobile were dropped from the roadmap, this would be the recommendation.**

**Clerk / Auth0 / WorkOS** have the best developer experience by a wide margin, but add a
vendor outside the CDK stack, with pricing that is free now and a cliff later. For an
invite-only cohort of friends, their value is mostly features we do not need.

**Email + password ourselves** is rejected outright: password hashing, reset flows, and
breach exposure are real liability for zero benefit when every invited user already has a
Google account.

## Consequences

- **Cognito's developer experience is the price paid.** The hosted UI is limited and
  awkward to style; expect it to look less polished than the rest of the app. Accept it
  initially rather than building a custom sign-in screen — revisit only if it becomes a
  visible embarrassment.
- **Two records per person** (a Cognito user and a row in `users`), so deletion means
  deleting both. Account deletion should be built as one operation from the start.
- Adding email/password, another social provider, or MFA later is configuration rather
  than rework — the main structural reason to prefer this over rolling our own.
- Tests need a way to mint valid tokens; the API should take its verification keys from
  configuration so tests can point at a local key.
- Cognito pricing has changed tiers more than once. **Confirm the current model and free
  allowance before provisioning** rather than trusting any number quoted here.

## How this was decided

The hinge was whether the Phase 5 React Native app is real. Confirmed 2026-08-30: **real,
but not an immediate priority.** That settles it in Cognito's favour, and the timing is
the point — authentication is expensive to change _after_ people have accounts, because
migrating identities means every existing user re-links or loses their history. Choosing
the mobile-capable option now costs a little developer experience; choosing the simpler
one now and switching later costs a migration.

To be explicit, since "Cognito is easier" is the wrong reason to hold: it is **not** the
easier option today. Direct Google OIDC is less machinery for the web app, and Cognito's
hosted UI is the clunkiest part of this design. It is chosen for where the project is
going, not for where it is. Expect friction while building it; that is the trade, not a
sign the decision was wrong.
