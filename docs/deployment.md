# Deployment

The deployment pipeline is configured for Vercel Hobby and Neon Free in Frankfurt.
The private GitHub repository is connected and provider credentials are configured.
Preview smoke is verified, including an intentional readiness failure. Production:
<https://events-platform-theta-ten.vercel.app>.

## Pipeline

`Quality gates` (static checks, integration, sharded browser tests and monitoring, run in
parallel) must pass on every PR. Production deploys from `main` only after them: either
they pass on the merged commit, or `Reuse pull request checks` proves the merged files are
identical to a PR head whose run passed.

For a PR from this repository, `Preview deployment and smoke` runs alongside the checks:

1. Creates `preview/<git-branch>` from production's schema using Neon schema-only
   branching, waiting up to one minute for its schema-copy operation to finish.
   It copies no application rows. A new `app_preview` role supplies separate
   preview credentials. Vercel development uses a separate `app_development` role;
   local runtime URLs use that role too. Direct migrations use each branch's owner;
   preview and development owner passwords differ from production.
2. Restores only Drizzle migration hashes and timestamps, checked against the committed
   SQL. Production is read through a read-only transaction. The same Postgres advisory
   lock protects schema copying and production migrations against concurrent changes.
3. Sets the pooled runtime URL and direct migration URL through `vercel env add`,
   scoped to that Git branch. Existing previews are reused on later pushes.
4. Deploys with the pinned Vercel CLI. The Vercel build command runs `pnpm db:migrate`
   with the direct URL, then `pnpm db:seed` (idempotent reference data, see
   [taxonomy](taxonomy.md)), then `pnpm build`. A failed migration/build never serves new code.
5. Runs mobile Chromium and WebKit against the resulting URL. Home rendering, health
   status/cache headers, exact commit, migrated database readiness and indexing policy
   must pass. The URL is recorded in the job summary.

Preview responses send `X-Robots-Tag: noindex, nofollow`. Their public app URL is the
immutable deployment hostname supplied by Vercel. Previews are publicly accessible and
contain no production application data; `noindex` is indexing policy, not authentication.
Services use preview credentials; email from a preview goes only to `EMAIL_ALLOWLIST`
(see [email](email.md)).

A merge to `main` runs the same quality gates, then `Production deployment and smoke`:

1. Captures the currently serving production deployment as the rollback target.
2. Deploys through the CLI in Actions; the same direct-URL migration/build command runs
   before Vercel moves traffic to the new version.
3. Runs the complete deployment smoke against the stable production domain, including
   `/api/health?db=1`, and checks the merged commit SHA.
4. If smoke fails, requests Vercel instant rollback to the captured deployment. The
   smoke step stays failed even when rollback succeeds. GitHub's failed-workflow
   notifications and the uploaded browser evidence report the incident.

Production jobs are serial and are never cancelled by a later push. Preview deployment
and cleanup share a per-PR concurrency group. Git-driven Vercel deployments are disabled
in `vercel.json`; Actions owns deployment ordering, so a Git webhook cannot bypass the
quality gates or race preview database setup. The Vercel project remains linked to
GitHub for branch-scoped environment settings. Do not deploy production from a laptop.

Closing or merging a PR starts `Preview cleanup`. It checks out trusted `main`, never
code from the closed PR, and deletes only the matching Neon preview branch and its
branch-scoped database variables. Repeating cleanup is safe. Each deployment also sets
or refreshes a seven-day Neon expiration as a backstop. An expired preview is recreated
on its next deployment. `vercel.json` declares one cron, `/api/cron/daily` at 03:00 UTC
(see [email](email.md#daily-cron)); Vercel runs crons on production only, and preview
needs no cleanup cron.

## Project and credentials

| Setting         | Value                                                 |
| --------------- | ----------------------------------------------------- |
| Project         | `events-platform`                                     |
| Framework       | Next.js                                               |
| Runtime         | Node.js `24.x`                                        |
| Compute         | Fluid enabled, `fra1`                                 |
| Neon            | Postgres 17, `aws-eu-central-1`                       |
| Preview compute | Fixed 0.25 CU, default five-minute suspension         |
| Provider CLIs   | Vercel 59.16.0, Neon 9.4.0, installed in Actions only |

Repository **Actions secrets**: `VERCEL_TOKEN` and a project-scoped `NEON_API_KEY`.
Repository **Actions variables**: `VERCEL_PROJECT_ID`, `VERCEL_ORG_ID`, `NEON_PROJECT_ID`
and `PRODUCTION_URL`. Tokens are read from the environment, never command arguments.
Provider command output and driver exceptions are captured to keep connection strings
out of logs. Database URLs are stored in Vercel rather than GitHub outputs or artifacts.

Dependabot PR workflows receive Dependabot secrets. Both provider secrets are also
configured there; keep them in sync when rotating credentials. Fork PRs run quality gates without provider
credentials; maintainers must bring a reviewed change onto a repository branch for its
preview. This private repository has no enforced branch protection: contributors must
wait for both quality and preview checks on the current head before merging.

Free Neon allows ten total branches but only three root branches. Production consumes
one root; schema-only previews consume one each, leaving at most two simultaneous
previews. Close obsolete PRs to release capacity. An exhausted free quota fails the
preview check; the pipeline never upgrades a plan. Integration tests remain on local
Postgres, so they consume no Neon compute.

## Add or update a variable

1. Declare application variables in `src/lib/env.ts`, document dummy values in
   `.env.example`, and update the README. CI-only provider and browser settings belong
   in the workflow and this page.
2. Set each active environment with `vercel env add NAME production`, `preview` and
   `development`, supplying the value on stdin. Use different secrets per environment.
   Leave credentials for services that are not integrated yet unset.
3. For preview database URLs, let the pipeline supply `--git-branch <branch>`.
   Never set a shared preview URL pointing at production or development.
4. Changing a Vercel variable affects future deployments. Deploy changes through a PR
   and verify the resulting deployment smoke. Never print an environment file or URL.

## Roll back

Automatic rollback runs after a failed production smoke test. To investigate, open the
failed Actions run, inspect its browser evidence and the Vercel deployment, then fix
forward through a PR. Rolling back code does not undo database migrations; all migrations
must remain compatible with the previous application version.

For an incident requiring manual rollback from an authenticated CLI:

```sh
vercel rollback <previous-production-deployment-id> --yes --timeout 3m
vercel rollback status events-platform
```

Hobby can roll back only to the immediately preceding production deployment. The first
production deployment has no predecessor: its workflow reports that limitation and
requires a fix-forward PR. A failed rollback remains a failed workflow and needs owner
attention. Never restore or reset the production database as part of a code rollback.

## Verify a deployment

```sh
BASE_URL=https://preview.example.vercel.app \
DEPLOYMENT_ENV=preview EXPECTED_COMMIT=<full-git-sha> \
pnpm exec playwright test --config playwright.deployment.config.ts
```

Use `DEPLOYMENT_ENV=production` and the stable production domain for production. The
configuration requires an HTTPS URL and full expected SHA. It reuses the existing smoke
suite and adds readiness/indexing tests; no automatic retries hide failures. Traces and
screenshots are retained for seven days in failed CI runs. Ordinary uptime checks use
`/api/health` without `?db=1`, avoiding unnecessary database wakes.

## Pricing checked 2026-11-12

- [Vercel pricing](https://vercel.com/pricing) and [Hobby limits](https://vercel.com/docs/plans/hobby):
  Hobby includes 100 GB transfer, one million CDN requests/invocations, four CPU-hours
  and 360 GB-hours of memory monthly. It is for non-commercial use. Pro starts at
  $20/month with $20 usage credit; the current page lists Flat Rate CDN. Upgrade before
  commercial launch only after owner approval.
- [Neon pricing](https://neon.com/pricing): Free includes 100 CU-hours, 1 GB storage and
  5 GB transfer per project; Launch is $0.106/CU-hour and $0.35/GB-month. Schema-only
  previews also follow the [root-branch allowance](https://neon.com/docs/guides/branching-schema-only).
- [Resend pricing](https://resend.com/pricing): Free includes 3,000 emails monthly,
  100 daily and three domains; Pro is $20/month for 50,000 emails without a daily cap.
- [Cloudinary pricing](https://cloudinary.com/pricing): Free includes 25 credits monthly;
  Plus is $99/month monthly or $89/month billed yearly. Remain on Free.

No paid resources or plan changes are part of this pipeline.

## Monitoring configuration

Preview and production environments need `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`,
`SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `NEXT_PUBLIC_POSTHOG_KEY` and
`NEXT_PUBLIC_POSTHOG_HOST`. Vercel builds reject missing values. Source maps upload
with the build token and commit release; upload failures fail the build. Use explicit
Config type for the public DSN/project key and Secret type for the upload credential.
The public keys permit ingestion, not reading or managing a service account.

Keep `SENTRY_MANAGEMENT_TOKEN` and `POSTHOG_CLI_TOKEN` on the operator's machine only;
they never belong in a deployment. The PostHog CLI can alternatively keep its own
credentials under the operator's home directory. Direct ingestion avoids Vercel
functions. See [observability](observability.md) for privacy, alerts and verification.

## Media configuration

Preview and production have `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
`CLOUDINARY_API_SECRET` (Secret) and `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` (Config; read at
build time). One Cloudinary account serves every environment through its `prod/`,
`preview/` and `dev/` folders. Account configuration is `pnpm cloudinary:setup` from an
operator machine; strict transformations are switched on in the console. See
[media](media.md).

## Email configuration

Preview and production have their own send-only `RESEND_API_KEY` (Secret), `EMAIL_FROM`
(Config) and `CRON_SECRET` (Secret); preview also has `EMAIL_ALLOWLIST` (Secret). Missing
email values do not fail a build: queued email waits until they are set, and the cron
route refuses every call without its secret. Keep `RESEND_MANAGEMENT_KEY` (full access:
keys and domains) on the operator's machine only. Create or rotate a send-only key with
the management key and pipe it straight into `vercel env add … --sensitive`, never
through a shell argument or the terminal. See [email](email.md#configuration).
