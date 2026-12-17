# Decisions

## 2026-12-17: Staging seeds one full set of roles per tester

The client's acceptance testers each test every role. Each person gets four Gmail "+"
aliases of their own address, one per role, rather than one account holding every role:
an account owns at most one organization and the interface follows one role at a time,
so separate accounts show each role exactly as a real user sees it, and all four still
reach the same inbox. The showcase seed takes up to four such groups and gives each the
same experience: its own approved organization with an event running this week (QR
scanning, sponsor messages), a door for its scan agent and registrations for its
participant. Organization creation and review are tested from each person's plain
address, which starts with no organization.

## 2026-12-15: An event page and "My registrations" answer when, where and how much first

On a phone the event page showed the date below the fold, and the registrations list gave
neither the time nor the venue, which is what someone on their way needs. Both now put
those facts under the title, and each page keeps one strong button.

- An event that cannot be joined offers up to three others instead of ending the visit.
- The number of registered people appears from five: "1 registered" discourages.
- A programme is grouped by day from the order of its times, only when the result matches
  the event's days. Storing a day on each item would be exact, but it needs a migration
  and a longer form; revisit if organizers ask for it.
- Cancelled registrations leave the tabs' counts and sit last under their own heading, so
  the list is the events the person is going to.

## 2026-12-15: Finding an event starts with a search, and cards say when and how much

The home page opened with a count and no way to act on it, filters listed domains without
a single event, and desktop cards hid the price and the registration state. The home page
and the calendar now start with a search field. Filters show how many events each choice
has and leave the empty ones out. Cards give the weekday and time, the range of a
several-day event and whether it is under way; their colours no longer rotate, lime means
"now".

The search runs in Postgres with `translate()` and `LIKE` on the published events. Full
text search or trigrams would need an extension and an index for a catalogue of a few
hundred events; revisit past a few thousand. Each search is a cache entry of its own, as
each combination of filters already was.

"For you" now names the domains it uses, starts with the reader's city and shows events
even to a visitor who is signed out, instead of a closed door.

## 2026-12-15: Agency help is a call, and options show one state per event

The support page was a long form followed by a list of messages, although the agency
settles everything by phone. It is now four needs and a number to call; the pipeline
behind it is unchanged, and the organizer sees only waiting, in progress or finished.
Administrators are notified at once, since the page promises a call within 24 hours.
Replies and proposals on the site were left out on purpose.

"My options" repeated the sales text on every event and labelled a missing option "+
Available", which read as if the event had it. Each option is now explained once and each
event shows "On", "Requested" or "Not added" in a fixed column.

Organizers can delete a draft. The row is removed rather than archived: a draft was never
public and has no registrations. A waiting option request is cancelled with it, after a
warning; an active or paid one blocks the deletion, because it belongs to the agency's
records. Migration `0038` adds the support kind `other` and makes the message optional;
it only relaxes the table, so the previous version keeps working.

## 2026-12-08: Opening an event shows its overview, led by one next step

Organizers landed in the editor when they opened an event, and its dashboard offered
four figures, four action tiles and four shortcuts beside a long sidebar. Opening an
event now shows its overview: before publication, a checklist of what is left and the
button that sends it; afterwards, one next step chosen by the date (share, check in,
read the report) and the key figures. The sidebar lists only the pages that apply to the
event's stage, so drafts no longer offer registrants or check-in. "Confirmé" became
"Inscrit" beside "Présent", My events became three tabs (upcoming, drafts, past) with
a search, and the paid options page explains its offline request, quote, payment and
activation steps before anything is requested. These knowingly depart from the
design export's event dashboard.

## 2026-12-07: Production moves to a second Vercel Hobby team

The first Vercel team was paused after the project used most of the Hobby plan's
monthly Fluid Active CPU before launch. Rather than pay for Pro before there is traffic,
the project moved to a second Hobby team (see [deployment](deployment.md#vercel-account)).
Environment variables kept their values; the domains, cron and settings were recreated;
the weekly backups start again in a new private `events-backups` store. DNS did not
change. The site stays on Hobby through launch and moves to Pro once real traffic
arrives; until then, function CPU is kept low and checked when it changes.

## 2026-11-25: Staging on a preview deployment with seeded demo data

Client acceptance testing needs realistic data, but production must stay clean (the audit
log is append-only and sends cannot be undone). Staging is therefore a Vercel preview
deployment of `main` aliased to `staging.events.mr`, on its own Neon child branch, with a
dedicated Turnstile widget and VAPID pair. The DNS record is not proxied: the Cloudflare
rules stay scoped to production. Previews use `BETTER_AUTH_URL` when set, so the staging
hostname is the trusted origin. Demo data comes from `pnpm db:seed-showcase` (registrations
through the real service, public-domain covers); the old synthetic catalogue now runs on
development only.

## Participation reports: SQL grouping, server SVG, browser PDF (2026-11-22)

- Postgres does all grouping and returns bounded groups; pure functions only shape and
  label them. No request loads registrations into memory.
- The aggregates are cached per event for 60 seconds under `report:<eventId>` and
  expired at most once a minute by a shared `rate_limits` slot, called from the
  registration and check-in writes. The cache holds counts only and sits behind
  authorization; the paid flag is read per request, and a free event's attendance is
  never queried.
- Charts are SVG rendered on the server with a data table, instead of a charting
  library: zero client JavaScript for charts and nothing to lazy-load.
- "Registrations per day" counts confirmed registrations, so the line adds up to the
  headline total. The rate denominator is confirmed registrations.
- The Excel workbook reuses the in-house writer (now multi-sheet with numeric and
  percentage cells). The PDF is the browser's print of an A4 print stylesheet, which
  renders Arabic at no server cost. Both write `report.exported` before the export.
- The report-ready email is a daily step with two catch-up days and one dedupe key
  per event.

## Custom card review and delivery (2026-11-21)

- Approved custom designs are immutable and scoped to their organizer. An event uses
  one while the option is active and its assigned configuration validates. Drafts
  freeze during review and each submission gets a fresh ID. Approval and assignment
  share the transaction and event row lock used by option changes.
- The artwork is public Cloudinary media and uses the existing fixed cover variants.
  Opaque text surfaces and a fixed black-on-white QR preserve legibility over artwork.
- A resend records one durable request per event and advances an outbox batch cursor
  in the same transaction. The email links to the live card, so the link follows
  later design or registration state changes. Routine sender limits still apply.

## Stable attendance and expiring scanner manifests (2026-11-21)

- Manifest deltas use the database clock and registration or check-in modification
  times under the event lock. Each response returns at most 500 registrations.
- The first attendance row keeps its ID. When an earlier eligible scan arrives, the
  old attempt moves to `check_in_duplicates` and the attendance records the earlier
  attempt. Timestamp ties use the client UUID. The event's local day and five-minute
  future-skew bound apply to every queued scan.
- The device database separates names from the attempt queue. Revocation, sign-out
  and expiry erase names while pending attempts remain scoped to their account.
  The offline shell contains UI and verification code. Scanner documents and APIs
  stay network-only.

## Scoped grants and online scanner (2026-11-21)

- Invitations bind to a verified account. The event and grant locks serialize
  attendance validation against paid-option changes and agent revocation.
- Agents see assigned events from 24 hours before start until 24 hours after end.
  The event time zone determines which event day a scan can validate.
- Native QR detection is preferred. The fallback is the existing decoder jsQR 1.4.0,
  which is dependency-free and loaded only after opening the camera. The distributed
  JavaScript is about 56 KiB gzip before minification and 46 KiB in the built chunk.
- Check-ins use the server clock online. The precached shell carries only localized
  reconnect controls. See [online scanning](scanning.md).

## Paid options: offline payment, flags, deactivation (2026-11-19)

- An option's state lives in `option_requests`; what a capability checks is the event
  flag (`qr_enabled`, new `custom_card_enabled`), written only by activation and
  deactivation in the same transaction. `hasOption` reads the flags, so cached reads and
  the offline card need no extra query.
- Deactivation is its own final status, `deactivated` (not `cancelled`, which means
  "stopped before activation"), so the history says exactly what happened.
- A new request is possible after a request is declined, cancelled or deactivated; one
  open request per event and option. Requesting again while one is open returns it.
- An administrator can send a new quote while one is waiting (correction or expiry).
- New requests reach administrators through the console's `options` queue and the daily
  summary rather than an immediate email (shared daily email budget).
- Quotes accept MRU (default), EUR and USD; amounts are integer minor units.
- Organizers can request options on draft and published events, not on cancelled or
  archived ones.

## Current-day entry stamp (2026-11-21)

- The card and account share the scanner's event-day resolution. The private payloads
  expose the live check-in timestamp for that day. Cancellation and the past state
  take precedence.
- The regular card dims the QR beneath a round stamp. The enlarged view keeps a
  full-contrast QR and shows the same timestamp below the code.
- The device tracks the timestamp in the saved page separately from the account's
  latest timestamp so failed refreshes can be retried. An IndexedDB marker allows
  the ticket animation to play once per displayed check-in.

## Registration card finish: geometry, past state, print sheet (2026-11-18)

- The card's zones live in `src/lib/cards/geometry.ts` (millimetres) and are applied as
  inline logical em offsets; the stylesheet only styles them. One source for screen,
  print, image and custom-card plates.
- `past` starts at midnight after the event's end in the event's time zone, not at the
  end instant: a late arrival on the last evening still has a QR. Cancelled beats past.
- The email cover reuses the existing `og_image` JPEG (1.9:1) instead of a new 93:37
  named transformation, which would need a Cloudinary configuration change; JPEG is
  also the safest format for mail clients. The email date badge sits beside the title
  rather than overlapping the image (negative margins do not work in Outlook).
- The ink-saving choice is a device preference in `localStorage`, applied through
  `data-print-eco` on `<html>` so the browser's own print command honours it too.
- The cancel link on the card page comes with the cancellation screen.
- Dependency audit: GHSA-fc5q-39xc-vjpf (picomatch ReDoS, high) has no fixed release;
  picomatch only matches our own glob patterns in tooling. Owner-approved ignore in
  `pnpm-workspace.yaml` (`auditConfig.ignoreGhsas`), to remove once picomatch 4.0.8 ships.
- `jsqr` 1.4.0 (no dependencies) decodes QR codes from screenshots in the
  browser tests.

## Standard registration cards

- HTML/CSS preserves Arabic shaping and renders A6 print cards without storing files.
  Image export dynamically loads `html-to-image` 1.11.13 only when requested.
- QR payloads encode two UUIDs and a nonce as bytes, signed over version, key id and
  payload. WebCrypto Ed25519 uses the audited `@noble/ed25519` 3.2.0 fallback only on
  older verification devices; signing remains server-only. QR encoding reuses uqr,
  medium error correction and a four-module quiet zone; PNG encoding uses Node zlib.
- Card-link authorization is an indexed lookup of a random 128-bit capability token;
  it exposes only card content and bypasses shared caches. QR images use private
  five-minute caching; online requests recheck cancellation and the QR option.
- Missing organizer logos use initials. Added events use their recorded organizer
  name. Ended cards keep their history but replace the QR with a thank-you.
- Email embeds the QR from the token-bound PNG route rather than persisting an image.
  Old queued confirmation payloads remain supported. Cancellation links lead back to
  the card; the cancellation screen is a separate feature.

## Registration engine: event row locked first, refusals as codes (2026-11-16)

- Registering locks the event row (`FOR NO KEY UPDATE`) before anything else, then checks
  for an existing confirmed registration, decides eligibility and only then runs the
  conditional counter update. Event edits, question edits, status changes and
  cancellations take the same lock first, so a registration can never be validated
  against questions or a window that change before it commits, and lock order is the same
  everywhere (no deadlock). The conditional update stays as the atomic guarantee.
- The existing-registration check runs under the lock, so repeated submits for the last
  place all return the same registration instead of "full". The unique index remains the
  database's guarantee, and its violation is still answered with the existing row.
- Registration on an event that does not take registrations here (not public, organizer
  no longer approved, or a main button that links elsewhere, opens a contact or is off) is
  refused as `NOT_FOUND`: there is no registration to make.
- New error code `PROFILE_INCOMPLETE` (profile not completed, or a requested profile field
  missing), so the screens can send the participant to their profile.
- Cancelling after the event's end is refused as `INVALID_TRANSITION`. Tokens are not
  rotated on cancellation; readers accept only confirmed registrations.
- The snapshot stores the city as its id (`city`), like the profile.
- The registration's answers are only bounded by the action's schema; the service checks
  them against the questions read under the lock. Field-level messages come from the
  client-side form, which uses the same `buildAnswerSchema`.
- The confirmation email `registration-card` is a minimal template until the card exists
  (the drain refuses unknown template names, so a placeholder name alone would fail).
- The public count refresh is throttled through a `rate_limits` slot (one per minute per
  event) rather than a new table.

## Event moderation: checklist, re-checks in the same queue, reasons visible to organizers (2026-11-16)

- Publishing requires the administrator to tick the three checks (organizer, date,
  venue). The checks are a form field, not stored: the audit row records the decision.
- Published events whose date or venue changed (`recheck_requested_at`) wait in the same
  "To review" tab as new submissions, as in the design's queue ("Date changed" reason). A
  `confirm` decision keeps them published and clears the flag; any other decision on a
  published event clears it too.
- Besides publish and return, administrators can unpublish (→ archived) and cancel, each
  with a reason. The reason is kept in `moderation_reason` so the organizer sees why, and
  in the audit row. Only publication and return send an email (the two specified).
- Publication refuses an organizer that is no longer approved; events without an
  organizer are left to the platform-created events and claims work.
- The share panel's QR code is drawn on the server from the `uqr` encoder (no
  dependencies, about 80 kB unpacked, never shipped to the browser) as React SVG
  elements, with a downloadable SVG file for printing. QR rendering is needed again for
  registration cards.
- Event previews (organizer review step and moderation) keep the call-to-action bar in
  the page flow: on a phone the floating bar covered the editor's own controls.

## Event authoring: draft created from title and dates, per-step saves, explicit published edits

**Date:** 2026-11-16

Every event row needs a titled translation and one day per date (database triggers,
enforced for drafts too), so the editor starts with a short form (language, title,
start, end) that creates the draft; each later step then saves on its own, with
autosave for drafts and rejected events. Steps are separate addresses (`?step=`) so a
step can be resumed, and leaving a step saves it first. Drafts may be incomplete but
never inconsistent: impossible combinations are refused with a field or form error
instead of being silently corrected. Published events are not autosaved (each save is
live and expires the public cache); date and venue changes need an explicit
confirmation, are audited and set `recheck_requested_at`; capacity below the registered
count is refused rather than confirmed. Four columns were added: the content language
(its title names the slug and must be complete), the online flag (the venue becomes
optional), `submitted_at` and `recheck_requested_at`. The status machine gained the
organizer's withdrawal (submitted → draft), which the task requires. Cancelling keeps
the reason in the audit log (the only free text it allows besides decisions). The
editor has seven steps where the mockups show three; the step bars follow the count.
Selects stay `FormSelect` (the mockups show chips for the type). Event date pickers get
month/year dropdowns because events are planned months ahead.

## Local quality gate instead of GitHub Actions

**Date:** 2026-11-15 (superseded on 2026-12-04: the gate runs on GitHub Actions again,
see the last entry of that date)

The private repository ran out of GitHub Actions minutes, and each pull request run took
about ten minutes (four browser shards each rebuilt the app), with a full rerun after
every fix. All checks now run locally through `pnpm verify`: independent checks in
parallel, one build reused by the browser suite, output only for failures, so a failing
step is fixed and rerun on its own in seconds. No check was removed: the same type, lint,
translation, unit, integration, audit, browser, monitoring and Lighthouse checks run,
Lighthouse against the local build when public pages change. Production deploys through
Vercel's Git integration for `main` only, with migrations still in the Vercel build;
`pnpm smoke:production` keeps the post-deploy smoke test and automatic rollback. Per-PR
preview deployments and Neon preview branches were dropped with the workflows, since
they existed to run checks on GitHub. The trade-off is that nothing re-checks a merge
independently of the developer's machine, so running `pnpm verify` on the final tree is
part of the merge policy.

## Organizer applications: one per user, documents verified, resubmission in place

**Date:** 2026-11-15

One organizer per user (owner column is unique), so a rejected application is edited and
resubmitted on the same row rather than creating a new one; the documents still listed
are kept and verified only once. Every browser-sent public ID is re-checked against
Cloudinary before the transaction (right environment, folder, delivery type, format,
size), so a document can never be stored as a public asset. The logo is optional, so an
individual without one can still apply. Photographed documents are resized to the same
1,600 px edge as other images; that keeps them under the size cap and strips location
metadata, while staying readable. The organizer workspace hides its navigation from
anyone not approved and lists only built destinations, following the design rule that
unbuilt navigation is not shown. Turnstile actions are per form so tokens cannot be
replayed across forms.

## Database-enforced event structure and stable publication identity

**Date:** 2026-11-14

Capacity, count, source and date checks live in Postgres as well as pure validation.
Deferred child checks require a translation and day at commit while permitting atomic
creation/replacement. Drafts retain an initial title/date/day. A publication trigger
records the first publication and freezes that timestamp and slug permanently, so
archival or a direct database update cannot break public URLs. Calendar days use
local midnight arithmetic across DST; registration window endpoints are inclusive.

Private queries require approved ownership; admin privileges apply to organizer-less
seeded events and never imply access to another organizer's registrants. Scanning
remains denied pending explicit per-event grants. The sample catalogue is allowlisted
to development/preview, inserts missing fixtures only and never sends email. Production
continues to seed taxonomy only. See [events and organizers](events.md).

## Deferred telemetry with outbound allowlists

**Date:** 2026-11-13

Sentry initialises on the server through instrumentation and in the browser after
load/interaction/idle. A small bootstrap buffers early errors; reportError deduplicates
error objects and scopes each user context. Traces are disabled within the 5% ceiling.
Messages are fully redacted because arbitrary names and tokens cannot reliably be
recognised with patterns. Source-map frames, release and operational tags carry the
debugging context. Native Turbopack debug IDs plus the dedicated Sentry CLI upload
preserve indexed source maps. The SDK build uploader adds a registration line without
shifting indexed-map sections; live verification caught its invalid locations. SDK user-info collection and provider-side IP storage are disabled.

PostHog uses the deferred slim SDK, direct ingestion, memory-only anonymous identifiers,
manual page views and a strict event-schema registry. The final outbound allowlist
removes automatic SDK metadata. DNT is enforced before loading and capture. Server
capture posts from after() with a bounded timeout; it adds no ingestion function.
Web Vitals are sampled once per document at 10%. Real SDK browser tests run with
intercepted synthetic endpoints in CI. The enabled build added about 3.5 kB of initial
compressed scripts in measurement; the SDKs and schemas load separately.

Key technical decisions and their reasons, newest first. Add an entry whenever a choice
would surprise a new developer or would be costly to reverse.

## 2026-11-13: Taxonomy seeded on deploy and cached with the longest lifetime

The domain, event-type and city lists are reference data that every environment needs,
so the idempotent seed runs in the Vercel build command after the migrations. It
inserts missing slugs only (`ON CONFLICT DO NOTHING`), which makes it safe to repeat
and keeps administrators' later edits. A data migration was not used: the lists are
defaults the client may still replace, and a migration would freeze them in history.

The queries are `use cache` functions tagged `taxonomy` with the `max` lifetime: the
lists change only through administration actions, which will invalidate the tag. On
Vercel a plain `use cache` entry lives in one instance's memory, so the guarantee that
public pages make no database query comes from prerendering the data into the static
shell; `use cache: remote` (paid runtime cache) is not needed. Queries import the
database client lazily so a build still needs no database unless a prerendered page
actually reads taxonomy.

## 2026-11-13: Email outbox with a leased claim and a counted budget

Resend is called through its REST API with `fetch` rather than its SDK: one request
type, an explicit timeout through `AbortSignal`, and full control over which errors are
retried, with no extra runtime dependency. Templates use the `react-email` 6 package
(components) and `@react-email/render`; the older `@react-email/components` package is
marked unsupported on npm.

`drainOutbox` claims rows with `FOR UPDATE SKIP LOCKED` in one `UPDATE … RETURNING` that
also moves `send_after` five minutes ahead, and sends after that statement commits.
Holding row locks across provider calls would hit the ten-second idle-transaction
timeout and keep a connection busy; the lease frees the connection while still hiding
the rows from other drains. A crash only delays a row until the lease ends, and Resend's
idempotency key (`outbox-<id>`) stops a second delivery.

The daily budget is a counter raised only by a conditional upsert up to a cap (the
limit for codes, the limit minus a 30-send reserve for queued email), the same pattern
as the capacity counter. Sends the provider certainly refused are given back; sends
that timed out are kept, so the cap is never exceeded. The day is the UTC date because
Resend's quota resets at midnight UTC.

The `test_mailbox` table must not exist in production, but migrations run everywhere,
so it is defined outside `src/db/schema/` and created idempotently by `pnpm db:migrate`
only when `APP_ENV` is development, test or preview (and by the integration setup).
Production's schema still changes only through committed Drizzle migrations.

Until a domain was verified, the sender was Resend's test address, which delivers only to
the account owner. Since 2026-11-24 the sender is `noreply@events.mr` (see the domain
decision).

## 2026-11-12: One error pipeline for actions, forms and boundaries

Expected failures are codes, returned as values and translated on the server; the
catalogue test ties every code to an HTTP status and three translations. Server Actions
receive the locale from the client because root parameters do not exist in Server
Actions; the safe-action wrapper translates with `loadMessages` and `createTranslator`,
so it needs no request context and is unit-tested directly. It rethrows Next.js
navigation errors (`unstable_rethrow`, the documented API in Next.js 16.4) so a guard
may redirect to sign-in. Reports carry input keys and a per-call request id, never
input values; the logger also redacts personal-data keys at any depth as a safety net.

Error boundaries are client components without props, so the root layout's client
provider carries the small `boundary` namespace; forms get `validation` and `forms`
through `FormMessagesProvider`. Everything else still receives text as props.

The offline banner follows `navigator.onLine` and the online/offline events, as
specified. Next.js 16.4 also offers `useOffline` behind `experimental.useOffline`, which
additionally retries blocked navigations and Server Actions; it was not adopted because
it is experimental and changes request behaviour globally. Revisit with the PWA work.

The toast library loads after the page is interactive (an effect-based import;
`next/dynamic` added more code than it saved). Unknown addresses are served by a
catch-all route outside the area layouts: their navigation reads the URL, which Cache
Components only allows outside `<Suspense>` when the route's parameters are known at
build time, and a Suspense fallback would ship in the static HTML of every page.
Loading skeletons share their content's geometry (`h-[1lh]` lines in the real text
style), checked by an end-to-end comparison page.

## 2026-11-12: next-intl with root parameters, static locale pages and checked catalogues

next-intl reads the locale from the `[locale]` root parameter (`next/root-params`,
stable since Next.js 16.3), its recommended setup with Cache Components. With
`generateStaticParams` in the root layout, every locale page is fully prerendered and no
page calls `setRequestLocale`. Server Actions and route handlers pass the locale
explicitly. `localePrefix: "always"` gives every page one canonical URL per language.

The locale cookie lasts a year, so a visitor's choice survives browser restarts; it
records a preference, not an identity. Language links are real links (they work without
JavaScript and are never prefetched, so a prefetch cannot change the stored choice).
Client components receive translated text as props and the provider sends no catalogue
to the browser.

Western digits are pinned twice: every named format sets `numberingSystem: "latn"`,
and `getAppFormatter` formats with the `ar-u-nu-latn` locale. Current runtimes already
default Arabic to Western digits, but older browser builds do not.

`pnpm i18n:check` parses the source with the TypeScript compiler to find the keys each
translator reads, so unused keys are detected without a naming convention. The shared
vocabularies (`navigation`, `actions`, `validation`, `errors`) are exempt from the
unused-key rule: they are translated before the screens that use them and are looked up
by error code or configuration. A computed key elsewhere fails the check.

Lint rejects text between JSX tags (`react/jsx-no-literals`) and literal text in read
attributes. The design-system reference page keeps French sample content: it is
development-only and its strings are demonstration data, not interface text.

## 2026-11-12: Design system as tokens, with the Arabic font scoped to Arabic

The design system's tokens live only in `src/app/globals.css` and reach components
through Tailwind utilities, so a token change propagates everywhere; lint rejects raw
colours elsewhere. Font and type tokens use a non-inline `@theme` so that `:lang(ar)`
can swap the family, line heights, tracking and weights for Arabic without separate
components.

The design uses three families (Plus Jakarta Sans, Inter, Thmanyah Sans) where the
performance budget allows two. French and English pages load only the two Latin
families: Thmanyah's CSS variable is applied only on an Arabic subtree and the font is
not preloaded, so browsers never fetch it elsewhere (covered by a browser test).

shadcn's class merger (`cn`) is configured with the custom token names; without it,
`text-caption` is taken for a colour and silently dropped next to `text-foreground`.
Base UI links switches, checkboxes and radios to their `<label htmlFor>` only after
hydration, so accessibility tests wait for hydration before running axe.

`EventCard` receives its cover as an element instead of an image URL, so the media
pipeline can supply `next/image` with its own loader later. The mockups' sample posters
carry other brands' logos and are not shipped.

## 2026-11-12: Actions owns deployment ordering and preview data isolation

Disable automatic Git deployments in Vercel and deploy through Actions after quality
checks. Branch-scoped environment variables still require a connected Git repository.
The Vercel build command migrates through the direct URL before building, so a failed
migration cannot replace serving code. Production smoke checks the stable domain and
exact merged commit. A failure rolls back to the captured previous deployment and
keeps CI failed; migrations are never reversed. Hobby supports only the immediately
previous production deployment, and the first deployment has no rollback target.
See [Vercel rollback](https://vercel.com/docs/cli/rollback) and
[Git deployment configuration](https://vercel.com/docs/project-configuration/git-configuration).

Use [Neon schema-only previews](https://neon.com/docs/guides/branching-schema-only),
with a separate preview role, to keep production application data and credentials out
of previews. Restore only the validated Drizzle journal: schema-only cloning also omits
migration rows, so blindly replaying applied SQL would fail on existing tables.
A Postgres advisory lock serializes source-schema copying with production migrations.
The CLI returns before schema copying finishes, so poll the copy operation with a
one-minute bound before initializing metadata or credentials. This avoids racing
Neon's asynchronous schema restore. The CLI requests `--schema-only`; Neon reports the resulting `init_source` as
`parent-schema`. PR closure deletes the branch and scoped variables; seven-day expiry
handles missed cleanup. Free's three-root allowance permits two simultaneous previews
beside production. No additional service, runtime dependency or cleanup cron is needed.

## 2026-11-12: Pooled TCP for Fluid compute, direct migrations

Use Drizzle 0.45.4 with `pg` 8.23.1 over Neon's pooled URL and
`attachDatabasePool` from `@vercel/functions` 3.11.1. This follows
[Neon's elastic-platform guidance](https://neon.com/docs/guides/serverless-connection-pooling),
[Drizzle's Neon guide](https://orm.drizzle.team/docs/connect-neon) and
[Vercel's pool guidance](https://vercel.com/kb/guide/connection-pooling-with-functions).
Interactive transactions and a five-connection pool support concurrent requests.
Five-second idle cleanup allows suspension; ten-second timeouts bound database work.
Avoid the HTTP-only driver because upcoming writes require interactive transactions.

Migrations and seed use a short-lived direct connection, never PgBouncer. Production
receives migrations only through the future deployment pipeline. The Free project
uses Frankfurt, Postgres 17, fixed 0.25 CU per branch and default five-minute suspension.
UUID v7 comes from the application (`uuid` 14.0.3), keeping Neon and disposable Postgres
17 compatible without a UUID extension. Timestamps use database creation defaults and
Drizzle update callbacks; direct SQL must supply IDs and update timestamps.

Each integration run creates and migrates a fresh local database once and truncates its
application tables between tests. Whole databases isolate public-qualified migration
SQL and overlapping runs. The local test role needs CREATEDB; all pools close before
the generated database is dropped.
Explicit loopback-only `_test` URLs prevent tests from consuming Neon compute.
Database environment variables are required at the access/command boundary, allowing
static builds and default health checks to remain independent of database availability.
Only explicit `?db=1` readiness checks import the pool and read metadata.

## 2026-11-12: One ordered CI gate with real Postgres and mobile browsers

The `Quality gates` job runs types, lint/format, the i18n placeholder, unit coverage,
serial Postgres integration tests, dependency audit, production build and Chromium/WebKit
smoke tests. A single status covers the entire sequence and stops on failure.
The service database uses no application credentials. Local integration tests require an
explicit disposable `TEST_DATABASE_URL` and never fall back to `DATABASE_URL`.

Coverage includes unimported business-rule and QR code, with 90% lines and branches.
Component tests opt into jsdom; pure rules stay in Node. Browser tests use production
builds, retain failure traces and never retry. Grouped dependency updates run weekly.

The owner chose to keep the repository private on GitHub Free and omit branch
protection. No protection configuration is retained. Contributors must wait for all
CI checks to pass before merging a PR; GitHub does not enforce that policy or reject
direct pushes. Squash-only merges and automatic branch cleanup are configured.

## 2026-11-12: Format only files known to git

Prettier receives its file list from `git ls-files` (tracked plus new files that are not
ignored), so editor and local tool files are never checked or rewritten, while every
project file still is.

## 2026-11-12: Environment variables are validated at startup

`src/lib/env.ts` is imported by `next.config.ts`, so `next dev`, `next build` and
`pnpm typecheck` fail fast with a list of missing or malformed variables. Only `APP_ENV`
and `NEXT_PUBLIC_APP_URL` are required today; each service's variables become required
when that service is wired up, and are format-checked until then. Consequence: CI must
provide a valid set of variables.

## 2026-11-12: Health endpoint runs per request

`/api/health` calls `connection()` so that, under Cache Components, it is never served
from a prerendered response. The commit SHA is inlined at build time from
`VERCEL_GIT_COMMIT_SHA`, or from `git rev-parse HEAD` locally.

## 2026-11-12: date-fns with @date-fns/tz is the date library

Tree-shakeable, immutable, works with native `Date`, and handles time zones through
`TZDate`. User-facing formatting still goes through the i18n formatters.

## 2026-11-12: Node.js 24 LTS

Pinned in `.nvmrc` and `package.json#engines`. Node.js 26 became the active LTS in
October 2026; move once Vercel and CI support is confirmed.

## 2026-11-12: ESLint enforces right-to-left safety and import boundaries

Physical Tailwind direction classes (`ml-*`, `text-left`, …) are lint errors so Arabic
layouts never need special cases, and imports must follow `app → features → lib / db`.

## Foundational design choices

- **Email-code sign-in only, no passwords**: lowest friction on mobile and nothing to
  leak.
- **Organizer and scan agent are relationships, not roles**: one person can be a
  participant, run an organizer and scan for another event.
- **Capacity enforced by a conditional counter update in the registration transaction**:
  correct under concurrency without table locks or a queue.
- **QR codes are Ed25519-signed and verified on the device**: offline verification without
  shipping a secret to scanners.
- **Cards and reports are HTML/CSS, not generated images or PDFs**: correct Arabic shaping
  and right-to-left layout, no storage, minimal compute.
- **Cloudflare does not cache HTML**: Next.js tag invalidation stays the single source of
  cache truth.
- **No Redis or queue service**: a Postgres outbox plus a daily cron is enough at this
  scale and keeps costs down.

## Email codes with cached sessions and fresh authorization

Use Better Auth 1.7.22 with its Drizzle adapter, email OTP, admin and Next.js cookie
plugins. Keep a five-minute encrypted session-cookie cache, then read the indexed user
state once per request so bans, role changes and global revocation take effect
immediately without reading the session table. HTTPS cookies use explicit host-prefixed
names; Secure remains enabled while the library's extra name prefix is disabled.

Generated library tables retain text UUID v7 IDs and UTC timestamps without time zone;
this avoids manual edits that the generator would overwrite. Application tables retain
UUID/timestamptz columns. Regenerate through the library CLI before migration generation.

Expose authentication mutations only through validated application actions so Turnstile,
rate limits and audit transactions cannot be bypassed by raw library endpoints. Limit
requests by hashed IP before bot verification, then by hashed email. Verify codes with
a separate IP limit because internal library API calls bypass HTTP middleware.

Successful authentication uses full navigation to clear retained code forms and router
state. Public navigation retains its neutral account label and stays database-free.
Organizer ownership and event grants remain fail-closed until their models exist.

## Tonal loading and reusable email content

Loading placeholders follow the colour and geometry of the content they replace.
A small client component reveals route progress after 300 ms and clears its timer on
unmount; CSS alone controls the indeterminate bar and reduced motion. The developer
colour board derives values from the stylesheet so hex labels cannot drift.

Email uses the same palette as literal inline values, checked against the stylesheet,
because mail clients cannot resolve application CSS variables. Five table-based content
patterns share the shell, while each template supplies its own copy and delivery reason.
The code email exposes only a masked recipient; its plain text starts with the code.

The root font retains the browser default; 15 px body text is applied to the body.
Applying that body size to the root had scaled all rem-based dimensions down by 6.25%,
including buttons and touch targets. A browser regression checks the default button
at 54 px in both languages.

## Preserve code order when email direction markup is removed

A received Arabic message showed its two code groups in reverse order despite the
HTML carrying `dir="ltr"`. Use inline left-to-right direction and a nonbreaking space
between groups: Unicode treats this as one numeric run even if a mail client removes
the direction markup. Copying the displayed code remains ordinary digits and whitespace.
Isolate the code in the Arabic subject with LRI/PDI, matching the inbox reference;
the plain-text alternative still starts with digits separated by an ordinary space.
A Chromium/WebKit regression strips direction attributes/styles and checks digit
positions, so a future renderer change cannot silently reintroduce reversed groups.

## Borderless code entry with native editing

Keep one native text input behind six visual digit boxes, so the code remains one
accessible field and selection, keyboard navigation, deletion and autofill stay native.
Only the active box receives a background/caret cue; filled boxes and the group have
no focus outline. Normalize pasted email formatting before applying the length limit
to prevent a separator from consuming one of the six digits. Server-side validation
and explicit confirmation remain unchanged.

## Optional developer credit replaces the site footer

Public and participant account layouts use one static, translated credit line. Its HTTPS
contact destination comes from `NEXT_PUBLIC_DEVELOPER_URL` at build time; an empty value
hides it. Above it, a fixed copyright line (© 2026 Hamed Events &
Communication, linking to https://www.hec.mr/) always shows. Information links move to a native disclosure menu in the header so anonymous
visitors can still reach them on phones. Profile also provides language switching.
The menu needs no new client component or dependency. The install guide is linked when
its page exists, keeping navigation limited to available destinations.

The quality job allows fifteen minutes for the growing browser matrix and monitoring
suite. The previous ten-minute envelope expired after all browser checks passed, as
monitoring started. This extends execution time only; every check, assertion and
performance threshold remains required before deployment.

## Private profiles use generated fields and serialized interest replacement

Profile fields remain on the Better Auth user, generated from server-owned
additional fields so API types and the schema stay in sync. The generated city
reference is indexed text, while taxonomy keys are UUIDs: the action checks an
active, unmerged city inside the transaction rather than hand-editing the generated
schema. Taxonomy merging must repoint those references. Birth dates are ISO calendar
strings to avoid timezone shifts. Phone validation uses the small metadata build of
libphonenumber-js 1.12.31; number-type detection and phone verification are unnecessary.
The dependency reaches account forms only, avoiding phone-parser overhead on public pages.

Interests use a private join table with a composite key. The user-row lock serializes
set replacement even when the previous set is empty, and a failed insert rolls back
the deletion. Only the caller's identity from requireUser selects the row. Profile
edits never cascade into registration snapshots. Analytics records completion without
properties and interest saves as a count, with no domain identifiers or personal data.

Email changes use Better Auth's account-and-address-bound OTP flow with the existing
request and verification budgets. Saved language selects authentication and email-change
messages. The ordinary language switcher changes the current view; only the preference
form updates the email language. No additional service or paid resource is introduced.

Account pages await their private query before starting cached taxonomy reads. This
keeps reference data in the request-time part of the page, avoids embedding one
environment's taxonomy IDs into a build used by another, and preserves database-free
quality builds. Browser tests assert that a completed profile's city remains selected;
an empty-database-URL build exercises the rendering boundary independently.

## Dependency majors that need a planned migration stay pinned

The weekly grouped Dependabot update is accepted for patch and minor releases. Three
majors are ignored until a dedicated change migrates them. `@types/node` must match the
Node 24 runtime required by `engines` and `.nvmrc`; newer types would allow APIs that do
not exist in production. TypeScript 7 is the native compiler and does not ship the
JavaScript compiler API that `scripts/i18n-catalogues.ts` uses to parse source files, so
the translation check would fail. ESLint majors must be supported by the installed
`eslint-config-next` before they are adopted. The phone validation library moved from
libphonenumber-js 1.12.31 to 1.13.16 for refreshed numbering metadata; the existing phone
tests cover the accepted and rejected formats.

## Media pipeline: REST client, URL-level `f_auto`, production-only cleanup

Cloudinary is called with `fetch` (Admin, Upload and signed download APIs), like Resend:
the few calls needed do not justify the SDK. Delivery URLs put `f_auto` after the named
transformation (`t_cover_card/f_auto`) because inside a named transformation the CDN
does not vary on the browser and serves JPEG to everyone; each exact chain is allowed
under strict transformations by the setup script. Upload presets cannot cap the incoming
byte size, so the 5 MB limit is enforced three times: in the browser, when signing (the
declared size) and when saving (`verifyUpload` reads the stored asset). Cloudinary's
signature lifetime is fixed at one hour. Private documents use the signed download API
with `expires_at`, which works on the free plan without enabling PDF delivery; the token
URL feature is paid. Orphan cleanup runs only in production, since preview databases
share one folder and cannot judge each other's uploads, and only for kinds whose
referencing column exists. A non-production `/dev/media` page exercises the uploader
until the organizer and authoring screens adopt it. The browser journeys upload real
files to `dev/` in CI with repository secrets and delete them afterwards, rather than
mocking the provider.

## 2026-11-14: Calendar filters in the URL, rendered per request in full HTML

The calendar's state is its query string, parsed with Zod and written back canonically,
so every view can be shared and reloaded. The list is a `use cache` function keyed by a
normalised `ListQuery` (taxonomy IDs sorted, dates resolved), tagged `events:list`.

Home and calendar render per request instead of streaming a dynamic part behind
Suspense. With Cache Components, streamed content is revealed by an inline script, so
without JavaScript a calendar behind a loading boundary stayed on its skeleton. The two
pages therefore live in a `(catalogue)` route group without `loading.tsx` and export
`instant = false` (allowed to block); their reads are cached, so blocking costs little.
The build still needs no database. Trade-off: each view is a short function invocation
(no database query while the instance's cache holds) instead of a prerendered file, and
client navigations to these pages show no skeleton. Prerendering the unfiltered views
would need a database in the CI build and is not possible for filtered views.

"Load more" is a plain link whose cursor means "everything up to here, then the next
page" (bounded to 10 pages), anchored on the first new card, so it works for crawlers and
without JavaScript and needs no client data fetching. Date presets use the platform time
zone and compare against each event's local dates; weeks start on Monday.

Bundle: the image loader now reads the build-inlined cloud name instead of the
validated env object, which had shipped the schema library to every page with an image;
the filter island receives server-built button classes instead of importing the class
merger. Calendar first-load scripts: 222.7 kB gzip, home 220.9 kB, about 215.1 kB (the
existing framework-cost exception applies).

## 2026-11-14: Run the checks once per change, in parallel

CI took about 15 minutes on a PR and another 18 on `main`, repeating the same checks on
identical code. The project has one contributor and merges one up-to-date PR at a time,
so a squash-merge produces exactly the files the PR already tested. On `main`, a reuse
job now compares the merged commit's tree with the PR head and requires that head's CI
run to have succeeded; only then are the checks skipped. Any difference (or a failed
lookup) runs every check again, so production never deploys untested files.

On PRs the checks are split into parallel jobs, the browser suite into four shards
(two workers each, separate build, database and server per shard; four workers overloaded
WebKit on a 4-core runner), and the preview
deploys alongside them instead of after: it is isolated (own database branch, `noindex`)
and the PR still needs every check green to merge. Browsers and the Next.js build cache
are cached. No test, engine or check was removed. Trade-off: parallel jobs repeat setup,
so a PR uses somewhat more Actions minutes while waiting much less; the owner accepted
this for this project.

## 2026-11-14: The shadcn date picker for every date field

The owner asked for the shadcn date picker instead of the browser's date input, in the
calendar filters and in every later date field. `DateField` (`src/components/`) wraps it:
before hydration, and without JavaScript, it is a native date input with the same name,
so the calendar's GET form keeps working; after hydration it is a trigger styled like the
field. The picker itself (Base UI popover, react-day-picker 10, the class merger) is a
separate chunk fetched on the first hover, focus or tap, so a page's first load grows only
by the trigger: calendar scripts +1.3 kB gzip measured on the same machine, home unchanged.

The picker writes to a hidden native date input and fires `input`/`change` on it, so form
handlers treat it as any date field. Day cells are 44 px (touch targets) without the pill
buttons' side padding, so seven columns fit a 360 px screen. The grid's day names and
accessible labels come translated with react-day-picker's French, Arabic and English
locales; digits are Western (`numerals="latn"`); Arabic mirrors the grid and navigation.
The shadcn generator's `button.tsx` overwrite was declined (ours is restyled); the
generated files were adapted to strict optional types, our button sizes and logical
classes. On WebKit, Base UI deliberately gives its hidden focus guards `role="button"`
(VoiceOver needs it to keep focus inside a popup), which axe reports as unnamed buttons;
only the audit taken with the picker open excludes `[data-base-ui-focus-guard]`.

## 2026-11-14: Event pages render per request from cached data

The event page reads only cached data (`use cache` with event, slug and organizer tags)
but renders per request, like the home page and calendar, instead of prerendering
popular events with `generateStaticParams`. Two reasons: the call to action depends on
the current time (opening, closing, ended), and it must be in the HTML without
JavaScript; and the CI build has no database, while `generateStaticParams` must return
at least one real event under Cache Components. A repeat view on the same instance runs
no query; as with the calendar, a new instance queries once per event (open question on a
shared cache).

Consequence: an unknown or non-public slug renders the not-found page with `noindex`,
but with status 200. Under Cache Components a request-time `notFound()` runs after the
shell is sent. A real 404 needs either a slug check in the proxy (a lookup on every
request) or prerendering through ISR with a call to action cached until its next time
transition; this is left to the SEO work as an open question.

Placeholders until their features exist: "Register" links to sign-in and back; the
sponsor "Contact the organizer" button and the claim link go to the contact page (the
sponsor email is never on the page). Organizer contact email and phone are public by
design (the organizer application collects a public contact). Times use a 24-hour clock
in every language, as in the design.

## 2026-11-14: Explicit search facts and bounded discovery

Public metadata uses the shared routing map instead of middleware Link headers so
filtered URLs can canonicalize to their matching landing. Landings reuse cached public
lists; empty landings remain usable but are noindex. Merged slugs redirect permanently.
Sitemap reads aggregate non-empty taxonomy groups in SQL, project only public URL data,
and have explicit capacity guards. At the current volume one sitemap suffices; shards
are required before reaching the guards. Static pages omit invented modification dates.

Event markup describes known data only: free offers use zero MRU, while free-text paid
prices and absent performers are not fabricated. There is no attendance-mode field yet,
so current records use physical locations. The generic builder supports virtual locations
for an explicit future data source. Missing slugs retain the recorded noindex soft-404 default for browsers under Cache
Components. HTML-limited crawlers receive HTTP 404 through the metadata notFound call.
There are no per-view proxy database queries.

Preview Lighthouse uses a warmed, seeded preview with three mobile measurements per URL.
Preview noindex is independently verified and excluded from the SEO score. Lab TBT is
reported alongside field INP monitoring because a navigation audit cannot measure INP.
Reports stay in CI artifacts; no paid reporting service or client dependency is added.

MetadataBase is set on public pages by the shared helper. The shared locale layout
keeps its existing title-only metadata so private form refreshes retain their behavior.
Framework-default crawler metadata handling preserves build-time static public pages.
The Lighthouse proxy dependency uses a narrowly scoped patched FTP parser override,
retaining the repository's high-severity audit gate. First-load JavaScript is measured
from the initial HTML script references with gzip, rather than Lighthouse's resource
summary, which also includes deferred SDKs and speculative route prefetches.

The owner approved temporary Lighthouse warnings for the existing first-load JavaScript
and LCP baseline on 2026-11-14, until the performance audit. Performance score, CLS,
TTFB, accessibility, best practices and SEO budgets remain enforced.

## Public page performance on slow 4G (2026-11-15)

Lighthouse's simulated LCP charges every request that starts before the real LCP, so on
Arabic pages the four Thmanyah weights (~314 kB) shared the link with the cover image.
With the owner's approval the Thmanyah files are subset (Latin-1, the Arabic block,
punctuation; default OpenType features; no CFF hinting), rendering pixel-identical in
Chromium. The font licence prohibits modifying the files; the owner accepted that risk
for performance on 2026-11-15 (copyright name records are kept). The owner delegated the
weight choice: Medium (500) is dropped and renders in Regular, keeping Black for headings,
the most visible Arabic design trait. Inter is no longer preloaded (unused on Arabic
pages) and the footer credit defers rendering with `content-visibility`.

JavaScript: next-intl precompiles messages at build time (no ICU parser in the browser);
Server Components import `buttonVariants` from `ui/button-variants.ts` so links styled as
buttons do not ship the Base UI Button; the deferred PostHog/Sentry chunks use
`zod/mini` and build-inlined public values instead of `env.ts` and full zod.

Cached TTFB is measured as Lighthouse's observed server response time (owner decision,
2026-11-15). The ≤600 ms limit is unchanged; the simulated metric only modeled slow-4G
connection setup (~620 ms on every page while the server answered in 2–10 ms).

Monitoring after load: the PostHog SDK (~45 kB gzip, one long main-thread task on every
public page) is replaced by a small client for PostHog's public capture API; the
product only sends closed, anonymous manual events, so no SDK feature was in use. The
browser Sentry SDK is fetched only once an error is queued and the page is interactive;
early errors are still buffered and delivered once, as before.

## Public first-load JavaScript ceiling of 220 KiB (2026-11-15)

The public budget of 130 KiB gzip initial JavaScript was below the framework's own cost:
a page with only Next.js, React and no product code shipped ~176 KiB, and React DOM alone
is ~74 KiB. It was therefore a permanent warning that could not catch regressions. The
owner replaced it with a ceiling of 220 KiB per public page (home, calendar and an event,
French and Arabic), enforced by the Lighthouse budgets check. Today's pages ship
203–206 KiB, so growth of more than ~14 KiB fails CI and must be justified or trimmed.

## Service worker: Serwist runtime bundled after the build (2026-11-15)

Serwist's Turbopack integration serves the worker from a `force-static` route handler
and states that it is for apps without Cache Components; this app uses Cache Components,
which forbids that segment configuration. Downgrading was ruled out. The worker uses
Serwist's runtime strategies, bundled with esbuild by `scripts/build-service-worker.ts`
after `next build` into `public/sw.js`, with the precache list injected at that point.

Choices that follow from the platform:

- Next.js sends `private, no-store` on every per-request page, anonymous or not, so the
  worker cannot use cache headers to keep personal pages out of its shared cache. The
  proxy marks responses to requests that carry a session cookie (`x-hec-session`), and
  the worker never stores those. Presence alone counts, even for an expired session.
- Precache is limited to the offline page per locale and the stylesheets; on activation
  the worker caches the build assets those pages name, so they hydrate offline. Those
  are mostly the chunks the first page already loaded and come from the browser cache. Precaching every build
  asset would download about 1 MB on a first visit over mobile data; other scripts are
  cached on first use.
- Client-side navigations fetch only router data. For a real navigation to a public page
  the worker also fetches the page in the background so it is readable offline later,
  at the cost of one extra page download per tap.
- Cloudinary images are fetched in CORS mode (Cloudinary allows it) so the cache holds
  real responses instead of opaque ones, which browsers count as several megabytes each.
- The Sentry SDKs do not support service workers; the worker sends envelopes itself
  through the pages' privacy filter.
- Lighthouse 13 removed the installability audit; Chrome's own installability verdict
  is checked in browser tests and in the preview and production smoke instead.
- The worker also registers on the `test` production build so browser tests exercise
  it; all other journeys block service workers.

## Administrator decisions: reasons in the audit log, inline decision panel (2026-11-15)

- The audit log's metadata stays closed (IDs and counts), with one text field: the
  administrator's decision reason. A refusal or suspension has to show who decided, when
  and why, and the organizer row only keeps the latest reason.
- Each decision names its one source status (approve: pending; reinstate: suspended)
  besides the transition table, because both lead to `approved` and "approve" must not
  lift a suspension silently.
- The decision step is an inline panel (reason box + buttons) as in the approved mockup,
  not a modal dialog; the queue and the review are two routes (list, then
  `/admin/organizers/[id]`) rather than the mockup's side-by-side panes, so each review
  has its own address and the phone layout is the same flow.
- Sidebar counters from the mockup are not shown yet; the overview carries the counts.
- Suspension and reinstatement send no email: no template is specified for them.
- Private documents open through a redirect to a five-minute signed link, written to the
  audit log on every view, rather than proxying the file through a function.

## Events without an organizer and their claims (2026-11-16)

- An added event is edited with the organizer's step editor under `/admin/events/[id]`
  (an `area` switch for links and the review's actions) rather than a second editor;
  the source and the main button are panels on its review step, and it publishes
  directly once complete.
- The main button's contact is stored on the event (`contact_email`, `contact_phone`),
  because an added event has no organizer record; the database requires it for an
  organizer-less contact button. An organizer's event still falls back to the
  organizer's contact.
- Every button change writes `event.button_changed` with the former and new modes, and
  a transfer writes `event.claimed` with the new organizer and the button before/after:
  the audit metadata gained `from`/`to` state codes (codes or ids only, never text).
- Claim evidence is one optional private file on the claim row, not an organizer
  document: resubmitting an organizer application replaces that organizer's documents.
- "Apply now and claim in one path": the claim page sends someone without an organizer
  account to the application with `?claim=<slug>`; after submitting they return to the
  claim, which can be sent while the application is pending. Approval of the claim waits
  until the organizer is verified.
- Approving a claim refuses the other pending claims on that event (their email says the
  event was entrusted to another organizer), keeps the source line as history, and keeps
  the current button unless the administrator ticks "switch to register".
- The claims queue has no page of its own: it is the "Claims to review" tab of the added
  events list, as in the approved mockup; each claim has its own review address.
- An administrator's date or venue change on a published added event is audited but
  does not ask moderators to re-check it.

## Registration questions: one list, stable ids, edits checked against saved answers (2026-11-16)

- Profile fields and custom questions share one table (`event_questions`), as one ordered
  list; profile rows carry `profile_field` and no label. The consent order is fixed
  (email, phone, city, birth date) rather than following the list, so the consent screen
  and the snapshot are stable.
- The builder offers profile fields as switches ("already in the profile") instead of the
  mockup's "Email" and "Phone" question buttons: the platform never asks for data it
  already holds.
- Question and option ids are created by the editor and kept forever; answers reference
  ids, so labels and translations can change after registrations. Removal becomes
  archiving once people registered.
- "Registrations exist" is read from `registered_count` until the registrations table
  exists; the registration flow switches it to any stored registration (cancelled ones
  keep their answers too).
- A newly required question is refused once people registered (earlier registrants have
  no answer to it), including restoring an archived required question.
- The "Student forum" template (level of study, field of study, programmes of interest,
  with phone and city) is data in three languages in `features/registrations/lib/presets.ts`:
  the question text is event content in the event's language, not interface text.
- The public event data does not carry the questions yet; the registration flow reads
  them through a cached query tagged `event:<id>`, which every save already expires.

## Registration screen: skip onboarding, confirmation window, places left (2026-11-16)

- Signing in on the way to a registration page returns there directly, not through the
  welcome onboarding: the page asks only for the profile fields still empty, which is
  fewer steps. The interests step stays available from the profile.
- The register action expires the count tag, and Next.js then re-renders the current
  page. Instead of redirecting a just-registered person to the card (which wiped the
  confirmation), the page shows the confirmation for `REGISTRATION.confirmationMinutes`
  (15) after registering, as the same client component; later visits go to the card.
- "View my card" opens the registrations page until the card page exists.
- "N places left" appears when strictly fewer than 10 % of the capacity remain (the
  mockup's 12 of 120 is exactly 10 % and would not show it), on the event page button
  and the registration screen, from the cached count (at most a minute old).
- The registration screen decides "full" with the cached count rather than the event
  page's cached copy, so a full event is announced before the form is filled.
- Two answers are treated as "the form changed": `CONFLICT` (the consent list changed)
  and `VALIDATION_FAILED` without field errors (the questions changed while the list did
  not). Both reload the questions and list and ask for the policy again.
- Data for added events (no organizer account yet) is shown as going to the event's
  organizer name, else the platform.

## My events and cancellation (2026-11-18)

- My events is the account home (the "Inscriptions" tab): the "next event" tile sits at
  its top rather than on a separate page.
- One item per event: after cancelling and registering again, the list shows the newest
  registration only; the old card link still shows "Cancelled".
- Upcoming/past split at the end of the event's last day in its time zone, the same
  instant the card turns `past`, so a late evening stays "upcoming" with a valid card.
  Cancelling stays refused after `ends_at` (unchanged rule).
- A cancellation expires the public count immediately (not throttled like
  registrations): otherwise "Register again" right after cancelling showed the event as
  full. Cancellations are bounded by the per-user registration limit.
- The register action now returns the card token, and the confirmation's "View my card"
  uses it (`RegisteredCardLink`): the link used to come only from a page re-render, which
  the throttled count refresh did not always trigger (re-registering within a minute
  linked to the list). No extra page refresh is made.
- The cancel outcome lives in a page-level provider: the action re-renders the page,
  which removes the cancel button that opened the sheet.
- The card email's cancel link opens a signed-in page in the focused registration layout
  (a dynamic route cannot use the account layout's URL-reading navigation outside
  Suspense). Older queued card emails keep linking to the card.
- Event cancelled: registrations stay confirmed (cards show "Event cancelled"); emails
  use a new lowest priority `bulk`, 200 queued by the cancelling request and the rest by
  the daily job (1000 per run) until the event's end, so no request loops over every
  registrant. Outbox ids are generated in the application, so the batch is a bounded
  select followed by one insert.
- The refusal after a check-in waits for check-ins (no table yet).

## Reminders: calendar days, morning cron, one-use opt-out link (2026-11-18)

- D-3 and D-1 are calendar days in the event's time zone, counted to its first day, not
  72/24-hour offsets: an event at 01:00 is still reminded "the day before".
- Each reminder stays due one extra day, so one missed daily run still reminds (D-3 on
  day 2, D-1 on the event day before the start); the windows never overlap.
- The daily cron moved from 03:00 to 07:00 UTC so D-1 reminders reach Mauritania
  (UTC+0) in the morning; the other daily steps are not time-sensitive.
- The email shows the full date instead of "tomorrow": on the free email plan a large
  event's reminders can go out later than planned. Reminders still queued when the event
  starts are deleted rather than sent late.
- Each registrant's payload is built when queued (title in their language, links), like
  the card email, so sending needs no query.
- The one-click opt-out acts on `GET` (it must work in one click from any mail client)
  and is single-use through a recorded nonce, so replaying an old link after reminders
  were turned back on changes nothing. A mail scanner opening the link first turns
  reminders off, which is reversible in the account. The landing pages are static.

## Web push: sibling outbox, four switches, 08:00 cron (2026-11-18)

- Push has its own `push_outbox` instead of a `channel` on `email_outbox`: one row per
  user is sent to every device of the user, with no address and no email budget, and its
  statuses differ (`skipped` by the rules). The drain reuses the email retry schedule.
- The in-app `notifications` row is the source of each push's text and its dedupe key;
  a category turned off writes neither row.
- Preferences follow the settings screen: four switches (event day and day before,
  changes and cancellations, card updated, for you) rather than one per category.
- Quiet hours use the time zone of the user's newest device (the outbox is per user).
- The daily cron moved from 07:00 to 08:00 UTC: at 07:00 the morning push would fall in
  the default quiet hours (22:00–08:00 in Nouakchott, UTC+0) and wait for the next kick.
  Reminder emails now go out an hour later.
- Push is offered only where a service worker is active. "Not now" is recorded with a
  plain request rather than a Server Action, so it never re-applies a navigation.
- `web-push` 3.6.7 (server only) sends with VAPID, a 5 s timeout and a 12 h TTL.
- The browser suite stands in for the push service only (automated Chromium has none)
  and runs those journeys on Playwright's full Chromium build: its headless shell
  refuses the notification permission.

## On-site check-in: soft removal, share lock, walk-ins without the online window (2026-11-19)

- A mistaken check-in is removed softly (`removed_at`, `removed_by`) and the unique
  "once per day" index is partial on live rows, so a corrected person can be validated
  again while the history stays for the audit and reports.
- A check-in locks the event row in share mode: check-ins of one event run in
  parallel, while a cancellation (which now refuses a checked-in registration) or a
  walk-in waits, so the two can never cross.
- Walk-ins use the same conditional counter update as online registration but not the
  online registration window (on site, registration has usually closed): a published
  event with a place left. Full is final; the stories give no override.
- The search is a server render driven by `?q=` (debounced) rather than a separate API,
  reusing the registrant list's trigram index and keeping one projection.
- Walk-ins get no card email: the email is optional and the person is already in.
- Event days referenced by check-ins cannot be deleted (`ON DELETE RESTRICT`): changing
  the dates of an event after check-ins started fails rather than losing attendance.

## Registrant exports: own xlsx writer, audit first, a row cap (2026-11-18)

- Excel files are written by a small streamed writer (`lib/spreadsheet.ts`) on
  `fflate` 0.8.3 (zip, no dependencies, server only) rather than a spreadsheet library:
  the maintained ones either build the whole workbook in memory or bring large
  dependency trees. Cells are inline strings; formula-like text gets the quote-prefix
  style, so it shows as typed and the file holds no formulas.
- CSV is comma separated with a UTF-8 BOM (Arabic reads correctly in Excel). Excel with
  a French regional setting may expect semicolons; the `.xlsx` export is the one meant
  for Excel.
- The audit row is committed in its own transaction before the stream starts: the
  rule is "written before the first byte, a failed log aborts". The row count is the
  count at that moment, and the stream stops at that number.
- One export holds at most 20,000 rows (`REGISTRANTS.exportMaxRows`); beyond it the
  organizer narrows the filters. The dialog shows the matching count first.
- The live list uses `router.refresh()` (focus, and a 30 s poll while visible in the
  active window), so the server renders the same projection as on first load.

## Organizer card artwork: fixed plate, server re-check, cleanup by reference (2026-11-21)

- The info plate (QR, name, reference) has fixed physical coordinates in every
  language. In Arabic only its content mirrors, so the QR moves to the right inside the
  plate. Scanning staff always find the code in the same place on the card.
- Artwork is the documented exception to the browser resize: the file must keep its
  exact print pixels. The server repeats `checkCardArtwork` from Cloudinary's stored
  metadata, because a browser check can be bypassed.
- Artwork-based (version 2) drafts are not edited in the template form. HEC fixes a
  file by asking for a new one: the organizer may replace the file while it is
  `submitted`, or start a new submission after requesting changes. This keeps the
  checked file and the approved design identical.
- Replaced or withdrawn files are not deleted on the spot. They stop being referenced,
  and the existing daily orphan cleanup deletes them after 48 hours. Files used by any
  template stay. This needs no Cloudinary call inside database transactions.
- `card-artwork-submitted` is batched by deduplicating per administrator per UTC day,
  at the lowest priority, so it shares the daily email budget without a new digest job.
- The screen variant is 840 px wide. `next.config.ts` image widths gained 840 so the
  loader's "widths equal variant widths" rule holds; covers asked at 840 still get
  `cover_wide`.

## Sponsor inquiries: public form, agency fallback, inbox (2026-11-22)

- Events added by the platform send inquiries to `AGENCY_CONTACT_EMAIL`. The agency
  address is deployment-specific and not known yet, so it is an environment variable
  rather than a constant. When it is unset, the first administrator receives them, so
  an inquiry is never lost. The admin console has no inbox for these events.
- Limits are 5 a day per sponsor email and 10 a day per client address, since offices
  share one address. The address check runs before Turnstile. A filled honeypot gets a
  success answer with nothing stored, so robots learn nothing.
- The full phone parser runs only in the action. The browser schema accepts any short
  text, which keeps `libphonenumber` out of the public page's JavaScript.
- Reply-to is a template output (`replyTo`) instead of an outbox column, so no email
  table migration was needed. It is derived from the payload at send time.
- Opening an inquiry marks it read with a conditional update in the detail read
  (`new` → `read` only). Every other change is an explicit button.
- The form page is not indexed: one form per event adds nothing for search. The For
  sponsors page is indexed and listed in the sitemap.

## Support requests: pipeline rules, timeline, method content (2026-11-22)

- The status only moves forward (`new` → `contacted` → `proposal_sent` → `won`/`lost`
  → `closed`); `closed` is final. The task gave the statuses but not the transitions,
  so the most conservative reading was taken; reopening can be added later.
- The timeline is the audit log for `support_request`, not a separate events table:
  every change already has to write an audit row, and note text stays out of both.
- One public note (the latest reply) is stored with its date, rather than a thread;
  each change is emailed and logged.
- Phone contacts are parsed by the full phone parser in the action only, as for
  sponsor inquiries. Sending is limited to 5 requests per organizer per day.
- The owner list always includes the viewing administrator (first), and accounts
  without a display name show their email, so assignment always works.
- The agency's method and rates are a static French block in
  `src/features/support/content.ts`; the actual rate grid is not known yet and is
  marked "to fill in" there.
- The admin console's main column now has `min-w-0`, so long filter rows scroll inside
  their own container instead of widening the page.

## Taxonomy references and suspension

- PostgreSQL records first use on event, interest, organizer and profile writes.
  The migration and seed protect legacy and default slugs. A never-used deletion
  keeps a hidden row so deployments and new entries cannot reclaim its slug.
- A merge requires an active destination. Published event URLs and snapshots stay
  intact. Redirects point to the latest destination, including after later merges
  or deactivation. City merges also move organizer and account profile references.
- Account status and organizer status are separate. Organizer suspension stops
  management, new submissions and option requests. Published events, existing
  registrations and check-in remain available. Suspending the account itself
  revokes its access immediately.
- Account details count events owned by the organizer and unassigned catalogue
  events created by the account. Account suspension notices use the existing
  notice outbox and email budget.

## Personal-data requests: deactivation, erasure scope, download proof (2026-11-22)

- The legal time limit is `DATA_REQUEST_DUE_DAYS = 30` until the legal basis is
  confirmed; it sets `due_at` and is shown to the person.
- An account owning an organizer with upcoming events is **not** deactivated by its
  deletion request: the request is flagged and waits for an administrator, so events
  keep running. Others are deactivated at once.
- Deactivation is the open deletion request itself (a session-create hook), not the
  suspension flag, so the accounts list does not show a deleted account as suspended.
- Erasure keeps the user row as a tombstone (every reference stays valid) and removes
  identity from **every** snapshot of the person, past and cancelled included. The city
  stays so organizers' breakdowns by city do not change; the birth date goes, so an
  erased registrant moves to "age not shared" in age charts. Totals, attendance and
  check-ins are unchanged.
- The final email is sent directly, before the transaction, so the address is never
  stored in the outbox; a rare transaction failure after sending can send it twice.
- The download is authorised by a 10-minute signed cookie scoped to the export route,
  set after a fresh code, rather than a token in the URL.
- After deactivation the browser is redirected to a public confirmation page, since
  the account pages are no longer reachable.
- Snapshot corrections only change fields the person shared (nothing is added) and the
  audit row records the field name, never the values.

## Live dashboard aggregates and bounded audit retention (2026-11-22)

The administrator overview uses indexed aggregates and a five-minute `admin:stats`
cache. On local Postgres with 50,000 synthetic registrations and 25,000 check-ins,
`EXPLAIN (ANALYZE, BUFFERS)` across the four periods put the slowest measured
aggregate at 120 ms. The project uses the live cache at this scale. Re-evaluate
precomputation if an aggregate exceeds 200 ms on representative data.

The audit log uses a database trigger to block changes and a single migration-owned
routine to prune at most 1,000 entries more than two years old per daily run.
The CSV limits and streams filtered rows and records the export before delivery.

On Neon, the retention routine sets the custom flag inside the function body and
restores the caller's value after the delete. The migration role can set the flag
within the transaction. Neon rejects the same flag in a function-level `SET` clause.

## Capacity thresholds persist with the event

The registration and walk-in counter updates hold the event lock when they detect
80% and 100% crossings. Each flag is recorded in the transaction that queues the
matching owner notice. The flags outlive the 30-day in-app list, so cancelling and
refilling a place or changing the event's capacity cannot repeat a threshold.
Operational pushes share the participant outbox, limits and daily job.

## Install offers and standalone launch

Use the indexed registration history to establish the first successful registration.
Concurrent submissions for one participant share a transaction-scoped lock, so one
registration earns the offer. The calendar and pre-scan banners use device-local
history. The public install guide and header menu remain available on demand.
The inline banners use native controls with button classes computed on the
server. This keeps the dialog library out of the calendar's initial scripts.

The manifest keeps its ID and shortcuts. Its start URL uses a locale-negotiated,
private redirect so an installed app opens My events for a verified session and the
calendar for everyone else. The worker treats the launch address as private. The
card-by-link install tile was superseded by the guided install experience.

## Public performance budgets and isolated load fixtures

The local gate checks the browser's external first-load scripts against both
the measured reference plus 10% and the 220 KiB public maximum. Lighthouse
blocks on the existing 2.5-second LCP budget. The warm-cache integration test
uses a test-only statement counter, and the prerender check reports empty shells.
The install guide uses the design tokens and Base UI tab behavior with button
classes assembled server-side. The isolated preview test uses synthetic
registrants and the test mailbox. See [performance](performance.md).

## Shared cache for public reads, frozen signed-in bundles, weekly usage email

Hosted measurement showed the database waking behind CDN hits: event pages and
the calendar finish each response in a function, and plain `use cache` entries
lived in one instance's memory. Public request-time reads (event lists, counts,
event and organizer by slug, taxonomy, landings) now use `use cache: remote`,
the Vercel Runtime Cache. It supersedes the earlier note that the remote cache
was not needed. Hobby includes 1 million reads and 200,000 writes a month and
pauses caching rather than billing when they run out; signed-in and
administrator reads keep plain `use cache`.

The 180 kB signed-in first-load target is below the shared framework itself.
Each signed-in route instead keeps its measured build size as a reference, and
the gate fails on growth over 10%. Lighthouse budgets for signed-in pages are
unchanged.

The weekly provider usage report is a Monday step of the existing daily Vercel
cron, not a scheduled workflow, because the repository runs no hosted CI. It
emails active administrators, flags services from 70% of a free limit, and
reports a provider it cannot read as unavailable. See [performance](performance.md).

## Hosted LCP on image-led pages accepted as a known gap

The hosted audit measured 2.8–3.4 s simulated slow-4G LCP on home, calendar,
domain and month landings and the install guide, against the 2.5 s budget,
while the browser painted the same elements in under 1 s. The cost is the
JavaScript already accepted under the 220 KiB public budget. The owner chose
one cheap fix (no display-font preload) and accepted the remainder; the local
gate keeps 2.5 s and field LCP is watched in PostHog. See [performance](performance.md).

## 2026-11-24: Production domain events.mr with DNS on Cloudflare

Production moved to `events.mr`, registered with the Mauritanian registrar NEOTIC. NEOTIC
has no self-service DNS panel, so the nameservers point to Cloudflare's free plan, where
all records are managed without contacting the registrar. Vercel serves the apex; `www`
and the old `vercel.app` address redirect to it with 308, because authentication and
Turnstile accept only the configured host. Resend verifies the domain for email (SPF,
DKIM, DMARC at `p=none` until reports are clean).

## 2026-11-24: Pre-launch gate in the proxy

Before launch, production must stay invisible to the public while the owner uses it. A
secret-link cookie checked in `proxy.ts` was chosen over Vercel password protection
(paid plan) and Cloudflare Access (requires proxied DNS and shows a login screen, not a
branded page). The proxy is not a security boundary: the gate only hides pages, and
every action keeps its own authorization.

## Public caching, telemetry and recovery

Public pages keep their prerendered HTML and use a source-restricted Content Security
Policy. Next.js supplies inline bootstrap scripts for that cached HTML. Account,
registration, card, organizer, admin and scanner documents render per request with
a fresh nonce. Their script policy uses the nonce and strict-dynamic. The browser
reloads when moving from a public document into a private area. Report-only mode
in preview helps detect violations before enforcement.
[Next.js CSP documentation](https://nextjs.org/docs/app/guides/content-security-policy)

PostHog uses anonymous memory-only capture and honors Do Not Track. Application
logs and Sentry envelopes omit account identifiers, supplied field names and raw
error text.

Each Sunday a Vercel cron streams a read-only Neon snapshot through gzip and age
into a dedicated private Vercel Blob store. It keeps the latest eight archives.
A non-syncing client Keychain stores the recovery identity. Only its public
recipient is required by the function. The Monday usage report flags a failure
or an archive older than eight days. [Operations runbook](runbook.md)

## 2026-11-24: Product renamed Events.mr

The product is Events.mr in every language (Latin script in Arabic); HEC stays the
operating company, so moderation, verification, agency card design and invoice copy keep
"HEC". Each remaining "HEC" was decided by that rule.

- The header wordmark is inlined (it inherits `currentColor`) from path data compacted
  to relative commands with one decimal: about 22 kB raw, 8 kB gzip, visually identical
  at full size. `BrandLogo` (mascot + wordmark) is used only by server components, so
  client bundles carry the mascot and its small E alone.
- Generated icons, email images and the preview image replace the old files at the same
  paths, so manifests, push payloads and old links keep working. The Apple touch icon is
  full bleed because iOS applies its own rounded mask.
- Only the icons cache version moved (`hec-icons-v2`): a global cache bump would also
  discard saved registration cards on installed devices.
- The email display name comes from `APP_NAME`; `EMAIL_FROM` only supplies the address,
  so a stale name in the deployment variable cannot reach recipients.
- The pre-launch coming-soon page shows the wordmark under the mascot, as on the opening
  screen design; the installed app's launch splash is drawn by the system from the
  manifest name and icons.

## 2026-11-25 — Cloudflare on the canonical production domain

Vercel requires plain HTTP to reach its ACME validation path, so a Cloudflare redirect
rule upgrades other HTTP requests while leaving that path available. Full (strict)
validates Vercel's origin certificate. Only hashed Next.js assets are eligible for
Cloudflare caching, so publishing takes effect through Next.js tag invalidation and
service worker updates still revalidate at the origin.
[Vercel reverse proxy guidance](https://vercel.com/docs/security/reverse-proxy)

Verified Proxy Lite recognizes Cloudflare for Vercel's edge. The application separately
authenticates its Cloudflare zone with a request header that Cloudflare overwrites. It
then uses the validated visitor address for rate limits and a namespaced HMAC in
request-driven audit rows. The Vercel-owned forwarding header handles direct traffic,
including a DNS-only recovery.
[Cloudflare request header transforms](https://developers.cloudflare.com/rules/transform/request-header-modification/)

The Free Managed Ruleset is provided by Cloudflare. The sign-in burst rule covers the
localized form route because Next.js posts both code actions there and Free limits
matching to path or verified bot fields. The app retains its existing IP and email
budgets and Turnstile. Free Bot Fight Mode stays off so endpoint-specific rules can
protect forms without challenging scanner sync.
[Cloudflare rate-limit fields](https://developers.cloudflare.com/waf/rate-limiting-rules/) ·
[Cloudflare Bot Fight Mode limitations](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/)

## 2026-11-25: Text in another script keeps its own direction in Arabic

A right-to-left review of every screen at 360 px found the layout mirrored correctly,
but Latin text inside the Arabic interface was misplaced: a French description showed
its full stop at the start, and the card cut "Forum des études" to "…rum des études".
Fields now use `unicode-bidi: plaintext` through one rule in `globals.css` instead of
`dir="auto"` on the protected shadcn `Input` and `Textarea` (both engines verified);
displayed text uses `dir`/`<bdi>`. Consequence: a Latin value typed in an Arabic form
aligns left, as browsers do for `dir="auto"`.

## 2026-11-25: Event titles carry their language in lists

Events are shown in the language they were written in, so a French list can show an
Arabic title and the reverse. List queries now return the title's language; titles get
`lang`, `dir` and a class that aligns them like the page (`text-align: end` when the
directions differ, because Chromium does not apply `match-parent` here). Arabic titles on
French pages attach the Thmanyah variable to the title only: the font downloads only when
such a title is shown, keeping French pages free of it otherwise. Unit tests stub
`next/font/local`, which only runs through the Next.js compiler.

## 2026-11-25: The quality gate reuses checks that passed with identical inputs

`pnpm verify` took 17–29 minutes, mostly the 412-test two-engine browser suite and
Lighthouse, and a fix after a failure meant running all of it again. Affected-test
selection would rarely shorten the final run: 53 of the last 60 merged changes touched
message catalogues, shared libraries, layouts, schema or configuration, so an honest
dependency rule selects almost every journey. The full gate's scope therefore stays
unchanged, and three narrower mechanisms remove repeated work:

- `pnpm test:related` runs, at checkpoints, only the unit and integration tests that
  import a changed file (Vitest's import graph); anything the graph cannot see runs all.
- `pnpm verify --resume` reuses a check, or a browser spec file, only for a recorded pass
  with an identical hash of its inputs (files, lockfile, gate code, UTC date, Node and OS, local env
  files, referenced environment variables, database server and browser versions).
  Failures, interrupted runs and runs whose sources changed are never reused. A plain
  `pnpm verify` still runs everything.
- The monitoring suite builds into `.next-preview`, so it no longer replaces the test
  build and both Turbopack caches stay warm (test build 76 s → 49 s, preview 56 s → 37 s).

Browser results are keyed by the whole browser suite (every spec, helper, fixture and
the seeding inputs), because journeys share one database in a run: one spec's change
can invalidate another's pass. Results are kept per spec file only to rerun just the
failed files when nothing changed. A change to the gate or the test infrastructure makes
`--resume` run everything once before reuse resumes. Heavy runs take a machine-wide lock
(`~/.cache/dev-gate.lock`, shared with other local projects' gates). Parallel integration tests
were not adopted: they rely on per-file module isolation (599 failures without it).

## 2026-12-02: Feedback while request-time pages load, and email sent newest first

Staging testing showed three things that read as "nothing happened":

- **Navigation to request-time pages.** The calendar, its filters, "Load more", the
  breadcrumb back to the calendar and the profile tabs render on the server per request.
  The catalogue deliberately has no route loading state (results must be in the HTML),
  so a click changed nothing until the page arrived. `LinkPending`
  (`src/components/link-pending.tsx`, built on `useLinkStatus`) now shows a spinner in the
  clicked link and dims the calendar results (`aria-busy`); the filter form wraps its
  navigation in a transition and dims the results the same way. Prefetched destinations
  show nothing, as before.
- **Email order.** The after-response kick sent the three oldest queued rows, so a card
  or cancellation waited behind any backlog until the daily cron. The kick now sends rows
  queued in the last minute first, then the backlog (5 rows). The application's daily
  cap (100 a day, 30 kept for sign-in codes, `EMAIL_DAILY_LIMIT`) is removed: the project
  moves to Resend Pro (50,000 a month, no daily cap). Sends are still counted for the
  dashboard and the usage report, whose Resend line is now monthly only.
- **"For you" after editing interests.** `refresh()` leaves the browser's prefetched
  pages in place; saving interests now also updates a per-reader tag (`readerTag`), which
  no shared cache entry carries, so the browser drops those pages without touching the
  public cache.

On phones the card image goes through the share sheet (iPhone ignores downloads of
generated files); when the phone no longer counts the tap, the button asks for a second
tap, which shares the image already made. Text fields use 16 px on touch screens so iPhone
no longer zooms into them.

The deferred footer (`content-visibility: auto`) now reserves its content box only
(`contain-intrinsic-size` excludes padding): reserving the padding too made pages shrink
by 24 px when the footer rendered, and on iPhone a tap near the bottom of the event page
landed beside the organizer link. `developer-credit.spec.ts` checks the reserved and
rendered sizes match.

## 2026-12-02: Desktop pages are measured against the mockups

The desktop pages had drifted from the approved designs because nothing compared them.
`pnpm visual:compare` now renders each mockup and its page at the reference width and
reports geometry, computed-style and pixel differences (two small development
dependencies: `pixelmatch` and `pngjs`). It stays out of the gate: it needs the mockup
export and costs a full browser run, so it is run by hand per screen while fixing. It
seeds the mockups' sample content into a database of its own, rebuilt per run, so the
posters (which carry other brands' logos) can never reach a real database.

The desktop top bar's account button is per request (session) inside Suspense with the
signed-out button as its static fallback. Public pages become partially prerendered
instead of fully static; the anonymous path still never touches the database, and
catalogue pages already streamed per-request content the same way. The account sidebar
comes from a nested route group's layout so that only the account pages get it, without
reading the URL on the server.

## 2026-12-02: The organizer sidebar finds the current event in the address

The organizer design shows the event being managed at the top of the sidebar, with the
event's pages listed under it. The workspace layout cannot see a child page's `[id]`, and
a per-page sidebar would duplicate the layout on every event page. The server sends the
organizer's latest 50 events (id, title, cover, a formatted date and status) with the
sidebar, and a client component picks the one named by the address (`useParams`). An
older event outside that list simply shows no tile; the page itself is unaffected. The
event pages are listed only while an event is current, because each needs one; outside
an event, the sidebar keeps the workspace destinations. The admin sidebar's counters
reuse the dashboard's queue counts (six small aggregate queries per admin page), read
live like the dashboard's queues. To stay inside the organizer route's JavaScript
budget, the client part carries no icon or image code: the server renders the icons and
builds the small cover's delivery URL, and the tile uses a plain lazy `<img>`.

## 2026-12-03: The production smoke names its rollback target

After a failed smoke test the script ran `vercel rollback` without a target. That form
only prints the rollback status and exits successfully, so the script reported a
rollback that never happened. It now records the serving deployment before the merge
goes live, rolls back to it by id, and trusts only `/api/health`: the rollback counts
once production serves another commit. The deployment smoke test of the installed app
also gets a budget covering its 30-second wait for the worker, which on a cold
deployment had used up the whole default test time.

## 2026-12-04: Desktop type sizes are tokens, so Arabic keeps its own rules

The desktop design uses a few sizes that the phone scale has no step for: a 48 px home
hero, a 44 px page title, 22 px tile titles and 17 px compact card titles, with tight
line heights and negative tracking. Arbitrary classes would apply that tracking to Arabic
too, which the design forbids for a connected script. They are theme tokens instead
(`text-hero`, `text-title`, `text-tile`, `text-lead`). The `:lang(ar)` block resets their
tracking and raises their line heights, as it does for the other tokens.

The event page marks Events as the current section with `aria-current="true"`, not
`"page"`, because the page is under that section, not the section itself.

## 2026-12-04: On a computer, the install guide points to the phone

The app is meant to be installed on the phone people bring to the event, so the desktop
install guide leads with a QR code that opens the same guide on a phone, then shows the
iPhone and Android steps side by side. The per-device tabs stay on phones and tablets,
where they pick the visitor's own device. Installing on the computer itself stays a one-line
instruction; the browser's own install button is unchanged. The QR code is drawn on the
server by the same encoder as the attendee cards, so the page ships no extra JavaScript.

## 2026-12-04: Onboarding and registration show the top bar on desktop only

On a phone, sign-in, onboarding and registration are focused screens without
navigation bars. The desktop design draws onboarding and registration under the site's
top bar, in wider columns, while sign-in keeps its dark brand panel. Onboarding
therefore leaves the `(auth)` group for its own `(onboarding)` layout (same address),
and both layouts render the top bar only from `lg`, so phones keep their markup. The
cancel confirmation stays one component: a bottom sheet on phones and, from `lg`, the
same sheet centred as a dialog, as the design draws it.

## 2026-12-04: Desktop account pages keep their existing features

The desktop designs of the account pages also show things the product does not have
as such: past registrations as a table beside the upcoming ones, interests and
preferences edited on the profile page, a "who received my data" table, direct
download buttons, a list of saved cards on the offline page and upcoming events on the
not-found page. These pages keep their current behaviour (tabs with cursor pagination,
separate interests and preferences pages, downloads confirmed by an emailed code) and take the
designs' layout around it: tiles, columns, order and type. The calendar action of a
registration moves to an icon in the card's corner so the card and cancel buttons fit
one row beside the cover, as drawn.

## 2026-12-04: The quality gate runs on GitHub Actions in a public repository

The full gate took about 25 minutes on the 8 GB development laptop, where memory pressure
made WebKit journeys fail on timing, and the laptop could do little else meanwhile. The
repository is now public, so GitHub's standard runners are free with no monthly minute
limit and larger than the private-repository ones. Every pull request to `main` runs the
same checks as `pnpm verify --lighthouse` in parallel jobs: `pnpm check` itself (one
definition of the static checks), one production build shared as a file with eight
browser shards, the warm-cache check and the Lighthouse budgets against that build
(the 16 public pages split over five jobs with `LIGHTHOUSE_SHARD`; locally all run), and
the monitoring suite. Each shard has its own database, so journeys in different shards never
share fixture rows. Documentation-only pull requests skip the heavy jobs; a single
aggregate **Quality gate** result is what the `main` ruleset requires, which branch rules
on a free plan allow only for public repositories. The code is visible to anyone; no
license is granted, so it stays all rights reserved. Production deployment and the
post-merge `pnpm smoke:production` with its rollback are unchanged. `pnpm verify` stays
the local fallback if the repository becomes private again.

## 2026-12-04: The organizer dashboard reuses the report's aggregates on desktop

The desktop design of the event dashboard adds registrations per day, an age breakdown
and the latest registrations. The first two come from the participation report's cached
aggregate queries (counts per day and per age band, no person), which the organizer can
already open for free, so the dashboard adds no new statistics and no new cache. The
latest registrations reuse the registrant list's query (three rows, confirmed only) and
show only the name and, when the participant shared it, the phone, like the list itself.
Design items that need data the product does not keep (how a participant heard of the
event, exports per day, scan counts per agent) are left out rather than invented. The
"what a scan agent sees" tile is also left out: an agent's check-in search shows phone
numbers too, so the drawn list would mislead organizers.

## 2026-12-04: Desktop authoring pages keep the product's steps

The desktop designs show a three-step event wizard (details, questions, registrations
and options) with a live calendar preview, and a scanner page that hands off to the
phone through a QR code. The product's event form has eight steps, saves each one, and
previews the public page at the review; the scanner runs in the browser that opens it.
The desktop pages therefore take the designs' layout (columns, header row, side column,
step row) and keep the product's steps and behaviour: no step is merged, no live preview
is added, and the scanner's phone hand-off is an open product question rather than a
desktop-only behaviour. The back links of the event form and card pages are hidden from
`lg`, as on the other event pages, because the sidebar leads back.

## 2026-12-04: Admin desktop pages keep a list page and a review page

The admin designs draw most queues as a list beside the selected item (organizer
verification, moderation, claims, options, accounts) and the card templates as three
columns with a live editor. The product opens each item on its own review page, whose
address can be shared and reloaded, and whose decision forms are already tested. The
desktop console therefore takes the designs' page frame (full width, 30 px titles,
filter pills on the page, sentence-case table headers, one white tile per table) and
keeps the list and review pages; the dashboard keeps all the figures, trends and
operations the platform reports. The reference-data page gets the designs' table with
the three languages side by side, because it shows the same data in less space.

## 2026-12-07: Organizers navigate from their events, with one account menu

Organizers walking the workspace found three menus that overlapped: the account button
led to a sidebar of seven settings pages, the organization dashboard repeated links the
sidebar already had, and the event pages sat in the same list as the workspace pages.
Navigation now follows what an organizer does. The organizer's home is Mes événements
(`/organizer` redirects there once approved, and the organization dashboard is gone:
each event keeps its own overview). Creating an event is the sidebar's first, primary
action. An event's pages appear in their own group, under the event, only while that
event is open, and pages for paid options the event does not have are hidden; their
addresses lead to the paid options instead of a 404. One account menu, the same in the
top bar and at the foot of the organizer sidebar, holds the person's destinations and
sign-out, and the account settings are one Paramètres page with tabs. On a phone an
approved organizer keeps the same bottom bar in every area. Names follow the place a
link leads to: "Profil public" for the organizer's settings, "Aide de l'agence" for
support, "Options payantes" for the options page.

## 2026-12-08: The WebKit scanner journey is quarantined until its camera feed is fixed

The scanner journey (`tests/e2e/scanner.spec.ts`, "an invited agent scans a valid, used
and invalid card…") failed intermittently on mobile WebKit in CI: the fake camera feed
sometimes never showed the held frame, so the quality gate failed on unrelated pull
requests and needed reruns. The test is marked `test.fixme` on WebKit only; Chromium
still runs the whole journey, in French. Until the fix lands, the Arabic run of this
journey is not covered. The proper fix makes the test wait for the camera to deliver a
frame instead of failing on the first check, then removes the `fixme` line.

## 2026-12-08: Creating an event takes four steps, with examples in every field

Organizers found the event form long and unclear: a first screen asking for a language
and a time zone out of about 400, eight steps with no sense of progress, latitude and
longitude fields, translations in tabs on several steps. The form now has four steps
(L'essentiel, Date et lieu, Inscription, Programme et plus), the last one marked
optional, with the share done and the minutes left. The first screen asks only the name
and the dates: the language is guessed from the name and can be corrected later, and
times are Nouakchott's (events elsewhere keep a saved zone). The place takes a map link
or coordinates in one optional field instead of two coordinate fields, read in the
browser and on the server by one rule; shortened links are refused because they hide the
position. Translations, with their audience and programme, are edited together in the
last step and saved per language. Times use a picker built from the shadcn select (hours,
five-minute steps) to match the date picker. Question templates follow the event's type,
and new events share the phone number by default because organizers reach participants
by phone. Each step can hold several sections that save on their own, so the stored
steps and their rules did not change; old step addresses still open the right step.

## 2026-12-09: A new event warns on a past date and proposes an end time

The create screen warns, under the start, when the date has passed in the event's time
zone: such an event cannot be sent for review, and the organizer used to find out only at
the review step. It is a warning, not a validation error, so a draft can still be created
and corrected later. Once a one-day event has a start time, the end time is proposed
two hours later (`EVENT_AUTHORING.proposedLengthMinutes`, capped at 23:55 so the end never
falls before the start) with a line saying so; the proposal follows the start until the
organizer picks an end. Both apply to the create screen only: the schedule step edits
saved dates, where a past date can be legitimate for an event that already took place.

## 2026-12-09: The test camera hands its painted frame to pixel reads

The WebKit scanner tests kept failing on CI with the camera feed playing (live track,
time advancing) but still showing a blank frame: WebKit's canvas capture stopped
delivering new frames on a busy runner, so waiting longer would not help. The fake
camera in `tests/e2e/scanner.spec.ts` still plays a canvas stream in the `<video>`, but
any `drawImage` of that video (the scanner's own pixel decoder and the test's check)
now receives the painted canvas, which is what the camera holds. The app's decoding
code runs unchanged; only the browser's capture pipeline is bypassed. The WebKit
quarantine of the agent scanner journey (entry of 2026-12-08) is lifted, so the
Arabic run is covered again.

## 2026-12-10: The organizer request is a page of its own, and verified names are locked

Applying to become an organizer is a one-time request, not a setting, so its page left
the account's settings tabs: the state is the title, it says the team usually answers
within 48 hours (owner decision), shows what was sent, and says that answers and
documents are kept when a request must be corrected. One idea had seven names; there are
now two: "Devenir organisateur" (the act) and "Ma demande organisateur" (the request), and
"Espace organisateur" names only the workspace. The workspace sends anyone not approved to
that page, and an approved organizer opening it goes to their events.

A verified organization could rename itself instantly and keep its "Organisateur vérifié"
badge. The owner chose to lock the name: a new name is a request with a reason that an
administrator accepts or refuses, and the page keeps the current name meanwhile. The
organizer support requests were not reused for it: they are the agency's sales pipeline
(won, lost), not a verification.

Organizer settings now preview the public card while editing, group the fields, flag and
can discard unsaved changes, and open the public page in a new tab. A secondary button
inside a white tile takes the canvas tone (`globals.css`), so it no longer disappears on
the tile. A logo is picked from files only (no "take a photo"). The public phone stays
required: the original specification asks for a public contact email and phone.

Design mockups are no longer followed as they are (owner decision of the same day): a
screen is improved when that serves people better, with the same tokens and components.

## 2026-12-10: The public organizer page shows every contact, its facts and its history

A review of the public organizer page found that an email hid the phone number, that
cancelled past events looked held, and that both lists stopped at 12 without saying so.
The page now offers every contact the organizer gave, calling first: people here reach an
organizer by phone more readily than by email, and on many phones an email link opens a
mail app with no account. The owner chose to make the organization type and city public;
both are collected with the application. The "events held" count leaves out cancelled
events so the record is not overstated.

Lists show 12 events, then the rest from a disclosure in the same page, up to 120 per
list. A cursor-paged list was not needed: an organizer's history grows slowly, the rows
are light, and the heading always shows the true total. If an organizer ever passes 120
past events, the list gains a "load more" like the calendar.

## 2026-12-11: My events searches every tab and puts returned events first

A review of the organizer's event list found that a search only looked in the open tab
(a past event "did not exist" when searched from Upcoming), that an empty search offered
to create an event (inviting duplicates), and that an event returned by the team was
only visible inside Drafts. A search with no tab chosen now looks through every tab, and
the tabs count its results; returned and waiting events get a notice above the tabs on
every tab. The page header lost its create button, which repeated the sidebar's.

Each status now has one name written from the organizer's side: "En vérification"
(was "À modérer", the administrator's task) and "À corriger" (was "Refusé", though the
event can be fixed and sent again), in the list, the editor and the sidebar alike.

## 2026-12-11: The registrant list serves event day as well as the weeks before

A review of the registrant list found it was built for following registrations, not for
the day of the event: phone numbers were plain text, a registrant's sheet offered no
action, and the summary gave cancellations a tile while the number of people present
appeared nowhere. From the event's first day the list now leads with attendance and with
check-in, and a sheet offers call, WhatsApp and email links and, while the event runs, a
link to check that person in. The switch reuses the dashboard's rule (`overviewNextStep`)
so both screens change emphasis on the same day. Check-in itself stays on its own screen:
the sheet links to it instead of duplicating its rules.

Sorting is limited to newest or oldest first: the list is keyset-paged on registration
time, and sorting on other columns would need other indexes and cursors. A previous page
reuses the same keyset read in the other direction instead of keeping a stack of cursors
in the address.

## 2026-12-14: Check-in works as a loop at the door

A review of the check-in screen found it was built as a page, while the work at the door
is a queue: after each validation the operator had to clear the search by hand; two
registrants with the same name and no phone looked identical; a search that found nobody
led nowhere; and the 20-result cap was silent. A validation now empties the search and
puts the cursor back, and keeps the person, with the undo, in a line above it; Enter
validates a single result. Rows carry a second detail (registration date) and flag
namesakes. The registration date was chosen over a masked email because scan agents see
this screen too and may only see names and phone numbers.

The counts refresh every 30 seconds while the screen is visible and check-in is open on
today's date, as the registrant list already does: other doors (the QR scanner) change
them. The refresh only runs while someone has the screen open, so the cost stays within
the Hobby plan. The scanner's manual tab keeps its previous behaviour; the loop is for
the organizer's screen.

## 2026-12-14: The participation report leads with the result

A review of the report found it was ordered like its queries: four equal tiles
(with the accent colour on cancellations), the registrations line, every answer, and
the attendance last. Organizers open it to learn how many people came. The page now
opens with where the event stands and when the figures were read, then a summary of
registered, present and attendance rate; attendance comes before registrations and
answers when the paid option provides it. Online and on-site registrations are shown as
the split of the registered total, not as separate figures, and cancellations move next
to the registrations line.

The page title stays "Participation report", as on the other event screens, and the
event's name sits under it in the body colour. "Save as PDF" became the main button,
because the PDF is the version organizers hand to sponsors and partners. The locked
attendance preview is no longer printed, so a free event's PDF carries no offer.

## 2026-12-14: Paid options are asked for in one tap; the price is agreed by phone

Paid options are the platform's revenue, and a review of the options page found that
organizers rarely reached it and that asking felt like paperwork: four steps (request,
quote by email, accept in the app, pay, wait), an empty message box per option, and a
plan table before the first button. In practice the agency agrees the price with the
organizer by phone and is paid outside the platform, so the in-app quote and acceptance
added steps without adding information.

The organizer now taps "I'm interested" (or "I want both"); the agency calls back on the
number we already know (the one typed, else the organization's, else the account's),
agrees the price and is paid offline, and an administrator activates the option. The
amount, payment and invoice are recorded with the activation when the administrator has
them; none is required, and the database no longer requires an invoice before
activation. Requests left in the former quote steps are handled like new ones.

Because calling back quickly is what sells, each request is emailed and pushed to the
administrators at once instead of waiting for the daily summary. This is an exception to
the "administrators get one daily summary" rule, decided by the owner. Organizers also
see, per event, which options are active or in progress: chips in the event list, a
"My options" page and a pill on the event's "Options" item until the QR option works.

## 2026-12-15: Paid options are offered where they help, with a few reminders

Organizers who never opened the options page never learned that the options exist. The
owner asked for them to be shown in many places and at many moments, with email and push
reminders. Each event screen now offers the one option that helps there, and the request
is sent from that screen.

Only one dialog exists, after the organizer's first share of an event. A dialog on page
load would stand between organizers and the screen they came for, on every event; a
dialog after sharing comes when registrations are about to arrive, and closing it is
final for that event.

The platform otherwise emails people only about something they did or asked for; the
reminders are an exception, decided by the owner. They are bounded: one a day per event, three per event over its
life, none once the organizer has asked for the option, even if that request was closed
on the phone, and none on the day itself, when the agency could no longer set it up. The
push follows the "Options and cards" notification setting.

## 2026-12-16: The editor's progress counts only complete steps

The step list used to tick every step behind the organizer and fill the bar by position,
so the review showed 100 % and four ticked steps above a list of missing items, with the
send button disabled. A step now counts only when the submission rules find nothing
missing in it; one left incomplete shows how many items it lacks. The rules are the
same ones that allow sending, so the bar and the button always agree. Steps ahead stay
neutral (the organizer has not reached them), and the Registration and Programme steps,
which require nothing, are ticked once passed.

On wide screens the steps moved from a row above the form, which wrapped onto two
lines, to a sticky column beside it, where the status banner already was.

## 2026-12-16: Administrators find the console from the site; harsh decisions confirm first

The console had no way in: an administrator typed `/admin`, and the header still offered
**Organisateurs** (the become-organizer page), which made no sense for them. An
administrator now signs in to `/admin`, the header pill and the menus show
**Administration** with the number of items waiting, and the console's account tile leads
back to the site. The reminders (follow-ups, data requests coming due) are left out of
that number, which counts only work that waits for a decision.

Refusing, suspending, reinstating, returning, unpublishing and cancelling reach someone
else by email and are hard to undo, yet they were one tap next to the approve button.
They now open a confirmation in the decision panel that says what will happen and asks
for the reason there. Approve and publish stay one tap, as the common, reversible path.

## 2026-12-16: The console opens on the work waiting, and the event beside its decision

The dashboard was ordered like a report: twelve equal figures, three charts and the
breakdowns came before the queues, the only part that asks for action. It now opens on
the queues that have work, and the figures are grouped and say which period they cover.
Lime marks work waiting and nothing else.

On the event review the decision came first and the preview of the public page last, so
an event could be published without being seen. The preview now fills the main column
and the decision stays in view beside it. The preview is shown in one column there,
because the page's two desktop columns crushed its tiles in the narrower space.

Supporting documents are listed with their format and upload date. Their original file
names and sizes are not stored, so showing them would need a migration and a change to
the upload; that is left until an administrator asks for it.

## 2026-12-16: Account decisions confirm first, and the records answer by name and time left

Every account decision now opens a confirmation, as organizer and event decisions
already did. An administrator can no longer suspend their own account: the server
refuses it (the page shows a note instead of the form), which also makes "the last
administrator suspends themselves" unreachable without a new error. The reason for a
suspension needs at least 5 characters, like the other admin decisions.

The audit log was searched by email or ID only, so finding what "Ahmed" did meant
looking up his account first. Actor and item now accept part of a name. The log's own
export entry records only that a name search was made (`search: true`), because the
audit metadata holds codes, dates and IDs, never typed text. The actions outside every
family are a filter value (**Autres actions**) rather than a family, which keeps the
rule that each action belongs to at most one family.

The data-request page opened on the intake form, which pushed the queue below the fold
although its job is never missing a 30-day deadline. The queue now comes first, ordered
and worded by time left, with the intake in a side sheet. A request in progress had a
check mark, which read as done; it now has its own hourglass tone.

## 2026-12-16: An added event is managed from its own page, and lists say what a row does

An event added by the team could be published from its editor but not taken down: an
administrator had to find it in the moderation first. Its page now offers unpublish and
cancel through the moderation's own action, so the rules, the notices to registrants and
the audit entries stay in one place. The team's cards moved from the last step to every
step, because source and button are not a step of the listing.

Progress used to mean "how far the reader is", which showed 0 % on a complete live event
opened at its first step. It keeps that meaning for an organizer's first draft and means
"how complete the listing is" everywhere else. On a live event every save is public at
once, so saving is the main button and moving on is named "Enregistrer et continuer" when
there are changes.

In the taxonomy, a duplicate slug answered "this information changed, reload the page".
Reloading never helped, so it has its own error. The merge preview no longer needs a
button: choosing the target is enough, and the confirmation names both entries.

## 2026-12-16: Admin lists go back a page, and the current filter is outlined

Keyset lists only went forward, so returning meant starting again from the first page.
They now read backwards from a cursor too. Page numbers were not added: they would need
offsets, which skip or repeat rows when the list changes while it is read.

The current filter was solid black, like the main button and the current section, so
three black shapes competed on every list. It is now outlined.

The role "Participant" was shown beside people who also run an organizer. The accounts
pages now call it "Accès standard", as it only says that the person is not an
administrator.

## 2026-12-16: The team edits an added event on one page, with one save

The team used the organizer's step-by-step editor. Steps help someone write a first
listing; the team mostly corrects one that exists, and had to find the step, then save the
steps, the source and the main button separately. The page now shows everything and one
bar saves it. Drafts no longer save themselves there: the main button is audited at each
change, so saving while typing would fill the log, and two ways of saving on one page
would be worse than one. The organizer's editor keeps its steps and its autosave.

An event with an organizer still opens in the moderation review, because only its
organizer may edit it. Both pages share one frame, so the title, facts, decisions and
history are in the same place.

## 2026-12-16: Waiting requests are call lists, and calls are noted apart from the history

Organizers are promised a call within 24 hours, but both admin queues read newest first,
so the longest wait sank to the bottom. Paid options and support now open on what is left
to do, the most pressing first, with the number on every row and a "late" mark after 24
hours. One call covers both options of an event, so it is one row and counts once.

Calls are in their own table (`option_request_calls`), not in `option_request_events`:
organizers read that history, and "no answer" or a note about a price must never reach
them. A call writes an audit row with its outcome, never the note.

The deal can be completed after activation, because the amount, payment or invoice often
come later. Closing and switching off take two presses and say what happens; neither
sends an email, and the page says so.

## 2026-12-16: Card designs open on requests, and every step can be taken back

The templates page listed designs alphabetically and hid the organizers' briefs below
them, so the work waiting on the agency was the hardest thing to find. It now opens on
open requests (soonest event first, counted in the admin queue), then designs sent back
with changes, then the latest touched.

Three actions were missing and each one forced a workaround: a design sent by mistake
could not be taken back, a design could not be taken off an event, and a variant meant
rebuilding from scratch. Withdraw, remove from the event and duplicate now exist. None
sends an email: withdrawing leaves the organizer's link showing that nothing waits, and
removing puts the standard card back at once, which the confirmation says.

The standard card keeps its editor rather than a separate "draft and publish" flow: the
page shows the live card first, saving asks for confirmation with the card before and
after, and the original lime ticket can be restored in one step. Drafting a standard
card nobody can review would add a state without a reviewer.

## 2026-12-17: The door sees names on repeats, and pending invitations can be resent

An offline entry for a card missing from the device list used the same amber and clock as
"Already used", so a valid guest could be turned away. Provisional entries now keep the
valid colour with a line saying they are checked on reconnection; amber means only
"Already used".

"Already used" now shows the registrant's name (owner decision, 2026-12-17). The device
list already holds names for valid scans, and without one the agent cannot tell whether
the person in front of them is the registrant or someone holding a copy of the card.
Scans refused at sync show the name too.

Organizers can resend a pending invitation (owner decision, 2026-12-17) instead of
revoking and inviting again. A resend sends at most one email a minute per invitation,
shares the invitation rate limit, and is audited only when an email was queued. An
accepted or revoked invitation cannot be resent.

## 2026-12-17: Sign-in shows the brand on phones and one step at a time

A design review of sign-in (27/40) found the phone, where most participants are, got a
bare form while the brand panel was desktop-only. Phones now get a compact ink tile with
the mascot and promise, and the benefits under the form. The code step replaces the
address step instead of stacking under it.

The sign-in Turnstile widget uses `interaction-only`: a visible Cloudflare box and a
send button disabled until it answered made the page look broken, above all on slow
connections. The check itself is unchanged; the organizer and sponsor forms keep the
visible widget.

Form errors are a destructive tint everywhere instead of a solid red block, so an
ordinary typo does not outweigh the primary action. French copy now writes "e-mail" and
the typographic apostrophe throughout (owner decision, 2026-12-17).

The code still does not submit itself after the sixth digit. The review suggested it,
but an earlier decision keeps the explicit confirmation: every submission spends one of
the three attempts, and editing a pasted code must not spend them.

## 2026-12-17: Install by watching, not by copying a link

The owner found the install flow confusing: on phones the menu sent visitors to a page
of written steps, and in-app browsers were told to copy a link and open Safari
themselves. Install buttons now open an animated guide in place, a drawn phone screen
with a finger tapping each control, adapted to the device (iPhone, iPad, Android,
in-app browser) (owner request, 2026-12-17).

In-app browsers get a one-tap **Open in Safari / Chrome** button instead of the copy
link. It relies on `x-safari-https://` (iOS 17+) and Chrome's `intent://`; some apps
block the switch, so the demo of the manual menu stays under the button. The labels
ride with every page from the root layout (about 2 KB of text) so any button can open
the dialog; its code is loaded on first open.
