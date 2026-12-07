# Deployment

Production runs on Vercel Hobby with Neon Free in Frankfurt: <https://events.mr>. The
project's default `events-platform-gules.vercel.app` address and `www.events.mr`
redirect there (308). See [domain and DNS](#domain-and-dns). GitHub Actions runs the quality gate on every
pull request (see [development](development.md#continuous-integration)); it deploys
nothing. Vercel's Git integration deploys `main`.

## Pipeline

1. **Before the merge, on GitHub Actions:** the **Quality gate** workflow runs the
   static checks, unit and integration tests and dependency audit, one production build,
   the full mobile Chromium and WebKit browser suite in four shards, the warm-cache and
   Lighthouse budgets and the monitoring suite, in parallel. The `main` ruleset accepts
   the merge only once it passed. See [development](development.md#quality-gate).
2. **Merge to `main`:** Vercel builds the merge commit. The build command in
   `vercel.json` runs `pnpm db:migrate` with the direct URL, then `pnpm db:seed`
   (idempotent reference data, see [taxonomy](taxonomy.md)), then `pnpm build`. A failed
   migration or build never serves new code: the previous deployment keeps serving.
3. **After the merge, locally:** `pnpm smoke:production` waits (up to 15 minutes) until
   `/api/health` on the production domain reports the merge commit, then runs the
   deployment smoke suite: home rendering, health status and cache headers, exact
   commit, migrated database readiness (`/api/health?db=1`) and indexing policy.
4. **If the smoke fails**, the same command rolls production back (this machine's
   Vercel CLI login, or `VERCEL_TOKEN`; see [Vercel account](#vercel-account)) and
   exits with an error. Before waiting, it records the deployment the production
   domain serves (`vercel inspect`); on failure it runs
   `vercel rollback <that deployment>` (or, if the new commit already served at the start,
   the newest ready production deployment of another commit) and then checks
   `/api/health` until production serves another commit. `vercel rollback` without a
   target only prints the rollback status, so the target is always named. If no target
   is found or the switch is not confirmed, it says so and points to the dashboard's
   Instant Rollback. Fix forward through a new PR: after a rollback Vercel stops moving
   the production domain to new deployments, so once the fix's deployment is ready,
   promote it (`pnpm dlx vercel@59.16.0 promote <deployment URL>` or the dashboard) and
   run `pnpm smoke:production` again.

`vercel.json` enables Git deployments but its `ignoreCommand` skips every branch except
`main`, so pushes to topic branches and PRs never build or migrate anything. There are
no per-PR preview deployments or preview databases any more. `vercel.json` also declares
one cron, `/api/cron/daily` at 08:00 UTC (see [email](email.md#daily-cron)); Vercel runs
crons on production only.

## Project and credentials

| Setting    | Value                                                                         |
| ---------- | ----------------------------------------------------------------------------- |
| Project    | `events-platform`, linked to this GitHub repository, production branch `main` |
| Framework  | Next.js                                                                       |
| Runtime    | Node.js `24.x`                                                                |
| Compute    | Fluid enabled, `fra1`                                                         |
| Neon       | Postgres 17, `aws-eu-central-1`                                               |
| Vercel CLI | 59.16.0, run through `pnpm dlx` (rollback, env variables)                     |

Production database URLs and service keys live in Vercel environment variables, never
in GitHub. Private Blob store `events-backups` (`fra1`) holds the weekly encrypted
database backups (see [runbook](runbook.md#weekly-encrypted-backups)). `PRODUCTION_URL` overrides the domain `pnpm smoke:production` checks. The
older repository Actions secrets (`VERCEL_TOKEN`, `NEON_API_KEY`) are unused and can be
deleted.

## Vercel account

The project lives in the Hobby team `mohamed-abdellahis-projects-79369ab4`;
`.vercel/project.json` (ignored) links a checkout to it with `vercel link`. Fluid
Active CPU is the Hobby limit to watch: 4 hours a month for the whole team, which also
hosts another site. When a team passes it, Vercel pauses every project in it until the
next period (see [performance](performance.md#provider-usage-snapshot)).

The Vercel CLI uses this machine's login (`pnpm dlx vercel@59.16.0 login`) or, when set,
a `VERCEL_TOKEN` environment variable for the same team. Both work for
`pnpm smoke:production`, rollback and promotion; a token from another account cannot see
the project.

## Add or update a variable

1. Declare application variables in `src/lib/env.ts`, document dummy values in
   `.env.example`, and update the README.
2. Set each active environment with `vercel env add NAME production` and
   `development`, supplying the value on stdin. Use different secrets per environment.
   Leave credentials for services that are not integrated yet unset.
3. Changing a Vercel variable affects future deployments. Deploy changes through a PR
   and run `pnpm smoke:production` after it. Never print an environment file or URL.

## Roll back

`pnpm smoke:production` rolls back automatically after a failed smoke test. Rolling back
code does not undo database migrations; all migrations must remain compatible with the
previous application version. For a manual rollback, use Vercel's dashboard
(Deployments → Instant Rollback) or an authenticated CLI:

```sh
pnpm dlx vercel@59.16.0 rollback --yes --timeout 3m
pnpm dlx vercel@59.16.0 rollback status events-platform
```

Hobby can roll back only to the immediately preceding production deployment. Never
restore or reset the production database as part of a code rollback.

## Verify a deployment

`pnpm smoke:production [full-sha]` is the normal check. To run the smoke suite directly:

```sh
BASE_URL=https://events.mr \
DEPLOYMENT_ENV=production EXPECTED_COMMIT=<full-git-sha> \
pnpm exec playwright test --config playwright.deployment.config.ts
```

The configuration requires an HTTPS URL and full expected SHA. It reuses the existing
smoke suite and adds readiness/indexing tests; no automatic retries hide failures.
Ordinary uptime checks use `/api/health` without `?db=1`, avoiding unnecessary database
wakes.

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

## Pre-launch gate

While `LAUNCH_ACCESS_KEY` is set (production, Secret, at least 32 characters), every page
shows a coming-soon screen at the address the visitor typed (private, `noindex`, never
stored by the service worker) and `robots.txt` disallows everything. API routes, cron and
static files keep working. Opening any page with `?access=<key>` once stores an HttpOnly
cookie holding a digest of the key, and that device then uses the real site for a year.

- Launch: remove the variable in Vercel and redeploy production.
- Sign every device out: change the variable and redeploy.
- `pnpm smoke:production` reads `PRODUCTION_LAUNCH_ACCESS_KEY` from `.env.local` (a
  separate name, so local development is never gated) and sends the same cookie.

## Domain and DNS

`events.mr` is registered with NEOTIC (renewal every November) and its nameservers point to
Cloudflare (free plan), where every DNS record is managed. Changing nameservers goes
through NEOTIC; records never do.

| Type  | Name                | Value / purpose                                    |
| ----- | ------------------- | -------------------------------------------------- |
| A     | `events.mr`         | `76.76.21.21` (Vercel)                             |
| CNAME | `www`               | `cname.vercel-dns.com` (Vercel, redirects to apex) |
| TXT   | `resend._domainkey` | DKIM key for Resend                                |
| MX    | `send`              | Resend bounce handling (SPF)                       |
| TXT   | `send`              | SPF for Resend                                     |
| CNAME | `rsend`             | Resend return path                                 |
| TXT   | `_dmarc`            | `v=DMARC1; p=none;` (monitor only for now)         |

The apex is canonical. Vercel permanently redirects `www.events.mr` and the former
production Vercel alias to the apex. Production sets `NEXT_PUBLIC_APP_URL` and
`BETTER_AUTH_URL` to `https://events.mr`. The production Turnstile widget allows
`events.mr`. Previews use their own Vercel URLs and credentials.

### Cloudflare proxy

Only the apex and `www` web records are eligible for proxying. Resend's records stay
DNS-only. The Free zone uses Full (strict) against Vercel's public origin certificate,
TLS 1.2 minimum, and one-year HSTS. An HTTPS redirect rule leaves
`/.well-known/acme-challenge/*` reachable on HTTP for renewal. Requests to
`/.well-known/vercel/*` pass through uncached.

Cloudflare caches hashed `/_next/static/*` assets by their origin headers. HTML,
sitemaps, APIs, localized private paths and the service worker bypass the Cloudflare
cache. Next.js and Vercel continue to own HTML caching and tag invalidation. Rocket
Loader, auto-minify, email obfuscation, automatic HTML rewrites and Cloudflare Web
Analytics are off. A Configuration Rule sets `disable_rum`, because Free zones can
inject the RUM beacon into proxied HTML even without a Web Analytics site; the strict
CSP would block it. PostHog continues to use direct EU ingestion.

The zone uses Cloudflare's built-in Free Managed Ruleset. A custom rule challenges
cross-site form POSTs on localized sign-in, sponsor inquiry and organizer application
pages. Cloudflare Free counts bursts by source IP and path on the sign-in routes.
The app's Turnstile and database-backed limits still apply. Bot Fight Mode is off
because Free cannot exempt scanner sync or other API traffic from its challenges.

Cloudflare overwrites an origin request header with the value in the production
Vercel secret `CLOUDFLARE_ORIGIN_SECRET` on HTTPS requests for the apex. The app
requires this proof before using a valid `CF-Connecting-IP`. For direct Vercel
traffic it uses the Vercel-supplied address. Audit entries store a namespaced HMAC;
system audit entries have no request IP.

From the linked project, put the zone-scoped operator token and the origin proof in
the ignored `.env.local` or the operator environment. The token needs DNS and Zone
Settings edit, Dynamic URL Redirects Write, Cache Settings Write, Config Settings
Write (Configuration Rules), Zone Transform Rules Write and Zone WAF Write. It also needs access to read bot settings, available
managed rules and Web Analytics status. Put the same proof in the production-only
Vercel secret before the deployment that will use the proxy. Supply it to the CLI
via stdin.

```sh
pnpm cloudflare:setup          # read-only configuration check
pnpm cloudflare:setup --apply  # apply settings and rules before cutover
pnpm cloudflare:setup --proxy  # recheck, proxy the two web records, wait for local DNS
pnpm smoke:production
```

Production smoke checks the canonical and localized metadata, immutable asset HIT,
HTML and service worker cache bypass, a private no-store response, an unauthenticated
scanner call reaching the app, and the sign-in widget. On a populated catalogue it
also visits a published event. The launch gate cookie lets the suite reach the
application before launch. Use the [runbook](runbook.md#bypass-the-cloudflare-proxy)
for a DNS-only recovery.

[Vercel reverse proxy guidance](https://vercel.com/docs/security/reverse-proxy) ·
[Cloudflare caching settings](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/) ·
[Cloudflare Free rate-limit fields](https://developers.cloudflare.com/waf/rate-limiting-rules/)

## Security and recovery

Public pages use a source-restricted script policy and private documents use request
nonces. Preview renders use report-only policy.
See the [security review](security-review.md) for the action and route inventory and the
[runbook](runbook.md) for incidents, encrypted backups, restores and secret rotation.
