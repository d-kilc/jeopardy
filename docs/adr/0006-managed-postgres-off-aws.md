# ADR 0006: User data lives on managed Postgres outside AWS

Date: 2026-08-30 · Status: accepted · Supersedes decision 2 of [ADR 0004](0004-user-data-storage.md)

## Context

ADR 0004 chose RDS Postgres for user data and asserted that keeping the
database in private subnets "avoids a NAT gateway — which would otherwise cost
more than the database". **That was wrong**, and the error surfaced while
writing the infrastructure.

Attaching an App Runner VPC connector routes **all** of the service's outbound
traffic through the VPC, not just database traffic. The API would therefore
lose access to everything on the public internet — including the Cognito JWKS
endpoint it must reach to verify tokens (ADR 0005). Private RDS and public
Cognito cannot both work over one VPC connector without restoring egress.

Restoring it costs real money against a $30/month budget currently running
$10–20:

| Option                        | Added cost | Notes                                                                                                                                            |
| ----------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| RDS + NAT gateway             | ~$47/mo    | NAT alone (~$32) exceeds the whole budget                                                                                                        |
| RDS + VPC interface endpoints | ~$22–29/mo | One endpoint per service per AZ                                                                                                                  |
| RDS with a public endpoint    | ~$15/mo    | No VPC connector, but the database is internet-reachable and App Runner's egress IPs are dynamic, so the security group cannot be narrowed to it |
| Managed Postgres off-AWS      | $0         | Free tier; no VPC at all                                                                                                                         |

## Decision

**User data lives on managed Postgres outside AWS** (Neon or Supabase free
tier), reached over TLS from App Runner. No VPC, no VPC connector, no NAT, no
interface endpoints — the API keeps ordinary internet egress, so Cognito and
Postgres are both simply reachable.

The connection string is stored in Secrets Manager as `jeopardy/database-url`
and injected into App Runner at runtime. CDK creates the secret; its value is
set out of band, so no connection string ever enters this repository.

Everything else in ADR 0004 stands: the clue corpus stays read-only SQLite
baked into the image, user data is relational, `userdata.py` owns its SQL, and
Alembic owns the schema. Only the _host_ changed.

## Consequences

- **A second vendor, outside the CDK stack.** This cuts against the
  everything-in-CDK principle, and it is a real cost: the database is not
  described by the stack, does not deploy with it, and has its own console,
  auth, and failure modes. Provisioning steps belong in DEPLOYMENT.md so it is
  reproducible rather than folklore.
- **Free-tier limits apply**, including cold starts on an idle database and
  storage caps. Acceptable for an invite-only cohort; revisit if the app grows
  real traffic.
- **Data crosses the public internet**, so TLS is mandatory (`sslmode=require`
  in the connection string), not optional.
- **Moving to RDS later stays open** and is contained: the swap is a connection
  string, because no code depends on where Postgres runs. If the app ever
  outgrows the free tier or needs to be single-cloud, revisit — at that point
  a NAT gateway may be affordable, which removes the original objection.
- The `$30/month` budget and its alarm remain unchanged, which was the point.

## Note on the mistake

ADR 0004's networking claim was asserted rather than verified. The general
lesson for this repo: a claim about what a managed service does to networking
is worth checking against its documentation _before_ it becomes an accepted
decision, because ADRs get trusted later by people who won't re-derive them.
