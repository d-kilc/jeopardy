# ADR 0002: Deployment architecture (v0.4.0)

Date: 2026-08-29 · Status: accepted

## Context

Time to host the app (milestone v0.4.0). Constraints: solo developer, hobby budget, AWS as
the stated destination, and — decisively — **the database is read-only**: stats live in
localStorage until accounts (v0.5.0), so the API only ever reads the clue DB that
`pnpm data:ingest` builds from a public dataset.

## Decisions

1. **IaC: AWS CDK in TypeScript** (`infra/` package in the monorepo). The repo is
   TypeScript-first; infra in the same language type-checks in the same CI. Terraform is
   more portable, but we are deliberately single-cloud and solo. All infrastructure lives
   in-repo from the first resource.

2. **API ships as a container with the SQLite DB baked into the image.** The Docker build
   runs the ingest, so an image is a fully self-contained, immutable deploy of code + data.
   No RDS, no migrations, no data infra until accounts arrive. Postgres remains the plan
   for v0.5.0 when server-side writes begin (all SQL already routed through `db.py`).

3. **API runtime: App Runner** (from an ECR image). Simplest managed container on AWS:
   auto-TLS, autoscaling, health checks against `/api/health`, no load balancer to pay for.
   Known limitation, accepted: **no WebSockets** — live multiplayer (Phase 7) will move the
   same image to Fargate + ALB. That is a planned exit, not a surprise.

4. **Web: S3 + CloudFront**, with CloudFront also proxying `/api/*` to App Runner. One
   domain, zero CORS, and production mirrors the Vite dev proxy exactly, so the frontend
   needs no environment-specific configuration.

5. **CD: GitHub Actions triggered by release tags** (extending release-please: merge the
   release PR → tag → deploy). Auth via a GitHub OIDC role — no long-lived AWS keys in
   repo secrets. Web deploy = build, sync to S3, invalidate CloudFront; API deploy =
   build/push image, update App Runner.

6. **Deferred on purpose**: a staging environment (arrives in v0.5.0 when schema
   migrations make it matter), Postgres (v0.5.0), Sentry (observability epic). Included
   now: CloudWatch logs, an uptime alarm, and an AWS budget alert.

## Consequences

- Deploys are immutable and trivially rollback-able (previous image/bundle).
- Refreshing clue data means rebuilding the image — acceptable: the dataset changes rarely.
- Estimated cost ≈ $10–20/month, dominated by App Runner.
- The image is ~350 MB (Python + 106 MB DB); build time includes an ~80 MB dataset
  download, mitigated by Docker layer caching (the data layer only rebuilds when ingest
  code changes).
