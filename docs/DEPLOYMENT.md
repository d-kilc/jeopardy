# Deployment

How the app is hosted, how deploys happen, and how to operate it. How the pieces work
together is in [ARCHITECTURE.md](ARCHITECTURE.md); the decisions behind the hosting are in
[ADR 0002](adr/0002-deployment-architecture.md) and
[ADR 0006](adr/0006-managed-postgres-off-aws.md). Everything on AWS is provisioned by CDK from
`infra/`. Two things are not, and are set up by hand (see
[Accounts setup](#accounts-setup-one-time-in-order)): the managed Postgres, and the Google
OAuth client.

**Jump to:** [Topology](#topology) · [How deploys work](#how-deploys-work) ·
[Operations and runbook](#operations) · [Accounts setup](#accounts-setup-one-time-in-order) ·
[Cost & abuse posture](#cost--abuse-posture)

## Topology

```
                        ┌────────────────────────────────────────────┐
  Browser ──────────────▶  CloudFront distribution (one domain, TLS) │
                        └──────────────┬──────────────┬──────────────┘
                            default    │              │  /api/*
                            behavior   ▼              ▼  (no caching)
                        ┌──────────────────┐   ┌─────────────────────┐
                        │ S3 bucket (web)  │   │ App Runner service   │
                        │ private, OAC     │   │ FastAPI container    │
                        │ Vite build       │   │ + clues.db baked in  │
                        └──────────────────┘   └──────────┬──────────┘
                                                          │ over TLS
                                              ┌───────────▼───────────┐
                                              │ Managed Postgres      │
                                              │ (accounts, history;   │
                                              │ outside AWS)          │
                                              └───────────────────────┘
```

- **One domain, zero CORS**: CloudFront serves the static web build and proxies `/api/*` to
  App Runner — exactly mirroring the Vite dev proxy, so the frontend has no
  environment-specific configuration at all.
- **The API image is self-contained**: `apps/api/Dockerfile` bakes the SQLite clue DB in at
  build time (the data layer runs the ingest and stays cached unless ingest code changes).
  For clues, a deploy is immutable code + data. User data is the exception: it lives in
  Postgres and outlives every deploy, so rolling back the app does not roll back the schema.
- **SPA routing**: a CloudFront Function on the default (S3) behavior rewrites
  extensionless paths to `/index.html`, so deep links like `/episodes` work. There are
  deliberately **no custom error responses**: they apply to every behavior, `/api/*`
  included, so the old "403 → 200 `/index.html`" mapping also replaced the API's own 403s
  with a cacheable HTML page (see "A member is asked for an invite code" below). The API's
  status codes must reach the browser untouched.
- **The web build has two cache policies**: hashed files under `/assets/` are
  `max-age=31536000, immutable`, and `index.html` is `no-cache`, meaning browsers may keep
  it but must check it is current before using it. `index.html` names the current asset
  hashes, so a browser that trusts an old copy keeps running the previous release, and
  invalidating CloudFront cannot reach a copy already on someone's device.
- **Nothing under `/api/` is cacheable**: the API sends `Cache-Control: no-store` on every
  response, the web client fetches with `cache: 'no-store'`, and the `/api/*` behavior uses
  `CACHING_DISABLED`. Every answer depends on the caller's token and the URL does not say
  whose it is.

## Resources (all in `infra/lib/jeopardy-stack.ts`, region us-east-1)

| Resource                                                                  | Purpose               | Notes                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DockerImageAsset` (ECR)                                                  | The API image         | Built during `cdk deploy`; linux/amd64                                                                                                                                                                                                                                                                                                               |
| App Runner service                                                        | Runs the API          | 0.25 vCPU / 0.5 GB; health check `GET /api/health`; auto-deploy off (CD controls rollout)                                                                                                                                                                                                                                                            |
| S3 bucket                                                                 | Web build             | Private; BLOCK_ALL public access; OAC-only reads; auto-deleted with the stack                                                                                                                                                                                                                                                                        |
| CloudFront distribution                                                   | Entry point           | Default → S3 (cached); `/api/*` → App Runner (uncached, all methods, host header rewritten)                                                                                                                                                                                                                                                          |
| `BucketDeployment` ×2                                                     | Ships `apps/web/dist` | Assets first, then `index.html`, each with its own cache policy; invalidates CloudFront                                                                                                                                                                                                                                                              |
| Cognito user pool, hosted UI, web client, Google provider                 | Sign-in               | No self-signup and no passwords of its own; the pool is retained if the stack is deleted                                                                                                                                                                                                                                                             |
| Secrets Manager: `jeopardy/database-url`, `jeopardy/google-client-secret` | Credentials           | Created with placeholders; real values are set by hand and survive deploys                                                                                                                                                                                                                                                                           |
| CloudFront Function `SpaFallback`                                         | SPA routing           | Rewrites extensionless paths to `/index.html`; never runs on `/api/*`                                                                                                                                                                                                                                                                                |
| GitHub OIDC provider + `jeopardy-github-deploy` role                      | CD auth               | Assumable only by this repo's workflows (the `production` environment, `v*` tags, or `main`); no stored AWS keys. The role's only power is assuming the CDK bootstrap roles. Note: GitHub's OIDC `sub` claim uses the immutable-id format (`repo:owner@id/repo@id:...`) — the trust policy pins those ids (rename-proof) with plain-format fallbacks |
| Budget (`jeopardy-monthly`)                                               | Cost guardrail        | Emails at 80% of $30/month                                                                                                                                                                                                                                                                                                                           |
| Route53 health check + CloudWatch alarm + SNS                             | Uptime guardrail      | Probes `/api/health` through CloudFront every 30s; 3 failures → email                                                                                                                                                                                                                                                                                |

Stack outputs after every deploy: `WebUrl` (the CloudFront URL — the app), `ApiDirectUrl`
(App Runner's own URL, for debugging), `DeployRoleArn` (for the CD workflow), the Cognito
pool, client and hosted-UI values, and the two secret names.

**Current production**: https://d10klp8tisxm5n.cloudfront.net (first deployed 2026-08-29).

## How deploys work

**A deploy is one command** — CDK owns the whole artifact chain (image build/push, web
upload, CloudFront invalidation):

```bash
pnpm --filter @jeopardy/web build   # produce apps/web/dist
cd infra && pnpm exec cdk deploy    # build+push image, upload web, provision, invalidate
```

**CI/CD wiring** (the release pipeline):

1. PRs run CI (lint/typecheck/test/build) — `.github/workflows/ci.yml`.
2. Merging to `main` updates release-please's release PR.
3. Merging the release PR tags `vX.Y.Z` and publishes the GitHub Release.
4. The deploy workflow (`.github/workflows/deploy.yml`) runs on `v*` tags (plus manual
   `workflow_dispatch`): it assumes `jeopardy-github-deploy` via OIDC, builds the web
   bundle, and runs `cdk deploy` — which builds/pushes the image, uploads the web build,
   and invalidates CloudFront. Deploys are serialized by a concurrency group. Its last
   step smoke-tests the live site: API status codes and JSON arrive untouched and
   uncacheable, client routes still load the app, and the shell and its bundle carry the
   cache policies above. A red smoke test means production
   is misbehaving _now_ — the deploy has already happened.

There is a single production environment. ADR 0002 expected staging to arrive with schema
migrations; so far there has been one migration, and CI's real Postgres has been enough.

## Operations

- **Logs**: App Runner → CloudWatch Logs (application + service logs under the App Runner
  service in the console). CloudFront/S3 access logging is off (enable if ever needed).
- **Health**: `GET /api/health` returns `{status, clue_count}`; App Runner restarts
  containers that fail it, and the Route53 check emails on 3 consecutive failures.
- **Rollback**: redeploy the previous git tag (CD or locally). CloudFormation rolls back
  automatically on failed deploys. Neither touches Postgres, so if the release you are
  leaving migrated the schema, check that the older code can run against it first.
- **Local AWS access is IAM Identity Center (SSO), not access keys.** Nothing in the app
  or in CD uses a long-lived key — CD assumes its role over OIDC and App Runner uses its
  own roles — so the only place credentials are needed is your machine, for the manual
  steps in this document. Use a named SSO profile and pass it explicitly (or export
  `AWS_PROFILE`), since a shell default may point at another project:

  ```bash
  aws sso login --profile jeopardy
  aws sts get-caller-identity --profile jeopardy
  ```

- **A member is asked for an invite code** (incident, 2026-12-23). Two causes compounded,
  and both are now closed:
  1. _The wrong Google account._ An account belongs to exactly one Google identity, and a
     second Gmail address is a different person as far as Cognito is concerned. Signing in
     with it got a correct 403 from `/api/me`. `/join` now names the signed-in account and
     offers to switch.
  2. _That 403 never arrived as a 403._ A distribution-wide CloudFront error mapping
     replaced it with `200` + the app shell, which carries no `Cache-Control`; the browser
     cached it heuristically (about ten days, from the bundle's `Last-Modified`) under the
     URL `/api/me` and replayed it for every later sign-in, including the right account.
     No request reached the API, which is the tell: **the account check is missing from the
     App Runner logs.** The mapping is gone and API responses are uncacheable (see
     the SPA-routing notes under Topology).

  To check from the outside, compare the pool's users with the table:

  ```bash
  aws cognito-idp list-users --user-pool-id <UserPoolId> --profile jeopardy \
    --query 'Users[].{sub:Attributes[?Name==`sub`]|[0].Value,email:Attributes[?Name==`email`]|[0].Value}'
  # then, against the database: SELECT auth_subject, email FROM users;
  ```

  A `sub` in the pool with no matching `auth_subject` is someone who never redeemed an
  invite, not a lost account. To move an account to another Google identity, update its
  `auth_subject` to that identity's `sub`; games follow the row.

- **The first request after a quiet spell fails** (incident, 2026-12-23 to 12-30). Coming
  back to the app showed "Sign out" in the nav above a demand for an invite code, and
  signing out and in again cleared it. The member had been signed in all along:
  1. _The managed Postgres closes idle connections._ The API's pool kept one open and
     handed it out unchecked, so the first `/api/me` of a visit answered 500. Signing in
     again worked only because the failure had made the pool replace the connection. The
     pool now tests a connection before each use, and a database it cannot reach is a 503.
  2. _The browser was almost certainly running an old release_ (inferred, not observed: the
     release live at the time could not draw the invite form for a 500, the one before it
     could). `index.html` had no `Cache-Control`, so a copy cached before a deploy stayed
     "fresh" for days. It is `no-cache` now.

  The tell is in the App Runner application logs: a `GET /api/me` 500 followed seconds later
  by a 200, with `SSL connection has been closed unexpectedly` in between. If a browser
  seems to be running old code, check what the shell tells it first:

  ```bash
  curl -sI https://d10klp8tisxm5n.cloudfront.net/ | grep -i cache-control   # no-cache
  ```

- **CD is locked out of AWS**: if the deploy workflow fails at "Configure AWS credentials
  (OIDC)" with `Not authorized to perform sts:AssumeRoleWithWebIdentity`, the deploy role's
  trust policy no longer matches the `sub` GitHub sends. CD cannot fix this itself — the
  job that applies the trust policy is the job that needs it (ADR 0003). Recover with a
  local deploy, which needs AWS credentials outside GitHub:

  ```bash
  git checkout main && git pull            # must contain the corrected trust policy
  pnpm --filter @jeopardy/web build
  cd infra && pnpm exec cdk deploy --require-approval never
  # then confirm the live policy, and only then spend a CI run:
  aws iam get-role --role-name jeopardy-github-deploy \
    --query 'Role.AssumeRolePolicyDocument.Statement[0].Condition.StringLike'
  ```

  Wait for `UPDATE_COMPLETE` before re-running CD: a failed stack update rolls the trust
  policy back with it. If `cdk deploy`'s progress bar kills your terminal, run it detached
  with plain output — `nohup pnpm exec cdk deploy --require-approval never --ci --no-color
--progress events > /tmp/deploy.log 2>&1 &`.

- **Refreshing clue data**: rebuild the image — the ingest runs in the Docker build, so
  `cdk deploy` after clearing the cached data layer (or any ingest-code change) refreshes.
- **Inviting someone**: `cd apps/api && DATABASE_URL='...' uv run python scripts/manage_invites.py issue --note "for Alex"`.
  Prints a code and a `/join?code=…` link. `list --open` shows unredeemed invites; `revoke`
  deletes an unredeemed one. Redeemed invites are deliberately not revocable — the row is
  the record of how someone got in, and removing it would let the code be reissued.
- **Cost**: ~$10–20/month expected — App Runner (~$5–15) dominates; CloudFront/S3/Route53
  are cents at hobby traffic. The budget alert emails before it gets interesting.
- **Deleting everything**: `cd infra && pnpm exec cdk destroy` (the web bucket
  auto-empties; ECR images and CloudWatch logs may leave residue worth checking).

## Accounts setup (one-time, in order)

Identity and user data need values that must not live in the repo. CDK creates
the resources; you set the values out of band. **The order matters** — Google needs
Cognito's domain to exist before its client can be created.

1. **Deploy the stack.** Creates the Cognito user pool, its hosted-UI domain, the web
   client, and a `jeopardy/database-url` secret holding a generated placeholder. The
   deploy succeeds and `/api/health` answers, but every other route is a 503 until the
   steps below are done: a `DATABASE_URL` that isn't a Postgres URL reads as "no database".

2. **Create the database.** A Neon or Supabase project (ADR 0006 — free tier, outside
   AWS deliberately: an App Runner VPC connector would cut the API off from Cognito).
   Take its connection string and require TLS:

   ```bash
   aws secretsmanager put-secret-value --secret-id jeopardy/database-url \
     --secret-string 'postgresql://USER:PASSWORD@HOST/DB?sslmode=require'
   ```

3. **Run migrations** against it from your machine — they are never applied automatically
   on container start, where a rollback plus an already-migrated schema is how you lose
   data:

   ```bash
   cd apps/api
   DATABASE_URL='postgresql://...?sslmode=require' uv run alembic upgrade head
   ```

4. **Create the Google OAuth client.** In Google Cloud Console → APIs & Services →
   Credentials → OAuth client ID → Web application. The authorized redirect URI is the
   stack's `HostedUiDomain` output plus `/oauth2/idpresponse`, which is why this step
   comes after the first deploy. Scopes: `openid`, `email`, `profile`.

5. **Store the Google client secret**, then redeploy so Cognito picks it up. The client
   _id_ is not a credential and lives in the stack; the secret never enters the repo:

   ```bash
   aws secretsmanager put-secret-value --secret-id jeopardy/google-client-secret \
     --secret-string 'GOCSPX-...'
   ```

   The provider reads it through a CloudFormation dynamic reference, so the value is
   resolved at deploy time and never appears in the template or in stack events.

6. **Verify the hosted UI end to end** — visit the sign-in URL and complete a Google
   round trip. Until step 5's redeploy, Cognito has the placeholder secret and Google
   rejects the exchange with `invalid_client`:

   ```
   https://jeopardy-auth.auth.us-east-1.amazoncognito.com/login
     ?client_id=<UserPoolClientId>&response_type=code
     &scope=openid+email+profile&redirect_uri=<a configured callback URL>
   ```

Redeploys don't disturb any of this: the secret uses `generateSecretString`, so
CloudFormation generates it once at create and leaves the value alone afterwards. A
literal `secretStringValue` would have overwritten it on every deploy.

**Rotating the Google client secret** is `put-secret-value` followed by a deploy — nothing
else. The deploy workflow's last step pushes the stored secret into the user pool, because
CloudFormation on its own will not: the provider's `client_secret` is a
`{{resolve:secretsmanager:...}}` dynamic reference whose _string_ never changes, so a
rotated secret produces no template diff and CFN silently skips the resource. That failure
mode is invisible — the deploy goes green and sign-in fails with `invalid_client` — and it
cost a debugging session on 2026-08-31. The sync step also fails the deploy outright if the
secret is still the generated placeholder, rather than pushing gibberish.

## Cost & abuse posture

The site is **private and invite-only** ([ADR 0007](adr/0007-private-app.md)) — every route
but `/api/health` requires a signed-in member, which caps abuse to people you invited. Cost
exposure is bounded regardless:

- **App Runner is capped at two instances** (min 1, max 2 — the construct requires
  max > min) — the hard cost ceiling is ~$30/mo even under sustained flood; excess traffic
  degrades service instead of scaling the bill. Raising the cap is a deliberate one-line
  stack change.
- **All API traffic must come through CloudFront**: CloudFront injects `x-origin-verify`
  on `/api/*` and the API rejects requests without it (except `/api/health`, which App
  Runner's own health checks hit directly). The direct App Runner URL is not a front door.
- **CloudFront spend can't be capped** (AWS limitation): a determined flood costs real
  money (~$100/day scale), but Shield Standard (free) covers L3/4 DDoS, responses are tiny,
  and the budget alert emails at $24. **WAF rate-limiting (~$6+/mo) is deliberately
  deferred** until logs or bills show abuse — see backlog.
- The serious cost risk arrives with LLM features (AI opponents/host); those ship behind
  invite-only auth, never public.

## Known limits & planned migrations

- **App Runner has no WebSockets** → live multiplayer (Phase 7) moves the same image to
  ECS Fargate + ALB. Planned exit, not a surprise.
- **The database is a second vendor on a free tier** (ADR 0006): it sleeps when idle, and it
  is not described by the stack. Its backups have not been verified yet, which is the top
  operational item in [BACKLOG.md](BACKLOG.md). Moving to RDS later is a connection string.
- **No custom domain yet** — the CloudFront URL is the app. Adding one later is Route53 +
  ACM + `domainNames` on the distribution, no restructuring.
