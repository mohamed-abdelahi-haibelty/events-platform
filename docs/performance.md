# Performance and cost

The audit baseline below uses the production build with synthetic local data in
French and Arabic. The CDN status came from separate requests to the deployed
site. The mobile Lighthouse profile simulates 150 ms RTT, 1.6 Mbps and a 4× CPU
slowdown. Navigation Lighthouse reports Total Blocking Time, and field INP
comes from sampled browser interactions.

## Baseline

| Route               | Initial JS gzip | LCP, French / Arabic | Performance, French / Arabic |
| ------------------- | --------------: | -------------------: | ---------------------------: |
| Home                |       213,299 B |         927 / 933 ms |                     100 / 99 |
| Calendar            |       217,831 B |         935 / 932 ms |                    100 / 100 |
| Event detail        |       215,151 B |         939 / 931 ms |                     100 / 99 |
| City landing        |       213,091 B |       2,274 / 674 ms |                     98 / 100 |
| Domain landing      |       213,091 B |         663 / 617 ms |                     100 / 99 |
| Type landing        |       213,091 B |         650 / 819 ms |                     100 / 95 |
| Month landing       |       213,091 B |         654 / 650 ms |                      99 / 99 |
| Install guide       |       254,700 B |         761 / 700 ms |                     100 / 99 |
| Registration        |       403,643 B |         645 / 678 ms |                     100 / 99 |
| Card                |       301,352 B |     1,611 / 1,937 ms |                      74 / 94 |
| My events           |       341,176 B |     1,708 / 1,553 ms |                     98 / 100 |
| Scanner             |       409,052 B |         619 / 630 ms |                      99 / 99 |
| Organizer dashboard |       202,758 B |     1,641 / 1,513 ms |                     99 / 100 |

Home, calendar and event detail use three-run medians. The remaining rows are
single cold-browser navigations. Each French and Arabic pair loaded the same
first-load external script bytes. All routes scored 100 for accessibility. The
French card's 74 performance score included 1,554 ms of Total Blocking Time.

Home, calendar and event detail scored 100 for accessibility, best practices and
SEO in both languages. Median cached response times were 18–23 ms locally.
Every measured signed-in page exceeded the 180,000 B first-load target.

Moving install button classes to the server and using lighter client tabs
brought the install guide from 254,700 B to 224,625 B gzip in both locales,
a reduction of 11.8%. The guide suite passed on Chromium and WebKit, including
the 360 px French and Arabic layouts. The hosted preview measured 225,097 B
for each locale, under the 225,280 B limit.

Home, calendar, month and install reported prerender status on the CDN.
A taxonomy landing responded with `private, no-store` and CDN `BYPASS`. The
locale proxy opts taxonomy landings into blocking metadata to preserve HTTP 308
redirects after taxonomy merges. A partial prerender manifest entry can describe
an empty fallback shell. It is evidence of a build configuration, and response
headers and database measurements establish the actual runtime behavior.

## Hosted preview audit

Lighthouse ran three times per URL against the preview with the synthetic
dataset (mobile, simulated slow 4G). Medians after the cover-priority and
font-preload fixes:

| Route          | LCP, French / Arabic | Observed LCP, French / Arabic | Performance, French / Arabic |
| -------------- | -------------------: | ----------------------------: | ---------------------------: |
| Home           |     2,843 / 3,260 ms |                  827 / 738 ms |                      94 / 93 |
| Calendar       |     2,913 / 3,286 ms |                  877 / 776 ms |                      94 / 92 |
| Event detail   |     1,042 / 1,042 ms |                  536 / 551 ms |                      99 / 99 |
| City landing   |     1,025 / 1,035 ms |                  628 / 635 ms |                      99 / 99 |
| Domain landing |     2,768 / 3,217 ms |                  913 / 825 ms |                      95 / 93 |
| Type landing   |     1,053 / 1,007 ms |                  666 / 688 ms |                      99 / 99 |
| Month landing  |     2,772 / 3,362 ms |                  745 / 772 ms |                      95 / 92 |
| Install guide  |     3,037 / 3,098 ms |                  925 / 990 ms |                      94 / 93 |

Every URL had CLS 0, cached TTFB of 71–92 ms and 100 for accessibility, best
practices and SEO. Every public bundle stayed within its limit (install 225,148
B of 225,280 B). The 2.5 s LCP budget is not met on the eight pages above 2.5 s.
There the LCP element is an event cover, or install text that settles after
first paint. Lighthouse's simulation then counts the roughly 347 kB requested
before that paint, mostly the accepted 213 kB of initial JavaScript, at 1.6
Mbps. The browser actually painted those elements in 0.74–0.99 s. Two fixes
came from this audit: lists now prioritize the first card that has a cover
(position 0 often had none, leaving the visible cover lazy), and the display
font is no longer preloaded (Arabic home went from 4.1 s to 3.3 s). The owner
accepted the remaining gap on 2026-11-24. The local gate still enforces 2.5 s
with text-led fixtures, and the field Web Vitals dashboard tracks real p75 LCP.
Reaching 2.5 s simulated on image-led pages needs less framework JavaScript
before first paint.

After that audit, the install guide moved out of the route group that has a
loading skeleton. Its prerendered content had arrived as a hidden segment
revealed by script, so its LCP waited for React's reveal throttle, and the
guide was invisible without JavaScript. The guide now paints at first paint
(about 160 ms under 4× CPU throttling locally, down from about 450 ms), and the
local gate's install LCP no longer varies between about 1 s and 4 s.

## Provider usage snapshot

| Provider   | Observed on 2026-11-24                                                                                                     | Scope                                          |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Vercel     | 41 invocations and 4.79 s CPU in one 30-minute window. Billing totals, transfer and edge counts were unavailable on Hobby. | Linked Hobby team and project                  |
| Neon       | 3.92 CU-hours across production and development branch metadata and 34.4 MB logical production size                        | Branch sizes are separate logical measurements |
| Cloudinary | 2.31 of 25 credits, 2,114 transformations, 178.2 MB stored, 37.2 MB delivered                                              | Provider usage period                          |
| Resend     | 0 of 100 daily and 12 of 3,000 monthly                                                                                     | Current quota periods                          |
| Sentry     | 557 accepted errors and 30 client discards                                                                                 | Organization, prior 30 days                    |
| PostHog    | 1,196 stored events                                                                                                        | Project, prior 30 days                         |

The [Field Web Vitals dashboard](https://eu.posthog.com/project/348039/dashboard/1146315)
shows production p75 LCP, INP and CLS by route and locale over 30 days. Each table
includes its sample size. Arabic home p75 LCP was 3,052 ms on three samples at the
baseline, so it needs more field observations and a preview check.

### Weekly usage report

The Monday run of the daily cron emails every active administrator once per ISO
week. It reads Neon CU-hours and branch sizes, Cloudinary credits, this app's
Resend send counter (today and this month), Sentry accepted errors and PostHog
events, and compares each with its free limit. Services at 70% or more come
first and appear in bold. A provider without credentials, or one that does not
answer within 10 seconds, is listed as unavailable and never stops the run.
Vercel publishes no usage API on Hobby, so the email links to the dashboard.
Production holds a project-scoped Neon API key, a Sentry organization token, a
PostHog personal API key and the two project IDs (see `.env.example`).

## Local verification on limited memory

Run `nice -n 10 pnpm verify --lighthouse --low-resource` to serialize static
checks and use one worker for Vitest and both Playwright suites. The build,
browser tests and Lighthouse also run in sequence. Every check still runs.

## Monthly traffic projections

The volumes are scenarios for one project and one paid Vercel seat. The
projection uses the measured bundle size and seeded database footprint, plus
the operating assumptions below. Prices are in USD before taxes and exclude
other projects, build usage, restore history and exceptional egress.

| Metric per month                          | 10,000 views / 1,000 registrations | 100,000 views / 10,000 registrations | 1,000,000 views / 50,000 registrations |
| ----------------------------------------- | ---------------------------------: | -----------------------------------: | -------------------------------------: |
| Vercel edge requests                      |                            126,200 |                              873,200 |                              8,193,200 |
| Vercel transfer                           |                             3.0 GB |                              30.1 GB |                               300.5 GB |
| Vercel invocations / active CPU           |                    46,700 / 1.52 h |                      78,200 / 2.54 h |                       243,200 / 7.90 h |
| Vercel Runtime Cache reads (estimate)     |                             40,000 |                              400,000 |                              4,000,000 |
| Vercel commercial plan with Flat Rate CDN |                                $20 |                                  $20 |               $40 at the next CDN tier |
| Neon compute                              |                            15 CU-h |                              60 CU-h |                               180 CU-h |
| Neon database storage                     |                           0.054 GB |                             0.233 GB |                               1.028 GB |
| Neon estimated plan cost                  |                                 $0 |                                   $0 |                                 $19.44 |
| Resend transactional email demand         |                              4,000 |                               40,000 |                                200,000 |
| Resend estimated plan cost                |                                $20 |                                  $20 |                                   $155 |
| Cloudinary credits                        |                                2.2 |                                   13 |                                    121 |
| Cloudinary estimated plan cost            |                                 $0 |                                   $0 |                            $99 monthly |

- **Vercel.** Model eight CDN requests and 300 kB per view, three requests and
  10 kB per registration, and 43,200 monthly health checks (a check every minute, as
  planned on Pro; on Hobby before launch it runs every 10 minutes). Budget for origin
  execution on 5% of views and 117 ms active CPU per invocation. The CPU
  estimate comes from 4.79 seconds across 41 invocations in one 30-minute sample. A better CDN hit
  rate lowers CPU and Neon wakes. Around 115,000 views at the first two scenarios'
  ratio reach one million edge requests. Hobby is for personal, non-commercial
  projects. On Pro, the $20 seat includes one million requests and 1 TB under
  Flat Rate CDN. Sustained usage above that included tier can increase the
  recurring price to $40. At the 70% threshold, inspect request counts, crawler
  traffic and redundant link prefetch first. The estimate assumes compute
  stays within the $20 usage credit. [Hobby](https://vercel.com/docs/plans/hobby).
  [Vercel pricing](https://vercel.com/pricing).
  [Flat Rate CDN](https://vercel.com/changelog/flat-rate-cdn-is-now-ga-for-pro-teams).
- **Vercel Runtime Cache.** Public request-time reads use the shared cache.
  The estimate assumes four cache reads per page view; it was not measured.
  Hobby includes 1 million reads and 200,000 writes a month for the whole team
  and pauses caching when they run out, so pages fall back to the database
  rather than billing. That point is around 250,000 views. Paid reads cost
  $0.40–0.64 per million, about $2 at the highest scenario, inside the Pro
  usage credit. At 70% of the read allowance, check the Runtime Cache usage view
  and move rarely changing reads into the prerendered shell.
- **Neon.** At 0.25 CU, 60, 240 and 720 active hours yield the three compute
  scenarios. The indexed registration table used 331.2 MB for 200,000 rows.
  The storage model extends the 34.4 MB production baseline by one year of
  registrations at 1,656 bytes each. A year is a projection horizon. Operating
  limits stay at 100 CU-hours, 1 GB storage and 5 GB monthly transfer on Free
  for this project. Free storage crosses 1 GB at approximately 48,600 monthly
  registrations with that history. On Launch, 180 CU-hours at $0.106 consume
  $19.08. With continuous 0.25 CU use, storage above 2.63 GB at $0.35/GB-month
  would cross $20 before egress or restore charges. The levers are fewer
  database wakes, bounded reads and reviewing storage growth.
  [Neon pricing](https://neon.com/pricing).
- **Resend.** Plan for one code, one card and up to two reminders per
  registration. This is a demand model. Free reaches 3,000 messages at 750
  registrations under the model or sooner on a day with more than 100 sends.
  Keep the verification reserve, check the age of the outbox, and review the
  upgrade trigger when deliveries are delayed for two days running.
  [Resend pricing](https://resend.com/pricing).
- **Cloudinary.** Model four image reads averaging 30 kB each and one combined
  credit for monthly transforms and storage. That reaches 25 credits at around
  200,000 views. Watch the actual bytes by transformation, retain the fixed
  width set, and measure asset reuse before expanding variants.
  [Cloudinary pricing](https://cloudinary.com/pricing).

## Regression coverage

The full local gate asserts that the build records a prerender entry for each
public page and a partial prerender fallback for the listed dynamic public
templates in all three locales. The check reports empty prerenders explicitly.
Public bundle checks fetch each French and Arabic page, deduplicate its initial
external scripts, and verify the smaller of its recorded starting size plus
10% and the 220 KiB ceiling. A production-build integration check makes two
anonymous requests per warmed public URL and asserts zero SQL statements. An
explicit readiness request proves the statement counter is active before each
run. The counter records one byte per statement in a temporary file in test
mode. Lighthouse enforces the 2.5 s public LCP target on the same routes.

Signed-in pages need a session, so `scripts/verify-route-bundles.ts` measures
them from the build output after the prerender check. It sums the gzip size of
the polyfill, the root scripts and every segment entry chunk the build records
for the route. That includes error and not-found segments, so it reads 5–9 kB
above the delivered-document count. Each route fails when it grows more than
10% over its reference. Raising a reference is an explicit budget change.

| Signed-in route     | Build reference (gzip) | Fails above |
| ------------------- | ---------------------: | ----------: |
| Registration        |              408,498 B |   449,347 B |
| Card                |              306,207 B |   336,827 B |
| My events           |              348,695 B |   383,564 B |
| Scanner             |              418,032 B |   459,835 B |
| Organizer dashboard |              210,465 B |   231,511 B |

The 180 kB signed-in target is below the shared framework alone: the organizer
dashboard, which keeps its data on the server, measures 202,758 B in the
delivered document. Signed-in pages therefore hold their measured size instead.
On the registration page, the largest page-specific libraries are phone number
validation (about 29 kB gzip), class merging for the shared form components
(about 28 kB), client-side schema validation (about 37 kB across two chunks) and
the toast library. Removing any of them changes validation or styling
behavior, so they are levers for a later change, not trims.

The client-reference manifest lists code reachable from the route, including
branches that render only in some states. It complements the initial-script
byte count, which measures the script files listed in the delivered document.
That count includes the 39.6 kB legacy polyfill reference. Current mobile
browsers skip it. The conservative gate still counts the reference, preserving
the established measurement.

| Route                               | Client entries and purpose                                                                                                                                                                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| All                                 | `LazyAnalytics` schedules consent-aware telemetry. `PwaRuntime` manages the service worker and updates. `InstallRuntime` listens for browser install events. `OfflineBanner` tracks network state, `LazyToaster` loads notification UI, and error boundaries handle client recovery. |
| Localized public and account shells | `LanguageLinks`, `NavLink`, `HeaderHomeLink` and `InstallLink` use the active route or browser context for navigation.                                                                                                                                                               |
| Home and landings                   | `CardClickTracker` captures event-card clicks.                                                                                                                                                                                                                                       |
| Calendar                            | `FilterSheet` applies URL changes in place. `DateField` provides the date picker. `InstallBannerClient` checks local visit and dismissal history. Event cards use the same click tracker.                                                                                            |
| Event detail                        | `EventAnalytics` records the view. `ShareSheet` uses the Web Share API and clipboard.                                                                                                                                                                                                |
| Install guide                       | `InstallGuideTabs` handles keyboard navigation, platform detection, copying the URL and the native install prompt.                                                                                                                                                                   |
| Registration                        | `ProfileForm` completes a missing profile. `RegistrationForm` handles consent, questions and submission state. `RegisteredCardLink`, `InstallOffer` and `PushOffer` react to a successful registration.                                                                              |
| Card                                | `CardActions` opens the enlarged QR, prints or saves the card. `CardOfflineStatus` reports the saved copy. `PrintedOn` and `AnimatedCardStamp` read device time and animation state. `CancelRegistration` manages confirmation and mutation state.                                   |
| My events                           | `MyCards` syncs private offline copies. `CancelRegistration` manages cancellation. `MyEventsTracker` reports account views. `NotificationBell` manages the inbox overlay.                                                                                                            |
| Scanner                             | `Scanner` operates the camera and IndexedDB queue. `CheckInButton`, `CheckInSearch` and `WalkInForm` handle manual check-in interactions. Push and install offers depend on device state.                                                                                            |
| Organizer dashboard                 | Navigation state and route progress remain interactive. Dashboard data and sections render on the server.                                                                                                                                                                            |

## Seeded query measurements

The temporary database held 350.6 MB including indexes at the target volume.
Four representative read plans had the following execution times. Every plan
used indexes to select the relevant events and registrations.

| Read                                    | PostgreSQL execution | Largest access path                          |
| --------------------------------------- | -------------------: | -------------------------------------------- |
| Calendar page and translation selection |              77.4 ms | Indexed events and translation bitmap lookup |
| Event registrant list                   |              17.5 ms | Ordered registration index scan              |
| Scanner manifest page                   |              25.4 ms | Event-filtered registration bitmap lookup    |
| Capacity reconciliation                 |               1.4 ms | Registration index-only count                |

The Neon role rejected changing the slow-statement logging setting
(SQLSTATE 42501). These read plans cover the sampled statements, and full-suite
slow-query coverage still needs a provider-supported logging mechanism.

## Hosted workload evidence

The preview carried the full synthetic dataset and sent mail only to its test
mailbox. The registration rush delivered 300 confirmations and 200
`EVENT_FULL` results over 50 seconds, with no unexpected HTTP or application
result. Registration p95 was 464 ms. The database counter and confirmed row
count both returned 300. PostgreSQL peaked at 36 client backends out of 112
during sampled observations. The application pool limit remains five per
function instance.

The browsing driver completed 272 requests and dropped 29 scheduler slots at
the original 10-VU limit. All completed requests succeeded and returned
`HIT` or `PRERENDER`, with p95 TTFB of 296 ms and 56 MB total transfer. The
Neon activity timestamp advanced during the burst. Vercel recorded 560 function
invocations and 38.8 CPU seconds in the one-minute bucket containing the
browsing burst and the start of the registration rush. The driver then
warmed six preview routes until each returned `HIT`, waited for the Neon
compute to become idle, and repeated the burst. All 282 completed
requests returned genuine CDN `HIT` headers and p95 TTFB was 288 ms. Neon
returned to active during the burst and the driver dropped 19 slots.

The cause was the cache layer, not the CDN. Event pages read the current time
and the calendar reads its query string, so Vercel serves the cached shell and
runs a function to finish each response. Plain `use cache` entries live in one
function instance's memory, and a new instance queried the database again.
Public request-time reads now use `use cache: remote`, the Vercel Runtime Cache
shared by all instances. After this change the driver warmed the same six URLs,
waited 420 seconds, and Neon reported the compute idle before the burst. All 295
completed requests returned `HIT`, p95 TTFB was 313 ms, and the compute stayed
idle with an unchanged last-activity time until after the burst. The load
generator dropped 6 of 301 scheduled slots on the laptop; no request failed.

Separate repeat requests to 30 URLs on the preview returned `HIT` on 24.
The six French and Arabic city, domain and type landing URLs returned
`BYPASS` and sent private cache headers.

The 30-minute event-day workload passed. Five devices synced 2,000 offline
manual check-ins over 100 batches while the organizer list made 60 reads.
Postgres independently counted 2,000 distinct live check-ins. The 160 workload
requests completed without HTTP failures, dropped iterations or unexpected outcomes.

## Isolated load exercise

Run `tests/load/seed.ts` against a temporary Neon schema-only branch and a fresh
`launch_audit` database within it. Apply normal migrations and baseline seed
first. The command requires `APP_ENV=preview`, `E2E_TEST_MODE=1`, the isolated
direct URL for seeding, and the matching pooled URL for application traffic.
Assign those preview-only settings and a fresh authentication secret to the
preview. Test mailbox mode keeps synthetic email away from Resend. Budget the
2,000 events and 200,000 registrations at about 351 MB plus WAL headroom.

Before the exercise, verify quota headroom and allow up to 5,000 requests and
2 GB transfer. Generate cookies and capture a genuine registration request from
the preview UI using a disposable sample account. Keep the generated fixture
file in a private temporary directory. Only the local k6 process needs its
contents.

```sh
node --env-file="$AUDIT_ENV_FILE" --import tsx tests/load/seed.ts
node --env-file="$AUDIT_ENV_FILE" --import tsx tests/load/fixtures.ts
LOAD_SCENARIO=browsing k6 run --quiet tests/load/traffic.js
LOAD_SCENARIO=registration k6 run --quiet tests/load/traffic.js
LOAD_SCENARIO=eventDay k6 run --quiet tests/load/traffic.js
node --env-file="$AUDIT_ENV_FILE" --import tsx tests/load/check-results.ts eventDay
```

Set `BASE_URL` and `LOAD_FIXTURES` for the fixture command, then export the same
`LOAD_FIXTURES` path to k6. The browser burst warms six known URLs, waits for the
compute to suspend, and tests CDN hit rate and TTFB. The registration rush
targets 300 confirmed and 200 full responses in 50 seconds. Event day submits
five device streams of manual offline check-ins and reads the organizer's live
list every 30 seconds. Sample database connections by running
`check-results.ts connections` during the rush, then verify its database count
with `check-results.ts registration`. Compare Neon state before and after the
anonymous burst using the provider API. Remove the preview credentials and
disposable branch on completion.

Deploy the preview from a clean `git worktree` of the branch with
`vercel deploy --target preview` and deployment-scoped `-b`/`-e` database
values. A deploy from the main checkout would upload untracked local files, and
branch-scoped preview variables do not reach CLI deployments. The runtime role
must be able to read the seeded database.

On 2026-12-07, after the move to the new Vercel team, a 30-minute sample showed what
drives Fluid Active CPU before launch: a warm `/api/health` call costs about 7 ms, but
the first call after an idle gap costs about 590 ms, and one cold event-page render
about 1.26 s. Cold starts, not request work, dominate. The uptime monitor therefore
checks every 10 minutes instead of every minute (see
[observability](observability.md#alerts-and-uptime)).

## Weekly database export budget

Vercel Hobby with Fluid Compute allows 300 seconds for the backup function. The job
uses a 240-second streaming deadline and caps each encrypted archive at 100 MiB.
Eight retained archives plus one in flight occupy at most 900 MiB of the 1 GB
Hobby Blob allowance. The dedicated store stays within the free operation and
transfer budgets at one write per week.

On 2026-11-24 the production application database measured 10,928,128 bytes in
Postgres, including indexes and catalogues. COPY exports table rows, so this
measurement provides a baseline for tracking growth. Review the weekly method at
50 MiB encrypted or 120 seconds elapsed, then measure again with the current data
mix before increasing either cap. Export size, transfer throughput and restore
time determine when to move to a longer-running backup worker.
[Vercel Blob limits](https://vercel.com/docs/vercel-blob/usage-and-pricing),
[Vercel Function limits](https://vercel.com/docs/functions/limitations)
