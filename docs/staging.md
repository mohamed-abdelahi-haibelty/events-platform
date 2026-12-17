# Staging

`https://staging.events.mr` is a long-lived copy of the application for acceptance
testing by the owner and the client before launch. It runs the same code as production
with its own database, its own Turnstile widget, its own push keys and realistic demo
data. Production is never seeded with demo data.

## How it is built

| Part         | Staging                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------- |
| Code         | A Vercel **preview** deployment of `main`, aliased to `staging.events.mr`                      |
| Environment  | The Vercel **Preview** variables (`APP_ENV=preview`); no other previews exist                  |
| Database     | Neon branch `staging`, child of `production`, with its own role password                       |
| DNS          | Cloudflare CNAME `staging` → `cname.vercel-dns.com`, **DNS only** (not proxied)                |
| Auth URL     | `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` = `https://staging.events.mr`                      |
| Email        | Real Resend sends from `noreply@events.mr`, only to `EMAIL_ALLOWLIST`                          |
| Turnstile    | Widget `events-platform-staging` (hostname `staging.events.mr` only)                           |
| Push         | Staging-only VAPID key pair (`VAPID_*` on Preview)                                             |
| Indexing     | Previews send `noindex` on every response and disallow everything in `robots.txt`              |
| Vercel login | Deployment Protection is off for previews so the staging domain opens without a Vercel account |

Production protections that do **not** apply on staging: the Cloudflare proxy rules
(WAF form challenge, sign-in burst rate limit, origin proof), the pre-launch gate, the
daily and backup crons (Vercel runs crons on production only). The application's own
protections (Turnstile, per-email and per-IP limits, authorization) behave as in
production.

A preview uses its deployment address for authentication unless `BETTER_AUTH_URL` is set
(`src/lib/auth/base-url.ts`); staging sets it so sign-in and Turnstile accept the staging
hostname.

## Who can sign in

Sign-in codes reach only the addresses in the Preview `EMAIL_ALLOWLIST`. Before someone
tests, add their address:

```sh
vercel env rm EMAIL_ALLOWLIST preview --yes
printf '%s' "a@x.com,b@y.com,…" | vercel env add EMAIL_ALLOWLIST preview --sensitive
```

then redeploy staging (below). Demo accounts use `example.test` addresses: their queued
notices are closed as suppressed, so they never bounce against the `events.mr` sender.
Every email the showcase seed queues while it runs (the testers' registration cards and
cancellation for the seeded registrations, capacity notices) is suppressed the same way,
so a reseed sends testers nothing; mail they trigger themselves afterwards goes out.

## Demo data

`pnpm db:seed-showcase` fills staging with fictional, realistic content in French and
Arabic: 9 organizations (7 approved with logos, 2 pending), 33 hand-written events and 48
generated ones across 14 cities, 320 demo participants, about 2,900 registrations made
through the real registration service, check-ins on past days, active and requested QR
options, scan-agent grants and sponsor messages for each tester group. The catalogue leans on lively events
(concerts, DJ nights, comedy, food festivals, games, sport, fireworks) so the interface
is judged with colourful content. Every event has its own cover, never reused: 81
public-domain photos (`scripts/assets/showcase/CREDITS.md`) uploaded once to
`preview/event_cover/showcase-*`. An asset that already exists is not re-uploaded, so a
changed image needs a new file name.

The command takes one to four **tester groups**, given on the command line and never
committed. A group is one person's four accounts (admin, organizer, scan agent,
participant), usually Gmail "+" aliases of their own address (`name+admin@gmail.com`,
`name+org@…`, `name+agent@…`, `name+client@…`), which all reach the same inbox. Groups
are separated by `;`:

```sh
APP_ENV=preview DATABASE_URL=… DATABASE_URL_UNPOOLED=… NEXT_PUBLIC_APP_URL=https://staging.events.mr \
SHOWCASE_EMAILS="a+admin@x,a+org@x,a+agent@x,a+client@x;b+admin@y,b+org@y,b+agent@y,b+client@y" \
pnpm db:seed-showcase
```

Every group gets the same experience, so several people can test every role at once:

| Account     | What it has                                                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Admin       | The admin area: two pending organizations, a submitted event, a paid-option request                                                                                                                                      |
| Organizer   | Its own approved organization (groups 1–4: Sahel Culture, Nouakchott Tech Hub, Campus Live, Street Food Fest) with an event running this week (QR scanning active, sponsor messages), past events with check-ins, drafts |
| Scan agent  | The door of the live festival, the next big festival and its own organizer's live event                                                                                                                                  |
| Participant | Upcoming, live, attended and cancelled registrations                                                                                                                                                                     |

An account owns at most one organization, so organization creation and review are
tested from a fresh account: the person's plain address (also in the allow-list)
creates an organization, then their admin account approves or rejects it.

It refuses any `APP_ENV` other than `preview`. Re-running keeps existing rows.

Dates are relative to the seed run (a festival is live today, others are next week or
last month). Before a new test round, reset and reseed so the dates are fresh:

```sh
neonctl branches reset staging --parent --project-id sweet-pond-21815206
# reset restores the parent's role password: reset it again and update the Preview URLs
pnpm db:migrate && pnpm db:seed && pnpm db:seed-showcase   # with the staging variables
```

## Deploy

Staging is redeployed by hand from a clean, up-to-date copy of `main`
(`vercel.json` builds `main` only; the build migrates and seeds the staging database).
Deploy an export of the tracked files, not the working folder, and upload it as one
archive:

```sh
git switch main && git pull
dir=$(mktemp -d)
git archive main | tar -x -C "$dir" && cp -R .vercel "$dir"/
(cd "$dir" && vercel deploy --archive=tgz)   # a preview deployment; prints its URL
vercel alias set <deployment-url> staging.events.mr
rm -rf "$dir"
```

Why: `vercel deploy` from the working folder also uploads ignored local output (build
caches, test and Lighthouse reports), more than 10,000 files. The upload is slow and can
abort, and the free plan allows about 5,000 file uploads per day, so failed attempts can
block deploys until the next day. The export holds only tracked files, and
`--archive=tgz` sends them as a single upload.

`staging.events.mr` is not a project domain, so production deployments never touch it.
Cloudflare serves it DNS-only (CNAME `cname.vercel-dns.com`), so the alias above is the
only step; the domain itself stays registered on the Vercel team.
