# Observability

The Sentry adapter is implemented. Live service verification and alert configuration
are pending authenticated project access; do not treat local tests as proof of delivery.

## Error capture

`src/instrumentation.ts` loads the server or edge SDK only for preview and production
when `SENTRY_DSN` is set. Its `onRequestError` captures framework failures with a known
route template. `src/instrumentation-client.ts` buffers early browser errors and loads
the browser SDK after the load event, on interaction or idle. The existing boundaries
use `reportError`, which deduplicates error objects and isolates SDK failures from recovery.

`reportError(error, { route, locale, role, action, userId, boundary })` accepts operational
context. Role means the platform role (`anonymous`, `user`, `admin`); organizer and
scanner access are relationships. User context is a UUID only and is scoped to each
capture. Provide a route when reporting from a server handler or action; unknown
routes become `unknown`. Add future routes to the existing internationalised route map.

Expected error codes, navigation control flow and browser-extension noise are dropped.
Browser network noise is ignored. Unexpected errors are sampled at 100%; traces are
disabled (0%, within the 5% ceiling), as are replay, logs and breadcrumbs.

## Outbound privacy

`src/lib/observability/privacy.ts` constructs an allowlist of fields before sending:
exception type, script frame locations and coordinates, source-map debug IDs, commit
release, environment, operational tags and a UUID user id. Messages are replaced
entirely with `[redacted]`: arbitrary names and tokens cannot reliably be recognised
by regular expressions. Readable frames and the source code provide debugging context.

Request bodies, cookies, headers, IPs, URL queries/hashes, arbitrary contexts, extras,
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

The Next.js build wrapper uploads source maps when the token exists, assigns the full
commit SHA as the release and deletes uploaded browser maps. It reports upload failure
as a build failure. No analytics tunnel or monitoring rewrite is configured.
`NEXT_PUBLIC_APP_ENV` is derived from validated `APP_ENV` by the build; do not set it
separately. Local development and test environments do not initialise telemetry.

In Sentry Issues, filter by `environment:production`, release SHA and route tag.
Verify both browser and server frames against the original source on a preview before
enabling production. Use synthetic data only, remove temporary triggers, then verify
that a synthetic email appears as `[redacted]` and no request data remains.

## Verification status

Local privacy, route and reporter tests cover filtering, outbound field minimisation,
queueing, deduplication and SDK failure isolation. Live preview delivery, source-map
symbolication, production alert email and uptime checks still need service access.
