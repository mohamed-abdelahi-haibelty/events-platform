# Observability

Unexpected errors are captured in Sentry; manual page views and sampled performance
metrics are captured in PostHog. Both integrations minimise the data they send.

## Error capture

`src/instrumentation.ts` loads the server or edge SDK only for preview and production
when `SENTRY_DSN` is set. Its `onRequestError` captures framework failures with a known
route template. `src/instrumentation-client.ts` buffers browser errors and loads
the browser SDK only once an error is queued and the page is interactive (after the load
event, on interaction or idle): error-free page views never download it. The existing boundaries
use `reportError`, which deduplicates error objects and isolates SDK failures from recovery.
The adapter is shared across independently bundled modules; server captures extend
the request lifetime with a bounded flush. Operational tags are scoped per capture.

`reportError(error, { route, locale, role, action, boundary })` accepts operational
context. The platform roles are `anonymous`, `user` and `admin`. Organizer and
scanner access are relationships. Supply a route when reporting from a server handler
or action. Unknown routes become `unknown`. Add future routes to the existing
internationalised route map.

Expected error codes, navigation control flow and browser-extension noise are dropped.
Browser network noise is ignored. Unexpected errors are sampled at 100%; traces are
disabled (0%, within the 5% ceiling), as are replay and logs. The only retained
breadcrumbs carry the scanner sync batch size. The browser
explicitly enables Sentry's event-filter integration so the configured noise lists
apply before message redaction. User-info
collection is explicitly disabled so the SDK instructs ingestion never to infer IPs.

## Outbound privacy

`src/lib/observability/privacy.ts` constructs an allowlist of fields before sending:
exception type, script frame locations and coordinates, source-map debug IDs, commit
release, environment and operational tags. Messages are replaced
entirely with `[redacted]`: arbitrary names and tokens cannot reliably be recognised
by regular expressions. Readable frames and the source code provide debugging context.

Account IDs, request bodies, cookies, headers, IPs, URL queries/hashes, arbitrary contexts, extras,
breadcrumbs, source excerpts, frame variables and custom error properties are removed.
Route tags use known templates, never raw slugs, identifiers or card tokens. Do not
add input values to reports or logger calls.

## Setup and where to look

Use a free Sentry project. Configure the following through ignored local files and
Vercel environment settings, never commit their values:

- `SENTRY_DSN`: server/edge ingestion.
- `NEXT_PUBLIC_SENTRY_DSN`: browser ingestion (public project key).
- `SENTRY_ORG`, `SENTRY_PROJECT`: project slugs for source-map upload.
- `SENTRY_AUTH_TOKEN`: build-time source-map/release credential; never public.

The Next.js compile hook uploads native Turbopack maps with Sentry CLI 3.8.2, assigns
the full commit SHA as the release and deletes uploaded browser maps. The SDK build
uploader is disabled because its extra ID injection shifts indexed-map locations.
The dedicated uploader rewrites and validates maps without modifying bundles. It reports upload failure
as a build failure. No analytics tunnel or monitoring rewrite is configured.
`NEXT_PUBLIC_APP_ENV` is derived from validated `APP_ENV` by the build; do not set it
separately. Local development and test environments do not initialise telemetry.
Vercel preview/production builds refuse missing capture or source-map settings, so
a deployment cannot silently ship with monitoring disabled.

In Sentry Issues, filter by `environment:production`, release SHA and route tag.
Verify both browser and server frames against the original source on a preview before
enabling production. Use synthetic data only, remove temporary triggers, then verify
that a synthetic email appears as `[redacted]` and no request data remains.

## Operational verification

Local privacy, route and reporter tests cover filtering, outbound field minimisation,
queueing, deduplication and SDK failure isolation. Verify live delivery and source
frames after changing SDK versions or build tooling; verify notification routing after
changing alerts. Local tests do not prove provider receipt or email delivery.

## Product analytics and adding events

`LazyAnalytics` loads the analytics runtime (schemas, Web Vitals hook and a small PostHog
transport in `src/lib/analytics/posthog.ts`) only after the load event and interaction or
idle. There is no render-blocking third-party request and no PostHog SDK: events are
posted to PostHog's public capture API (`/batch/`, `text/plain`, `keepalive`, no
credentials), with direct ingestion and no Next.js rewrite or tunnel. The host validator
rejects same-origin ingestion and Vercel deployment domains.

Nothing is captured automatically: no autocapture, automatic page views or page leaves,
dead clicks, heatmaps, performance capture, exceptions, recordings, surveys, external
scripts or feature flags. Events are anonymous and set `$process_person_profile: false`;
the identity is a random UUID per document, held in memory, with no cookie or local
storage. Do Not Track is checked before loading and on every capture. Configure the
project's IP discard setting as well. GeoIP enrichment is disabled.

The closed contract in `src/lib/analytics/events.ts` currently permits:

| Event       | Properties                                               |
| ----------- | -------------------------------------------------------- |
| `$pageview` | Known route template, locale                             |
| `web_vital` | Route, locale, metric name, finite bounded value, rating |

`AnalyticsRuntime` records one page view per committed pathname/locale change. Query
strings, hashes, slugs, titles, referrers and campaign parameters never leave the app.
Vitals use `useReportWebVitals`, sampled once per document at 10%. Performance entries,
The install funnel records `install_offer_shown` with the declared variant and
trigger, plus `install_offer_accepted`, `install_offer_dismissed`, `app_installed`
and `app_launched_standalone` without properties. During deferred startup, a
bounded in-memory queue holds these milestones for the enabled transport.

DOM elements and their text are never forwarded. Preview and production events carry
an environment and commit release. Local development/test initialise neither SDK.

Call `track` from `@/lib/analytics/track`:

```ts
track("$pageview", { route: "/contact", locale: "fr" });
```

Invalid event names or properties fail TypeScript checking, including objects held in
variables. Runtime schemas reject them too. The transport's final allowlist
(`beforeSendAnalytics`) keeps only declared properties and drops every undeclared event.

For a new feature event, add its schema to `eventSchemas`, with bounded enums, numbers
and identifiers only. Add a test for valid properties and rejection of unknown
properties and free text. Never accept arbitrary strings, names, emails, phone numbers,
answers, tokens or entire objects. Feature events are added alongside their features.

For a server event, call `trackServer(doNotTrackHeader, event, props)` from
`@/lib/analytics/server` after authorization. Pass the request's `DNT` header explicitly.
The helper validates before scheduling `after()`, then posts directly to PostHog with
a fresh anonymous UUID and a three-second timeout. Delivery failure logs only a static
event name/status and cannot fail the primary action. Never call analytics from a
cached public read or add a public ingestion route.

## Alerts and uptime

In the dedicated Sentry project, production has a new-issue email alert to the owner,
a global error-count monitor (at least 10 errors in five minutes) and an email alert
when that monitor reaches high priority. Notification throttling is 30 minutes.

One active uptime monitor checks `https://events.mr/api/health` every 10 minutes, with
a 10-second timeout, two consecutive failures before an outage (about 20 minutes) and
one success to recover. It emails the owner. Response capture and tracing are off. It
never requests `?db=1`: normal monitoring must not wake Postgres. This is about 4,320
function invocations in a 30-day month. The interval is set by CPU, not invocations: a
warm health call costs a few milliseconds, but a check that finds no warm instance pays
a cold start (about 0.6 s of CPU), and a check every minute was the largest share of
the Hobby team's monthly Fluid Active CPU before launch. Shorten the interval only once
the plan has room for it.
Only the included active monitor is used; additional monitors or paid features need
approval. No plan or billing settings are changed.

## Automated verification

`pnpm test:observability` builds with synthetic monitoring keys and reserved hosts,
then exercises both SDKs in Chromium and WebKit at 360 px in French and Arabic.
Requests are intercepted. It verifies deferred loading, page views on navigation,
early error queueing/deduplication, outbound scrubbing, disabled IP inference and DNT.
`pnpm verify` runs it after the browser suite. Its build replaces `.next`; run a
normal build again before using the ordinary local server. Stop any existing server
before rebuilding.

## Authentication privacy

The three authentication events (`sign_in_started`, `sign_in_code_sent`,
`sign_in_completed`) accept locale only. No email, code or token is an allowed
property. Better Auth logging is disabled; Next.js Server Function argument logging
is disabled because action arguments contain verification codes. Shared logger
redaction and Sentry's outbound allowlist remain in effect.
