# Events.mr

A web platform for publishing events, registering participants and checking them in.
The product name lives in `APP_NAME` in `src/lib/config.ts`; never write it anywhere
else. The repository and deployment keep the technical name `events-platform`.

> **Status:** project foundation with a fast local quality gate (`pnpm verify`) and
> Neon/Drizzle database infrastructure. Vercel deploys `main` to the canonical
> `events.mr` domain. The [Cloudflare configuration](docs/deployment.md#cloudflare-proxy)
> manages TLS, abuse protections and immutable asset caching. The production smoke
> test checks the deployment and can roll it back. The design system (tokens, fonts, restyled components and a
> `/fr/dev/ui` reference page) is in place. The app speaks French, Arabic (right-to-left)
> and English, with locale-prefixed URLs, a language switcher and checked translation
> catalogues. Every area (public, account, organizer, admin, scanner) has its layout,
> navigation, tonal loading skeletons, delayed top progress and an error page; unknown
> addresses get a translated 404. Public and account pages have an optional developer
> credit line; information links live in the header menu. On desktop the top bar carries
> the design's navigation and an account menu (an organizer's events, registrations,
> settings, sign-out), the account pages have a short sidebar, settings tabs and their
> desktop tile layouts (registrations, profile, data, notification settings), approved
> organizers get one phone bar everywhere (home, events, create, account), and the
> full-width organizer and admin workspaces have sidebars (create first, the current
> event's pages, queue counters) and the event pages, event form,
> custom card and organizer application in their desktop columns, and the admin queues and
> reference data in the design's tables; `pnpm visual:compare` measures
> desktop pages against the mockups.
> Server Actions and forms share one error-handling pipeline with translated error codes.
> Error reports use Sentry with outbound data minimisation. Deferred PostHog analytics
> records manual page views and sampled performance metrics. Email goes through Resend
> with translated React Email templates (code-first subjects, a security note and digit order
> preserved in Arabic mail), an outbox with a
> daily budget and priorities, and a daily cron that drains and purges it.
> Email-code sign-in (brand tile on phones, one step at a time, a hidden-unless-needed
> security check, email typo hints) with borderless code entry and grouped-code paste, protected areas,
> session revocation and audited authorization
> helpers are built. The domain, event-type and city lists exist in three languages, are
> seeded on every deployment and read through cached queries. Profile onboarding,
> private interests, preferences and verified email changes are built; workspace
> features remain planned. Organizer/event tables, pure rules, ownership guards and
> development/preview catalogue fixtures are built. The Cloudinary media pipeline is
> built: signed direct uploads with browser resizing, save-time verification, a fixed
> list of delivery variants under strict transformations, `<CloudImage>`, signed private
> document links and daily orphan cleanup; seed events have cover images. The home page
> and the public calendar are built: text search and combinable URL filters (domain,
> type, city, date, sponsors) with the number of events of each, that work without JavaScript, a cached keyset list with "Load more", past
> events and a "For you" view from the reader's interests and city. Event pages are built
> (content, call to action by registration state, sharing with WhatsApp fallback, `.ics`
> and Google/Outlook calendar links, cancelled/past states) with public organizer pages
> (every contact channel, type, city, events held, and the full event history).
> Search metadata, structured data, localized search landings, sitemaps, indexing controls
> and brand icons are built. Preview Lighthouse checks enforce public performance budgets.
> The performance and cost audit is built: public request-time reads share the Vercel
> Runtime Cache so cached anonymous views never wake the database, the local gate
> freezes public and signed-in bundle sizes, `tests/load/` holds the preview load
> scripts, and administrators get a weekly provider usage email flagging 70% of each
> free limit.
> The site is an installable app: manifest and icons, a service worker that caches
> build assets and visited public pages, a translated offline page, a "new version"
> refresh prompt, and offline hooks cleared on sign-out. On phones, an animated
> step-by-step guide opens in place (with a one-tap way out of in-app browsers), and the
> localized install page covers phones and computers, with quieter prompts after
> registration, on a return visit, or before scanning. See [installable app](docs/pwa.md).
> See [search and discovery](docs/seo.md) for thresholds and launch checks.
> It also serves a designed
> About page, contact/legal placeholders and a health endpoint.
> Portrait and landscape card artwork templates are available under `/brand/card-template/`;
> standard cards are rendered as HTML/CSS, with Arabic shaping and print styles.
> Organizer applications are built: a signed-in participant with a completed profile
> applies from a two-step phone form (organisation, contact, logo, 1–3 private supporting
> documents, declaration, bot check), follows it on its own page "Ma demande organisateur"
> (under review with the usual answer time, to correct with the reason and "edit and
> resubmit", suspended), and only an approved organizer gets the workspace and its
> settings, where the verified name changes only through an administrator's decision
> (see [events and organizers](docs/events.md)).
> The administrator console is built for organizer verification: queue with status tabs,
> search and paging, a review page with the applicant's details, admin-only audited
> document links, approve/refuse (reason required)/suspend/reinstate with the decision in
> the audit log and an email to the applicant, a daily admin summary email and 90-day
> retention of rejected applications' documents (see [administrator console](docs/admin.md)).
> Administrators sign in to the console and reach it from the site's header and menus
> (**Administration**, with the number of items waiting); refusing, suspending, returning,
> unpublishing and cancelling ask for confirmation, and each review leads to the next item.
> The console's dashboard opens on the queues with work waiting; the queues show waiting
> time (and, for events, a flag when one starts within 48 hours), and the event review
> shows the public page beside a decision rail that stays in view.
> Event authoring is built: an approved organizer lists their events in upcoming, drafts
> and past tabs, opens each on its overview (a checklist before publication, then the next
> step: share, check in, report), creates
> a draft from its name and dates, completes it in a four-step editor that shows what
> is still missing in each step, gives an example in every field and saves itself, previews the public page and
> sends it for review; submitted events wait in the
> admin moderation count. Published events can be edited (date or venue changes need a
> confirmation), cancelled with a reason, and any event duplicated (see
> [events and organizers](docs/events.md#event-authoring-built)).
> Event moderation is built: administrators review submitted events (and published events
> whose date or venue changed) at `/admin/moderation`, tick three checks (organizer, date,
> venue; quality is not judged) and publish, return with a reason, confirm, unpublish or
> cancel. Each decision is audited in the same transaction, refreshes the calendar,
> landings, sitemap and event page by cache tag, and emails the organizer on publication
> (link and share buttons) or return (reason). Organizers see the reason and, once
> published, a share panel with WhatsApp and a printable QR code (see
> [administrator console](docs/admin.md#event-moderation)).
> Events without a registered organizer are built: administrators add them at
> `/admin/events` with their source (shown on the public page), set the main button of
> any event (register, visit the website, contact the organizer, none; each change
> audited) and publish them directly. The real organizer claims the event from its page
> (message and optional private evidence; someone without an organizer account applies
> first), and an administrator transfers it in one audited transaction that refuses the
> other claims and emails everyone (see
> [administrator console](docs/admin.md#added-events-and-claims)).
> Registration questions are built: in the editor's "Questions" step an organizer picks
> the profile fields shared with consent (first and last name always) and adds their own
> short-text, long-text, list and multiple-choice questions (reorder, duplicate,
> translations, live participant preview, a "Student forum" template). Once people have
> registered, only changes that keep their answers valid are accepted (see
> [events](docs/events.md#registration-questions-built)). Registering is built end to end:
> the event's "Register" button opens one screen (sign-in and a short profile step first
> when needed) with the shared details, the organizer's questions and exactly what the
> organizer receives; the privacy policy must be accepted. Registering and cancelling
> are capacity-safe under any concurrency, idempotent and consent-aware, with the
> consented snapshot stored on each registration. A registered person sees "View my
> card" on the event page. Cards open by private link without signing in, save for offline
> use, appear in the account and arrive by email. QR-enabled events receive signed
> Ed25519 codes. After check-in, the card and account show the current event day's
> entry stamp with its time. Cancelled and past registrations show no code. The QR opens full screen
> for the entrance, the card prints at real size on A4 with crop marks (with an
> ink-saving option), downloads as an A6 300 dpi image and adds to calendars; a
> template editor in the admin console supports the standard and custom designs. "My
> registrations" lists upcoming and past events in two tabs, each with its time and
> venue, the next event and its card first; participants cancel from the list, the card or the card email's link
> (signed in, owner only), which releases the place at once, kills the QR and sends a
> confirmation email. When an event is cancelled, each confirmed registrant is emailed
> once and their card shows the event as cancelled (see
> [registrations](docs/registrations.md#my-events-built)).
> Reminders are built: confirmed registrants get one email three days and one the day
> before the event (calendar days in its time zone), queued by the daily job at 08:00 UTC
> so the D-1 reminder arrives in the Mauritanian morning, with the card, calendar, map
> and a one-click "turn off reminders" link that works without signing in. Turning
> reminders off, cancelling a registration or the event removes queued reminders (see
> [registrations](docs/registrations.md#reminders-built)).
> Organizers have an event dashboard and a registrant list that refreshes while the
> event is active, filters by status, source, date and choice answer, searches by name
> or phone, sorts newest or oldest first, leads with attendance and check-in on the
> event's days, lets the organizer call or message a registrant, and exports to Excel or CSV (only what participants agreed to share; every
> export is recorded in the audit log before the file is sent; see
> [registrations](docs/registrations.md#registrant-list-and-export-built)).
> On-site check-in is built (free): from the event dashboard, "Attendance" picks the
> event day (today by default; another day is an explicit correction), finds a
> registrant by name or phone and validates in one tap, with a 10-second undo and later
> corrections with a reason. Each validation empties the search for the next person
> (Enter validates a single result), namesakes are flagged, and the counts refresh live.
> Someone who walks in is registered and marked present in one short form, within
> capacity; a search that found nobody fills it in. A person counts at most once per day; the registrant
> list, exports and My events show attendance per day. Every manual validation, walk-in
> and correction is in the audit log (see
> [registrations](docs/registrations.md#on-site-check-in-and-walk-ins-built)).
> Participants, organizers, scan agents and administrators can turn on web push.
> Account → Notifications shows the switches for their roles, quiet hours and devices.
> The bell lists notices even when the device receives none. The optional sheet offers
> push after registration, an organizer application, the first publication or a scan
> invitation. Only its Enable button asks the browser. See [notifications](docs/notifications.md).
> Paid options are built: an organizer taps "I'm interested" for the QR card and scanning,
> the custom card or both; administrators are emailed and pushed at once with the number
> to call; the agency agrees the price by phone and is paid offline, then activates the
> option (recording the amount and invoice when it has them, or later). Administrators
> work from a call queue, the longest wait first, and note each call and follow-up. Activation turns on the
> event's QR cards. "My options", the event list and the event's sidebar show which events
> have which option; every step is kept in the history and the audit log. The options are
> also offered where they help (events list, overview, draft, registrants, check-in,
> report, after the first share) and by a few daily reminders before the event (see
> [paid options](docs/options.md)).
> With the custom-card option active, the agency sends a draft for organizer review
> using the event’s details. Approval applies the design to issued cards, account and
> offline views, and new card emails. The organizer can queue one update email for
> confirmed registrants. Organizers can instead upload their own artwork (checked against
> the template in the browser and again on the server) around a fixed info plate, or ask
> the agency to design it from a brief; the agency turns it into a template they approve.
> Admins work from the open requests first, can withdraw, duplicate or unassign a design,
> and can restore the original standard card.
> See [card templates](docs/cards.md#template-workflow) and
> [organizer artwork](docs/cards.md#organizer-artwork-own-design-around-a-fixed-info-plate).
> The product is branded **Events.mr** (wordmark, E icon, ticket mascot with the E on its
> stub) in every language, operated by HEC; see [brand assets](docs/design-system.md#brand-assets).
>
> QR scanning is built for connected and offline use. Organizers invite event-specific
> agents (and resend a pending invitation), prepare a scanner on each device and see duplicates in the event overview
> and registrant exports. The scanner validates locally, keeps an IndexedDB queue
> across reloads and syncs when the connection returns. See [QR scanning](docs/scanning.md).
>
> Participation reports are built: registrations and answer breakdowns for every event;
> attendees, attendance rate, per-day and hourly attendance with the QR option. It
> opens on a summary (registered, present, rate) and where the event stands. The
> report exports to an audited Excel workbook and to a print version saved as PDF, and
> the organizer is emailed the day after the event ends. See
> [participation reports](docs/reports.md).
>
> Sponsor contact is built. A visitor with no account filters the events seeking
> sponsors and writes to the organizer through a protected form. The organizer gets the
> inquiry by email (reply-to the sponsor) and in an event inbox. Participant data is
> never involved. See [sponsor inquiries](docs/sponsors.md).
>
> Agency support requests are built. An organizer picks what they need help
> with and the agency calls them within 24 hours; administrators follow each
> request on a list or board with an owner, status, notes, follow-up date and history.
> Requests never carry participant data. See [support requests](docs/support.md).
>
> Personal-data rights are built. From Account → My data a participant downloads their
> data (JSON and an HTML summary, after a fresh email code), asks for corrections, and
> deletes the account: it is deactivated at once and erased when an administrator closes
> the request or after 30 days, keeping only anonymous counts for organizers.
> Administrators work a queue ordered by time left, with late and due-soon counts and
> email search, and an audited view of the person's data and a
> snapshot correction tool. See [personal-data requests](docs/privacy.md).
> The administrator overview shows platform totals, attendance, trends, review queues
> and operational health. The administrator audit log is filtered by family, by actor
> or item name, email or ID and by dates, with entry details and a logged CSV download. Event, organizer and account pages show their audit
> history. See [administrator console](docs/admin.md).
>
> Administrators can search, edit and merge domains, event types and cities in three
> languages, and unpublish or cancel the events the team added.
> They can also search accounts, suspend or reactivate them, change administrator roles
> and manage organizer status. See [taxonomy](docs/taxonomy.md) and
> [administrator console](docs/admin.md).

## Documentation

The [security review](docs/security-review.md) covers entry-point access, browser
headers and data flows. The [operations runbook](docs/runbook.md) covers incidents,
weekly encrypted Vercel backups, recovery and credential rotation.

See the [performance and cost audit](docs/performance.md) for route budgets,
load-test results, cost projections, the weekly usage report, and the
low-resource verification command.

Detailed documentation lives in [`docs/`](docs/README.md):
[product](docs/product.md), [architecture](docs/architecture.md),
[conventions](docs/conventions.md), [design system](docs/design-system.md),
[internationalisation](docs/i18n.md), [app shell](docs/app-shell.md),
[error handling](docs/error-handling.md), [observability](docs/observability.md),
[email](docs/email.md), [authentication](docs/authentication.md), [profiles](docs/profile.md),
[event foundation](docs/events.md), [search and discovery](docs/seo.md), [media](docs/media.md),
[installable app and offline](docs/pwa.md), [notifications](docs/notifications.md), [participation reports](docs/reports.md), [sponsor inquiries](docs/sponsors.md), [support requests](docs/support.md), [personal-data requests](docs/privacy.md), [development workflow](docs/development.md), [deployment](docs/deployment.md), [staging](docs/staging.md) and
[decisions](docs/decisions.md).

## Tech stack

| Area       | Choice                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------- |
| Framework  | Next.js 16 (App Router, Turbopack, Cache Components, React Compiler)                           |
| UI         | React 19, Tailwind CSS v4, shadcn/ui (Base UI primitives, RTL-ready), sonner, react-day-picker |
| Design     | "Bento" tokens in `globals.css`; Plus Jakarta Sans, Inter, Thmanyah Sans (ar)                  |
| i18n       | next-intl 4: fr (default), ar (right-to-left), en; typed messages                              |
| Language   | TypeScript 5.9 in strict mode                                                                  |
| Validation | Zod 4 schemas; libphonenumber-js/min for E.164 phones                                          |
| Database   | Neon Postgres 17, Drizzle ORM, node-postgres and Vercel pool lifecycle                         |
| Auth       | Better Auth 1.7.22, Drizzle adapter, email OTP, Turnstile and encrypted session cookies        |
| Monitoring | Sentry 11 (loaded on first error) and PostHog capture API: private source maps, typed events   |
| Email      | Resend (REST API), React Email 6 templates, Postgres outbox and daily cron                     |
| Media      | Cloudinary (REST API, no SDK): signed uploads, named variants, custom next/image loader        |
| Dates      | date-fns 4 with `@date-fns/tz`; stored and computed in UTC                                     |
| QR codes   | uqr encodes cards on the server. The scanner uses native QR detection or lazy jsQR             |
| Tests      | Vitest, Testing Library + jest-dom, Playwright (mobile Chromium and WebKit)                    |
| Hosting    | Vercel Fluid compute in Frankfurt; deploys `main` through its Git integration                  |
| Tooling    | pnpm, ESLint, Prettier, husky + lint-staged, local parallel quality gate, Dependabot           |

The optional `NEXT_PUBLIC_DEVELOPER_URL` accepts an HTTPS contact URL. Set it before
building to display the translated developer credit on public and account pages; leave
it empty to hide the line. The menu contains About, Contact, privacy and terms. Language
switching is available in the header (mobile menu) and profile.

## Getting started

Requirements: Node.js 24 (see `.nvmrc`), pnpm 11, and Gitleaks for contributor commits.

```sh
pnpm install
cp .env.example .env.local   # fill in the values you have
pnpm dev                     # http://localhost:3000 (redirects to /fr, /ar or /en)
```

For database work, fill in both development URLs, then run `pnpm db:migrate` and
`pnpm db:seed`. Set `BETTER_AUTH_SECRET` to a random secret (at least 32 characters)
and `BETTER_AUTH_URL=http://localhost:3000` before signing in. Development emails go
to the test mailbox. See [authentication](docs/authentication.md). The database uses Frankfurt; see the
[database workflow](docs/development.md#database-workflow) before changing a schema.

`GET /api/health` returns `{ "status": "ok", "commit": "<git sha>" }` without loading
the pool or querying Postgres. Post-deployment smoke checks explicitly use
`GET /api/health?db=1`: 200 with `database: "ok"`, or a generic 503 when unavailable.
Readiness wakes the database, so uptime polling must use the default URL.

## Environment variables

Application variables are declared and validated in `src/lib/env.ts`; `.env.example`
lists them. Playwright additionally reads `BASE_URL` from the shell. `pnpm dev`, `pnpm build` and `pnpm typecheck` stop with a list of the
missing or malformed variables (names only, values are never printed).

| Variable                                                               | Required               | Purpose                                                                                           |
| ---------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------- |
| `APP_ENV`                                                              | yes                    | `development`, `test`, `preview` or `production`                                                  |
| `NEXT_PUBLIC_APP_URL`                                                  | yes                    | Public base URL of the app, e.g. `http://localhost:3000`                                          |
| `DATABASE_URL`                                                         | for database access    | Pooled Neon URL for runtime queries; development branch locally                                   |
| `DATABASE_URL_UNPOOLED`                                                | for database commands  | Direct development URL for migrations, Studio and seed                                            |
| `TEST_DATABASE_URL`                                                    | for integration tests  | Loopback Postgres database ending in `_test`, without query parameters                            |
| `BASE_URL`                                                             | optional               | Playwright target; unset starts the local production build                                        |
| `DEPLOYMENT_ENV`                                                       | deployment smoke       | `preview` or `production`; checks indexing policy                                                 |
| `EXPECTED_COMMIT`                                                      | deployment smoke       | Full commit SHA expected from the deployed readiness endpoint                                     |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`                                 | deployed error capture | Server and browser project ingestion                                                              |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`                    | source-map upload      | Build credential and project slugs                                                                |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`                  | deployed analytics     | Public project key and direct ingestion host                                                      |
| `RESEND_API_KEY`, `EMAIL_FROM`                                         | deployed email         | Send-only key and sender; leave empty locally (test mailbox)                                      |
| `EMAIL_ALLOWLIST`                                                      | preview email          | Comma-separated addresses a preview may email; others are suppressed                              |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`               | web push               | All three or none; `scripts/generate-vapid-keys.ts`, one pair per environment                     |
| `CRON_SECRET`                                                          | deployed cron          | Bearer secret Vercel Cron sends to `/api/cron/daily`                                              |
| `LAUNCH_ACCESS_KEY`                                                    | production, optional   | Pre-launch gate: set, visitors see a coming-soon page; `?access=<key>` opens the site on a device |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`                                | authentication         | Signing secret and trusted origin; preview uses `VERCEL_URL`                                      |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`               | hosted authentication  | Bot protection; real keys required in production                                                  |
| `INITIAL_ADMIN_EMAIL`                                                  | administrator seed     | Existing verified account to promote                                                              |
| `AGENCY_CONTACT_EMAIL`                                                 | agency contact         | Optional; receives sponsor inquiries and replies to suspension notices                            |
| `E2E_TEST_MODE`                                                        | isolated browser tests | `1` enables the mailbox; forbidden in production                                                  |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | media                  | Server credentials (signing, verification, cleanup, scripts, browser tests)                       |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`                                    | media (build time)     | Cloud name used in image URLs                                                                     |
| everything else                                                        | not yet                | Optional but format-checked until its service is wired up                                         |

- Application code reads server values through `serverEnv` and browser-safe values
  through `publicEnv`. CLI and test setup validate their explicit target URLs before connecting.
- Only variables prefixed `NEXT_PUBLIC_` may reach the browser.
- Production variables live in Vercel; see [deployment setup](docs/deployment.md#project-and-credentials).
- Never commit a `.env` file; `.env.example` is the only one tracked.

## Scripts

| Script                    | What it does                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                | Development server                                                                                                           |
| `pnpm build`              | Production build, then the service worker (`public/sw.js`)                                                                   |
| `pnpm start`              | Serve the production build                                                                                                   |
| `pnpm typecheck`          | Generate route types, then run `tsc --noEmit`                                                                                |
| `pnpm lint`               | ESLint with zero warnings, then Prettier check                                                                               |
| `pnpm format`             | Format all files with Prettier                                                                                               |
| `pnpm format:check`       | Check formatting                                                                                                             |
| `pnpm db:generate`        | Generate a reviewed SQL migration from the Drizzle schema                                                                    |
| `pnpm db:migrate`         | Apply committed migrations using the direct URL                                                                              |
| `pnpm db:auth-generate`   | Regenerate the library-owned authentication schema                                                                           |
| `pnpm db:seed-admin`      | Promote the configured verified administrator account                                                                        |
| `pnpm db:studio`          | Open local Drizzle Studio against the direct development URL                                                                 |
| `pnpm db:seed`            | Idempotent taxonomy; demo catalogue only in development/preview                                                              |
| `pnpm cloudinary:setup`   | Idempotent Cloudinary presets, variants, folders and seed covers                                                             |
| `pnpm cloudinary:usage`   | This month's Cloudinary credits against the free plan                                                                        |
| `pnpm test`               | Unit/component tests with v8 coverage                                                                                        |
| `pnpm test:integration`   | Integration tests using `TEST_DATABASE_URL`                                                                                  |
| `pnpm test:e2e`           | Browser journeys and smoke on mobile Chromium and WebKit                                                                     |
| `pnpm test:observability` | Enabled SDK browser checks using intercepted synthetic endpoints                                                             |
| `pnpm test:prepare-db`    | Migrate and reset the disposable test database with seed and calendar fixtures                                               |
| `pnpm i18n:check`         | Same keys in fr/ar/en catalogues, no empty value, no unused key                                                              |
| `pnpm test:related`       | Unit and integration tests affected by the change since `main` (checkpoints)                                                 |
| `pnpm check`              | Types, lint/format, i18n, unit, integration and audit, in parallel (~3 min)                                                  |
| `pnpm verify`             | `check`, then build, full browser suite and monitoring suite (`--lighthouse`)                                                |
| `pnpm verify --resume`    | After a fix: reruns only checks without a pass for the current inputs                                                        |
| `pnpm visual:compare`     | By hand: measure desktop pages against the mockups ([design system](docs/design-system.md#comparing-pages-with-the-mockups)) |
| `pnpm smoke:production`   | After a merge: wait for the deployment, smoke-test it, roll back on failure                                                  |

A pre-commit hook lints and formats the staged files. `pnpm check` requires a disposable
Postgres database; [testing setup](docs/development.md#testing) includes a local Docker
command. Browser tests need `pnpm exec playwright install chromium webkit`, then
`pnpm build && pnpm test:e2e`. Set `BASE_URL` in the shell to test an existing deployment.

Every pull request to `main` runs the quality gate on GitHub Actions
(`.github/workflows/quality-gate.yml`): `pnpm check`, one production build shared by
eight browser shards, the warm-cache and Lighthouse checks and the monitoring suite, in
parallel jobs (about 10 minutes). `main` accepts a squash merge only after its
**Quality gate** check passed. The repository is public, so GitHub's standard runners
are free. While working, run `pnpm test:related`, `pnpm typecheck` and `pnpm lint`
locally; `pnpm verify` still runs the whole gate on one machine when CI is unavailable.
See the [quality gate](docs/development.md#quality-gate) and
[merge policy](docs/development.md#merge-policy). Dependabot groups dependency updates
weekly.

## Project structure

```
src/
  app/                 Routes only: layouts, pages, route handlers, metadata
    [locale]/          Root layout (lang, dir) and locale-prefixed areas, each with its
                       layout, loading and error files: (public), (account), organizer,
                       (auth), admin, scan; (catalogue) holds home and calendar (no loading
                       state, rendered per request); [...rest] answers unknown addresses with the 404;
                       dev/ holds development-only reference pages (404 in production)
    global-error.tsx   Last-resort error page with its own small dictionary
    api/health/        Health endpoint
    api/cron/daily/    Daily cron (secret-protected): reminders, email outbox and purge, media orphans
    api/reminders/off/ One-click "turn off reminders" link from the reminder email
    api/uploads/sign/  Signed direct-upload parameters for signed-in users
  proxy.ts             Locale negotiation and redirects (pages only)
  features/<domain>/   Domain logic: queries.ts, actions.ts, schemas.ts, lib/, components/
  components/          Shared components (Logo, EventCard…); shell/ holds the layout parts
                       (bars, header, skeletons, error views), forms/ the action-form hook,
                       media/ the ImageUploader and CloudImage;
                       components/ui/ holds shadcn/ui
  fonts/               Self-hosted Arabic font files (Thmanyah Sans)
  lib/                 Shared infrastructure: env.ts, config.ts, utils.ts (cn), fonts/,
                       i18n/ (routing, navigation, formatters, getLocalized), errors/
                       (codes, results, HTTP mapping, reportError), safe-action.ts,
                       logger.ts, observability/ (Sentry privacy/runtime), analytics/
                       (closed event schemas, track, after-response server capture),
                       email/ (provider, outbox, budget, templates), cron/ (daily steps),
                       auth/ (email codes, sessions, Turnstile), authz/ (guards and permissions),
                       cloudinary/ (variants, loader, signatures, verification, cleanup),
                       audit.ts and rate-limit.ts
  db/                  Server-only pool, transactions, schema helpers, migrations and seed
                       (taxonomy-seed-data.ts holds the default lists);
                       test-support/ holds the non-production test mailbox table
  messages/            Translation catalogues: fr.json (source), ar.json, en.json
  sw/                  Service worker: caching rules (routes.ts), error reports, entry
                       (bundled by scripts/build-service-worker.ts); lib/pwa/ holds the
                       manifest, worker protocol, reload guard, platform and offline helpers
public/brand/          Logo, celebrate logo and icon
public/brand/          Brand sources (wordmark, E icon, mascot); scripts/generate-brand-assets.ts
                       derives the icons, email images and preview image from them
public/icons/          Installed-app icons (generated); public/screenshots/ install captures
public/email/          Raster logo used in emails
public/og-default.jpg  Default link-preview image (1200 × 630, generated)
scripts/               Deployment helpers, the translation check and Cloudinary setup/usage
tests/                 Integration (tests/integration) and end-to-end (tests/e2e) tests
```

## Conventions

- **Dependency direction:** `app → features → lib / db`. `lib` never imports from
  `features` or `app`, and a feature never imports another feature's components or
  actions. ESLint enforces this.
- **Translated text only:** user-visible text comes from `src/messages/*.json` through
  next-intl, added to all three catalogues at once; links use `Link` from
  `@/lib/i18n/navigation`. Lint and `pnpm i18n:check` enforce this. See
  [internationalisation](docs/i18n.md).
- **Right-to-left ready:** use logical Tailwind classes (`ms-*`, `pe-*`, `start-*`,
  `text-start`), never `ml-*`, `pr-*`, `left-*` or `text-left`. ESLint enforces this.
- **Design tokens only:** colours, radii, shadows and fonts come from the tokens in
  `src/app/globals.css`; raw colours anywhere else fail lint. Merge classes with `cn`
  from `@/lib/utils`. See [design system](docs/design-system.md).
- **Errors:** Server Actions use `createSafeAction` and forms use `useActionForm`;
  expected failures are error codes returned as values, translated in all three
  catalogues; unexpected ones go through `reportError`. Logs carry ids only. See
  [error handling](docs/error-handling.md).
- **TypeScript:** no `any`, no non-null `!`, no `@ts-ignore`; types come from Zod schemas
  via `z.infer` rather than being written by hand.
- **No hardcoded product values:** names, URLs and limits live in `src/lib/config.ts`
  and `src/lib/env.ts`.
- **`src/components/ui/` is protected**: add components through the shadcn CLI, then
  restyle them to the design system in a deliberate change.
- **Git:** one topic branch per change (`feat/…`, `fix/…`, `ci/…`, `docs/…`),
  Conventional Commit messages, squash-merged pull requests using the template in
  `.github/pull_request_template.md`.

## Deployment

Merging to `main` makes Vercel run direct-URL migrations and deploy; other branches
never build. `pnpm smoke:production` then waits for the merge commit in production,
runs the mobile browser smoke and rolls back automatically if it fails. Setup, free-plan limits and recovery steps are in [deployment](docs/deployment.md).
Production: <https://events.mr>.
