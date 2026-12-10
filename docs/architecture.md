# Architecture

## Stack

| Layer          | Technology                                      | Role                                                                | Status  |
| -------------- | ----------------------------------------------- | ------------------------------------------------------------------- | ------- |
| Framework      | Next.js 16 (App Router) + React 19 + TypeScript | Rendering, routing, Server Actions, route handlers                  | Built   |
| Caching model  | Cache Components (`cacheComponents: true`)      | Partial prerendering, `use cache`, `cacheTag`                       | Built   |
| UI             | Tailwind CSS v4 + shadcn/ui                     | Components implementing the design system                           | Built   |
| Validation     | Zod                                             | Every external input: forms, actions, handlers, env                 | Built   |
| Dates          | date-fns + `@date-fns/tz`                       | UTC storage and computation, time zones at the edge                 | Built   |
| i18n           | next-intl                                       | fr (default), ar (RTL), en; locale-prefixed routes                  | Built   |
| Database       | Neon Postgres + Drizzle ORM                     | All relational data                                                 | Built   |
| Auth           | Better Auth 1.7.22 (Drizzle adapter)            | Email-code sign-in, sessions, roles, suspension                     | Built   |
| Email          | Resend + React Email                            | Codes, cards, workflow notices and event reminders                  | Built   |
| Media          | Cloudinary                                      | Event covers, logos, card artwork, private documents                | Built   |
| PWA            | Serwist + Web App Manifest                      | Installability, offline cards and scanner                           | Built   |
| Client storage | IndexedDB (`idb`)                               | Offline cards, scanner manifests and check-in queues                | Built   |
| Monitoring     | Sentry, PostHog                                 | Deferred error capture, private source maps, typed manual analytics | Built   |
| Hosting        | Vercel Fluid compute                            | Git deploys of `main`, migrations in the build, smoke and rollback  | Built   |
| Edge           | Cloudflare                                      | DNS, TLS, WAF on the custom domain                                  | Defined |
| Tests          | Vitest, Testing Library, Playwright             | Unit, integration, end-to-end                                       | Built   |

Exact versions are pinned in `package.json` and `pnpm-lock.yaml`. Always check a
library's documentation for the installed version; Next.js ships version-matched docs
in `node_modules/next/dist/docs/`.

Vercel functions and the database run in the same region (default: Frankfurt,
`fra1` / `aws-eu-central-1`, the closest pairing to Mauritania).

## Boundaries

| Path                            | Contains                                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/app/`                      | Routes only: layouts, pages, route handlers, metadata. No business rules or SQL.               |
| `src/app/[locale]/(public)/`    | Anonymous static pages (about, contact, legal) with a route loading state                      |
| `src/app/[locale]/(catalogue)/` | Home and calendar: same public shell, rendered per request from cached reads, no loading state |
| `src/app/[locale]/(account)/`   | Signed-in participant area; never cached across users                                          |
| `src/app/[locale]/organizer/`   | Organizer workspace                                                                            |
| `src/app/[locale]/admin/`       | Administrator console                                                                          |
| `src/app/[locale]/scan/`        | QR and manual scanner workspace                                                                |
| `src/app/[locale]/dev/`         | Development-only pages (design system, form, skeleton and error demos); 404 in production      |
| `src/app/[locale]/[...rest]/`   | Unknown addresses: answers 404 with the translated not-found page                              |
| `src/proxy.ts`                  | Locale negotiation only; never a security boundary, never a database call                      |
| `src/app/api/`                  | Route handlers: auth, cron, scanner sync, uploads, webhooks, health                            |
| `src/features/<domain>/`        | One folder per domain: `queries.ts`, `actions.ts`, `schemas.ts`, `lib/`, `components/`         |
| `src/db/`                       | Drizzle schema, migrations, client, seed: the only place tables are defined                    |
| `src/lib/`                      | Cross-cutting infrastructure: env, config, i18n, auth, authorization, email, cache             |
| `src/components/ui/`            | shadcn/ui generated components                                                                 |
| `src/components/`               | Shared presentational components                                                               |
| `src/sw/`                       | Service worker and offline logic                                                               |
| `src/messages/`                 | Translation catalogues                                                                         |
| `tests/`                        | Integration and end-to-end tests; unit tests sit beside the code                               |

Domains: `events`, `registrations`, `checkin`, `organizers`, `taxonomy`, `cards`,
`options`, `reports`, `support`, `privacy`, `admin`.

**Dependency direction** (enforced by ESLint): `app → features → lib / db`. A feature may
import another feature's `queries.ts` or `lib/`, never its components or actions. `lib`
never imports from `features` or `app`.

The visual system includes five skeleton tones, delayed route progress, a responsive
sign-in brand panel and shared table-based email patterns. Public pages remain
prerendered without database access; home and calendar render per request from cached reads. Card artwork templates are static files; card
rendering is still planned.

## Built so far

- Web push and the in-app notification list for participants, organizers, scan agents
  and administrators use VAPID keys and a sibling
  `push_outbox` drained by the daily job and `kickOutbox()`, pure sending rules (category,
  quiet hours, three a day, expiry), the bell and Account → Notifications. See
  [notifications](notifications.md).
- Administrator console: overview with queue counts, organizer verification queue and
  review, audited decisions with reasons, admin-only private-document links, daily
  summary email and document retention. See [administrator console](admin.md).
- Installable app: manifest, icons, a Serwist-runtime service worker bundled after the
  build, network-first public pages (never a response for a session, marked by the
  proxy), network-only signed-in pages and API, a precached offline page, a user-chosen
  update, and offline hooks cleared on sign-out. The localized install guide and
  automatic offers use browser-local preferences. The standalone entry verifies
  the session and redirects with private response headers. See [installable app](pwa.md).

- Cloudflare edge configuration for the canonical production domain. Cache only
  immutable Next.js assets at Cloudflare. Application rate limits and sensitive
  audit entries share the trusted visitor address resolver. Preview stays on Vercel.
- Public SEO: shared metadata, escaped JSON-LD, city/domain/type/month landings,
  cached bounded sitemap reads, indexing headers and brand icons. Landing data is
  tagged with the public list and taxonomy; no private data enters these caches.
  Preview Lighthouse is a separate contributor-required check. See [SEO](seo.md).

- Private profile onboarding and editing, optional interests, preferences and code-verified
  email changes. Server-owned generated user fields and a foreign-keyed interests table;
  safe actions authorize the caller, replace interests atomically and never rewrite
  registration snapshots. Profile reads remain request-only. See [profiles](profile.md).

- Taxonomy: `domains`, `event_types` and `cities` with names in three languages, seeded
  on every deployment; `use cache` list and slug-lookup queries tagged `taxonomy`
  (first tag helper in `src/lib/cache/tags.ts`); slug, merge-resolution and merge rules.
  The admin console records first use and merges taxonomy references transactionally.
  See [taxonomy](taxonomy.md).

- Email-code authentication, managed Turnstile, fixed-window database limits, encrypted
  session-cookie cache with fresh user authorization, protected layouts, audit log and
  administrator seed. See [authentication](authentication.md).

- Email: Resend through its REST API (timeout, typed results) and React Email
  templates with a shared right-to-left-aware layout; `sendNow` for verification codes,
  `enqueue` into `email_outbox` inside the caller's transaction, `drainOutbox` with
  `FOR UPDATE SKIP LOCKED`, a per-day send count in `email_daily_usage` (no daily cap on
  Resend Pro), priority, backoff and five attempts. `kickOutbox()` sends a few rows after
  the response, newest first; `/api/cron/daily` (cron secret, once a day) drains and purges. Preview
  emails only the allow-list; development and tests use the `test_mailbox` table, which
  never exists in production. See [email](email.md).

- Observability: Sentry server/edge hooks and a deferred browser SDK; outbound
  allowlists, expected-error filtering, source-map upload, release/environment tags.
  PostHog loads after interaction/idle for manual views and 10% sampled Web Vitals;
  schema-validated events, DNT and after-response server capture. See
  [observability](observability.md).

- App shell: a layout per area (public, account, organizer, admin, scanner) with the
  mobile bottom bar or desktop top bar / sidebar, a skip link, an information menu and copyright line, optional developer credit on public/account pages,
  an error boundary and a loading skeleton per area, a global error page and a
  translated 404. Private areas require a session; the administrator area also requires the current admin role.
  About, contact, privacy policy (`PRIVACY_POLICY_VERSION`) and terms are placeholders.
  See [app shell](app-shell.md).
- Error handling: the error catalogue with HTTP statuses and translations, `Result` and
  `ActionResult`, `AppError`, `createSafeAction` (parse → guard → handler → typed,
  translated result; unexpected errors reported with input keys only), `useActionForm`,
  the HTTP error response, the structured logger with key redaction, `reportError`,
  the offline banner and toasts. See [error handling](error-handling.md).

- Internationalisation: next-intl with French (default), Arabic and English.
  `src/app/[locale]/layout.tsx` is the single root layout and sets `<html lang dir>`;
  the locale is a root parameter, so locale pages are fully prerendered. `src/proxy.ts`
  negotiates the locale (cookie, then `Accept-Language`, then French) and matches pages
  only. Catalogues, typed navigation, formatters, `getLocalized`, the language switcher
  and `pnpm i18n:check` are described in [internationalisation](i18n.md).

- Design system: tokens in `src/app/globals.css` (light theme), Latin fonts through
  `next/font/google` and the Arabic font through `next/font/local`, applied only on Arabic
  subtrees. shadcn/ui components restyled, shared components in `src/components/`, and
  the `/fr/dev/ui` reference page (404 in production). See [design system](design-system.md).

- Deployment: Vercel's Git integration builds `main` only (other branches are skipped
  by `ignoreCommand`) and runs direct-URL migrations before serving code.
  `pnpm smoke:production` validates readiness and the exact commit after each merge and
  rolls back on failure. Node 24, Fluid and Frankfurt are configured; see
  [deployment](deployment.md).

- `src/lib/env.ts`: validates every environment variable with Zod when the app starts
  (it is imported by `next.config.ts`). It exposes `publicEnv` (safe in the browser) and
  `serverEnv` (throws if read in the browser), and reports every problem in one message
  without printing values.
- `src/lib/config.ts`: product constants (`APP_NAME`, locales, default time zone
  `Africa/Nouakchott`, default country `MR`).
- `GET /api/health`: returns `{ status: "ok", commit }`. It runs on every request
  (`connection()`), so it is never served from a prerendered response. The commit comes
  from `VERCEL_GIT_COMMIT_SHA` on Vercel, or `git rev-parse HEAD` locally, inlined at
  build time by `next.config.ts`.

- Database foundation: Neon Free / Postgres 17 in Frankfurt, production and development
  branches at fixed 0.25 CU with five-minute idle suspension.
- `src/db/index.ts` exports a server-only Drizzle `db` and `withTransaction`. One
  five-connection pool per instance uses Neon's pooled URL and `attachDatabasePool`;
  development hot reloads reuse it. Idle timeout is five seconds; connection, statement
  and idle-transaction timeouts are ten seconds. No connection opens on import.
- Direct `DATABASE_URL_UNPOOLED` is reserved for migrations, Studio and seed. Runtime
  `DATABASE_URL` is required on first database access; a build and default liveness
  check work without database configuration. The opt-in `?db=1` health probe reads
  only a metadata key, with a generic 503 on failure and `no-store` on every response.
  Health is a public infrastructure exception to feature authorization; it exposes no
  account, configuration or schema details. Normal traffic must not poll readiness.
- Generated migrations, a repeatable seed marker and shared UUID v7/timestamptz
  helpers establish the schema workflow. Integration runs migrate a fresh disposable
  database once, truncate between tests, close pools and drop the database at teardown. They
  accept only an explicit loopback test database, never a Neon branch.

- Test harnesses: Vitest unit/component and serial real-Postgres integration projects;
  v8 enforces 90% line and branch coverage for business rules and QR helpers. Playwright
  exercises home and health on mobile Chromium and WebKit against a production build.
- Quality gate: the GitHub Actions **Quality gate** workflow runs on every pull request
  (static checks, dependency audit, unit and integration tests, one build shared by four
  browser shards, warm-cache and Lighthouse budgets, monitoring suite, in parallel jobs),
  and the `main` ruleset requires it. `pnpm verify` runs the same checks on one machine.
  Weekly grouped dependency updates are configured.

Organizer/event foundations are built: constrained tables, immutable published URLs,
actor-specific status rules, one registration-state helper, timezone-aware days and
private ownership queries. Synthetic fixtures run only in development and preview.
See [events and organizers](events.md). The public home and calendar are built (URL
filters, cached keyset list, "For you"), as are event pages and public organizer pages;
event authoring is built (step editor with autosave, review with a preview of the
public page, submission, withdrawal, cancellation, duplication; see "Event authoring" in
events.md), and so is moderation (`/admin/moderation`: publish, return, confirm a
re-check, unpublish, cancel; each decision audited in its transaction and followed by
tag invalidation of every public view of the event; see admin.md). Events added by
administrators (no registered organizer, a stated source, any of four main-button modes)
and their claims are built: `src/features/claims` holds the claim rules, the claim
action and the review; approving a claim transfers the event in one audited
transaction. Organizer applications are built: one organizer per user,
supporting documents in `organizer_documents` (authenticated Cloudinary assets), a
request page of its own ("Ma demande organisateur"), a workspace whose pages render only
for an approved owner, and verified names changed only through an administrator's
decision (`organizer_name_requests`).
The registration engine is built (no screens yet): `src/features/registrations` holds the
`registrations` table rules, the register and cancel services (one transaction each,
event row locked first) and their Server Actions; see [registrations](registrations.md). My events
(`/registrations`) lists the participant's registrations in two keyset-paginated tabs
(event time zone) and offers cancellation from the list, the card page and the card
email's signed-in link. Cancelling an event queues one low-priority email per confirmed
registrant: a bounded batch in the cancelling transaction, the rest by the daily step
`event-cancelled-notices`. Organizers have an event dashboard and a live registrant
list with audited, streamed Excel/CSV exports that read only the consented snapshot
(see [registrations](registrations.md#registrant-list-and-export-built)).
On-site check-in is built in `src/features/checkin`: `check_ins` (one live row per
registration and event day, removed rows kept as history, device `client_uuid` unique),
pure day and decision rules shared with the scanner, a check-in service that
locks the event row in share mode, and walk-ins that take the same conditional counter
update as online registration (see
[registrations](registrations.md#on-site-check-in-and-walk-ins-built)).
Paid options are built in `src/features/options`: `option_requests` and their permanent
history `option_request_events`, a pure state machine per actor, and a service that
changes status, the event flag (`qr_enabled` / `custom_card_enabled`), history and audit
in one transaction under the event lock. `hasOption` is the single check for paid
capabilities (see [paid options](options.md)).
QR scanning lives in `src/features/scan`. Organizers manage per-event `event_staff`
grants. A private manifest and local queue let prepared devices validate signed codes
and names offline. Sync keeps the earliest eligible check-in per registration and
event day, and records conflicting attempts in `check_in_duplicates`.
See [QR scanning](scanning.md).
Participation reports live in `src/features/reports`: grouped SQL aggregates shaped by
pure functions, cached per event under `report:<eventId>` (expired at most once a
minute by registration and check-in writes), attendance only with the QR option,
server-rendered SVG charts, an audited Excel workbook and print/PDF version, and a
daily report-ready email. See [participation reports](reports.md).
Sponsor inquiries live in `src/features/sponsors`. A public form needs no account and is
protected by a honeypot, a per-address limit, Turnstile and a per-email limit. The
table `sponsor_inquiries` holds sponsor-typed data only, with no link to accounts or
registrations. The organizer email's reply-to is the sponsor. The event inbox is
scoped by `requireEventAccess`, and a daily purge runs 12 months after the event.
See [sponsor inquiries](sponsors.md).
Support requests live in `src/features/support`. Approved organizers send them
(`requireOrganizerAccess`); administrators handle them (`requireAdmin`) with an owner,
a forward-only status, notes and a follow-up date, every change audited. Reads touch
`support_requests`, `organizers` and event public fields only, never registrations.
New requests and due follow-ups are admin queues. See [support requests](support.md).
Personal-data requests live in `src/features/privacy` (`data_requests`). Download and
deletion need a fresh email code; the export is streamed, never stored. An open deletion
request deactivates the account (a session-create hook refuses sign-in); the erasure is
one idempotent transaction applying the pure `planAccountErasure`, run by an
administrator or the daily cron at the due date. Administrators read only the requesting
person's data, and each view is audited. See [personal-data requests](privacy.md).

The admin overview reads indexed Postgres aggregates and caches the results for five
minutes after verifying the administrator. The daily cron records its latest step
summary in `app_meta`. The admin audit viewer and CSV are request-only and use
bounded keyset reads. PostgreSQL guards log mutations and the daily cron calls its
bounded retention routine. See [administrator console](admin.md).

The media pipeline is built: Cloudinary folders per environment, signed presets, a
fixed list of named variants under strict transformations, browser-side resizing with
direct signed uploads, save-time verification of public IDs, a custom next/image loader
(no Vercel image optimization), `<CloudImage>`, expiring private-document links and a
production-only daily orphan cleanup. See [media](media.md).

## Rendering and caching model

The build gate verifies public prerender entries in all locales and reports any
empty fallback. A separate production-build integration check verifies that
warm anonymous rendering performs no SQL. See [performance](performance.md)
for the measured distinction between a reusable data cache and a CDN response.

Built for taxonomy, the home page and the calendar. Static public pages (about, contact,
legal) are prerendered. Home and calendar depend on the request (query string, current
time, the reader for "For you"), so they render per request, blocking rather than
streaming so the HTML is complete without JavaScript; their data comes from `use cache`
reads (`events:list`, `taxonomy`). Public reads used at request time are
`use cache: remote`, so every Vercel function instance shares the Vercel Runtime Cache
and a cold instance runs no query either (see decisions and [performance](performance.md)).

1. Public pages are prerendered shells with cached data. Their data functions use
   `use cache: remote` (request-time reads) or `use cache` with `cacheTag` (e.g.
   `event:<id>`, `events:list`). An anonymous page view performs no database query.
2. Per-user content (session state, "you are registered") is a dynamic hole inside
   `<Suspense>` or a small client fetch, never part of the cached shell.
3. Mutations invalidate by tag in the same Server Action that commits the change. Tags are
   built by helpers in `src/lib/cache/tags.ts`, never as string literals elsewhere
   (built: `taxonomyTag()`, `eventTag()`, `eventSlugTag()`, `eventsListTag()`, `organizerTag()`; tag invalidation also clears the shared remote entries).
4. Fast-changing counters are cached briefly and invalidated at most once a minute per
   event.
5. Signed-in areas are dynamic and send `Cache-Control: private, no-store`.
6. Cloudflare never caches HTML, so Next.js tag invalidation stays the single source of
   cache truth.
7. The service worker caches static assets, anonymous public pages, and explicitly
   saved cards. It precaches a data-free scanner shell for event navigation.
   See [installable app](pwa.md).

## Storage model (planned)

- **Postgres**: all entities, relationships, consent snapshots, check-ins, audit log,
  email outbox, rate-limit counters. Text only, no binaries.
- **Cloudinary, public** (built): event covers, organizer logos, card artwork, served through a
  fixed set of named transformations.
- **Cloudinary, authenticated** (built): organizer documents and invoices, served only through
  short-lived signed URLs after an authorization check.
- **IndexedDB on the device**: scanner data for one event, pending check-ins, sync cursor.
- **Not stored**: cards and reports are rendered on demand as HTML/CSS.

## Access model (core built)

- Every account signs in with a one-time email code. There are no passwords.
- Platform role on the user: `user` or `admin`. Suspension revokes sessions.
- Approved organizer ownership and event management checks are built; admins manage
  organizer-less seeded events only. Per-event scan grants allow only the appointed
  event’s scanner and manual validation.
- All authorization goes through `src/lib/authz` (`requireUser`, `requireAdmin`,
  `requireOrganizerAccess`, `requireEventAccess`). Every Server Action and route handler
  calls one first. `proxy.ts` only negotiates the locale and does a cheap session-cookie
  redirect; it is never the security boundary.
- Organizers read registrant data only through queries that return the consented
  snapshot. Administrators have no bulk access to an organizer's registrants.

## Key mechanisms

- **Capacity-safe registration** (built): one transaction locks the event row, returns an
  existing confirmed registration unchanged, then takes a place with a conditional
  counter update (`… WHERE registered_count < capacity RETURNING …`) and inserts the
  registration with its consented snapshot. A partial unique index prevents a second
  confirmed registration for the same user. See [registrations](registrations.md).
- **Signed QR codes**: `v1.<kid>.<payload>.<signature>`, Ed25519-signed on the server and
  verified on the scanning device with the public key, so verification works offline.
  One check-in per registration per event day.
- **Offline scanning**: the scanner downloads the event's registrations, validates scans
  locally and queues them with client-generated IDs; sync is idempotent. If two devices
  check in the same person offline, the earliest scan wins and the other is recorded as a
  duplicate.
- **Email outbox** (built): verification codes are sent immediately; everything else goes
  through an `email_outbox` table with priority and deduplication, sent after the
  response or by the daily cron within the daily sending budget. See [email](email.md).
- **Audit log**: sensitive actions write an append-only `audit_log` row in the same
  transaction as the action (built for exports, manual check-ins, walk-ins and
  check-in corrections, among others).
- **One attendance per day** (built for manual check-in): a partial unique index on
  `check_ins (registration_id, event_day_id) WHERE removed_at IS NULL`; concurrent
  attempts insert with `ON CONFLICT DO NOTHING` and the loser gets the original row.

## Invariants

These must hold at all times. A change that breaks one is wrong, whatever else it fixes.

1. Confirmed registrations never exceed an event's capacity, under any concurrency.
2. A user has at most one confirmed registration per event.
3. A registration is checked in at most once per event day; duplicates are recorded, not
   counted.
4. A QR code verifies only with the platform key, only for its own event, and never for a
   cancelled registration once the device has synced.
5. Organizers see only the fields a participant consented to share at registration time;
   later profile edits never change that snapshot.
6. Every Server Action and route handler validates input with Zod and authorizes through
   `src/lib/authz` before touching data.
7. Every sensitive action writes an audit-log row in the same transaction.
8. Anonymous public pages are served from cache and perform no database query.
9. No per-user data is written into a shared cache (Next.js cache, CDN, or a
   service-worker cache shared between accounts).
10. Private documents are never delivered through a public URL.
11. Request handlers do no unbounded work: no loops over all rows, no synchronous bulk
    email, no export without a row limit and streaming.
12. No participant personal data is exposed to sponsors or attached to support requests.
13. All user-visible text comes from the translation catalogues, and all layout uses
    logical (start/end) properties so Arabic renders right-to-left without special cases.
14. Schema changes happen only through committed migrations.
15. Secrets exist only in environment variables and are never logged, committed or sent
    to the browser.

## Registration cards (Built)

`features/cards` owns token-indexed private reads, template resolution and the HTML/CSS
card, account list and device sync. The token link is a capability: no account session
is required, and only card content is shown. These routes are explicit exceptions to
anonymous public-page caching and session authorization: they are private/noindex,
never shared-cache data. Admin template reads still require `requireAdmin`.

The private card and account reads batch the current event-day lookup and join only
live attendance. The only attendance field projected is the check-in timestamp.
Saved pages and IndexedDB update through card and account sync. A revision on
each resolved design refreshes previously saved card HTML after edits, assignment or
deactivation.

`lib/qr/token.ts` verifies Ed25519 tokens with WebCrypto and a lazy audited noble
fallback. `lib/qr/sign.ts` imports the environment private key on the server only.
Payloads contain registration/event UUIDs and a nonce, never personal details.
Migration `0015_card-templates` adds the template table and event foreign key. The
idempotent deployment seed inserts the approved standard template. Event review and
resend records use additive migrations. Review, assignment and approval audit rows
commit together with the organizer notification. The existing daily outbox job limits
resend batches. See [cards](cards.md).

### Account administration

Account queries are dynamic, administrator-only projections. They return aggregate
registration and event counts. Account actions serialize administrator changes and
commit the Better Auth state, session revocation, audit reason and any queued notice
together. The organizer management layout is separate from the event-day check-in
route, whose scoped authorization allows a suspended organizer to operate a
published event. See [administrator console](admin.md).
