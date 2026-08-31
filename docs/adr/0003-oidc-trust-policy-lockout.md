# ADR 0003: The deploy role's trust policy can lock CD out of AWS

Date: 2026-08-30 · Status: accepted

## Context

CD deploys by assuming `jeopardy-github-deploy` via GitHub OIDC (ADR 0002). The role's
trust policy — which subjects may assume it — lives in `infra/lib/jeopardy-stack.ts` and is
applied by `cdk deploy`, i.e. **by the very job that needs the role**.

That circularity bit us on 2026-08-30. GitHub sends an OIDC `sub` claim built from
immutable numeric ids:

```
repo:d-kilc@59614787/jeopardy@1350839168:environment:production
```

The trust policy at the time listed only the plain-name form
(`repo:d-kilc/jeopardy:environment:production`). A manual deploy applied that policy, and
every subsequent deploy — including the v0.5.0 tag — failed at the OIDC step with
`Not authorized to perform sts:AssumeRoleWithWebIdentity`. The fix was already committed,
but the only mechanism that could apply it was the mechanism that was broken. CD was
locked out for ~17 hours.

The general hazard outlives that specific bug: **any change that narrows the trust policy
is applied by a job that depends on it.** If the narrowed policy doesn't match what GitHub
actually sends, CD cannot recover on its own.

## Decisions

1. **The trust policy accepts both `sub` formats** — immutable-id and plain-name — for
   each of `environment:production`, `ref:refs/tags/v*`, and `ref:refs/heads/main`. The
   plain-name entries are not dead weight: they are the fallback if GitHub ever changes
   the `sub` format again. Both name the same repository, so accepting both grants no
   access the other doesn't; the only edge is post-rename name-squatting, which requires
   control of the `d-kilc` account and is not in our threat model.

2. **A local `cdk deploy` is the documented recovery path**, not an improvisation. It is
   the only way to repair the trust policy once CD is locked out, and it requires AWS
   credentials outside GitHub (an IAM user or SSO profile with deploy rights). Runbook:
   `docs/DEPLOYMENT.md` → Operations → "CD is locked out of AWS".

3. **Narrowing the trust policy is a watched change.** Verify the `sub` GitHub actually
   sends before restricting it. To read a real claim, add a temporary workflow with
   `permissions: id-token: write` and the same `environment:` as the deploy job, and
   decode the token's payload — the `sub` depends on the environment/ref, so it must be
   produced under conditions matching the deploy job.

## Consequences

- CD can still be locked out — this is inherent to self-applied trust policies, and the
  mitigation is a documented recovery, not prevention.
- Recovery requires a human with AWS credentials. If those are ever lost, the trust policy
  must be repaired by hand in the IAM console; that is the true last resort.
- The trust policy carries more entries than strictly necessary, deliberately.
