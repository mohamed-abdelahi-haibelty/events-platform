# Performance and cost

The audit baseline below uses the production build with synthetic local data in
French and Arabic. The CDN status came from separate requests to the deployed
site. The mobile Lighthouse profile simulates 150 ms RTT, 1.6 Mbps and a 4× CPU
slowdown. Navigation Lighthouse reports Total Blocking Time, and field INP
comes from sampled browser interactions.

## Baseline

| Route                        | Initial JS gzip | Median LCP, French / Arabic | Performance, French / Arabic |
| ---------------------------- | --------------: | --------------------------: | ---------------------------: |
| Home                         |       213,299 B |                927 / 933 ms |                     100 / 99 |
| Calendar                     |       217,831 B |                935 / 932 ms |                    100 / 100 |
| Event detail                 |       215,151 B |                939 / 931 ms |                     100 / 99 |
| City, domain, type and month |  213,091 B each |                             |                              |
| Install guide                |       254,700 B |                             |                              |
| Registration                 |       403,643 B |                             |                              |
| Card                         |       301,352 B |                             |                              |
| My events                    |       341,176 B |                             |                              |
| Scanner                      |       409,052 B |                             |                              |
| Organizer dashboard          |       202,758 B |                             |                              |

Home, calendar and event detail scored 100 for accessibility, best practices and
SEO in both languages. Median cached response times were 18–23 ms locally.
Every measured signed-in page exceeded the 180,000 B first-load target.

Home, calendar, month and install reported prerender status on the CDN.
A taxonomy landing responded with `private, no-store` and CDN `BYPASS`. The
locale proxy opts taxonomy landings into blocking metadata to preserve HTTP 308
redirects after taxonomy merges. A partial prerender manifest entry can describe
an empty fallback shell. It is evidence of a build configuration, and response
headers and database measurements establish the actual runtime behavior.

## Provider usage snapshot

| Provider   | Observed on 2026-11-24                                                                           | Scope                                          |
| ---------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| Vercel     | Billing usage gave 404. The 30-day metrics API requires Observability Plus.                      | Linked Hobby team and project                  |
| Neon       | 3.92 CU-hours across production and development branch metadata; 34.4 MB logical production size | Branch sizes are separate logical measurements |
| Cloudinary | 2.31 of 25 credits; 2,114 transformations, 178.2 MB stored, 37.2 MB delivered                    | Provider usage period                          |
| Resend     | 0 of 100 daily; 12 of 3,000 monthly                                                              | Current quota periods                          |
| Sentry     | 557 accepted errors; 30 client discards                                                          | Organization, prior 30 days                    |
| PostHog    | 1,196 stored events                                                                              | Project, prior 30 days                         |

The [Field Web Vitals dashboard](https://eu.posthog.com/project/348039/dashboard/1146315)
shows production p75 LCP, INP and CLS by route and locale over 30 days. Each table
includes its sample size. Arabic home p75 LCP was 3,052 ms on three samples at the
baseline, so it needs more field observations and a preview check.

## Local verification on limited memory

Run `nice -n 10 pnpm verify --lighthouse --low-resource` to serialize static
checks and use one worker for Vitest and both Playwright suites. The build,
browser tests and Lighthouse also run in sequence. Every check still runs.
