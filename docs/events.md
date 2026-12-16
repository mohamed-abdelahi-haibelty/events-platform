# Events and organizers

Status: **Built foundation and public catalogue**. Tables, pure rules, private queries, development fixtures, the home page, the public calendar (filters, "For you"), event pages and public organizer pages exist. Organizer applications, authoring, moderation, events added by administrators and their claims are built; registrations and the sponsor form remain planned.

## Database contract

`organizers` has one owner per user, a unique stable slug, public contact fields and a review status. Owner and reviewer reference accounts. An organizer is active only when approved.

`events` stores source/ownership, taxonomy, venue and timezone, dates, entry type, capacity/count, registration window, call to action, sponsor contacts and publication metadata. Paid entry requires positive capacity; counts cannot be negative or exceed capacity. End must not precede start. Registration closing cannot follow the end; opening cannot follow closing (or the event start when closing is omitted). External-link buttons require a nonblank URL. An event without an organizer needs a nonblank source label, and its contact button needs its own `contact_email` or `contact_phone` (an organizer's event falls back to the organizer's contact). `organizer_name` and `organizer_website_url` name an added event's unregistered organizer.

`event_translations` has one nonblank title per event/locale (fr/ar/en), optional text and a JSON programme array. `event_days` has one entry per event/local date, with ordered UTC start/end instants. Foreign keys are indexed, directly or as the leading columns of unique/composite indexes. Event indexes support owner/status and taxonomy/date reads. References restrict deletion except child translations/days, which cascade with the event. `card_template_id` is reserved and indexed; its foreign key will be added with the card-template table.

Every event, including a draft, must have at least one translation and one day at transaction commit. Deferred constraint triggers allow the parent and children to be created or replaced atomically. The final child cannot be removed or reassigned leaving an event empty. Future draft saving must keep the initial title/date/day while other fields remain incomplete.

A publication trigger sets `published_at` on first publication. Once present, neither it nor the slug can change, including after cancellation or archival. Inserting an already published event has the same protection. These custom triggers accompany the generated additive migration and must be retained by future migrations.

## Pure rules

All helpers live in `src/features/events/lib/`, with no runtime database or framework imports:

- `canTransitionEvent`: owners submit drafts/resubmit rejected events and cancel published ones. Admins publish/return submissions, cancel/archive publications, and publish their seeded drafts directly. Other transitions fail closed. A seeded event has no organizer; ownership is checked separately.
- `getRegistrationState(event, now)`: cancelled takes precedence; unpublished events return `none`. Published external links return `external`; contact/absent buttons return `none`. For internal registration, past-end or expired windows return `closed`, future openings `not_open`, exhausted capacity `full`, otherwise `open`. Opening and closing instants are inclusive, matching the planned transactional `BETWEEN`. Missing opening means no lower bound; missing closing means event start. Every future caller must use this helper.
- `validateEvent`: validates input shape and cross-field rules, HTTPS CTA URLs, unique translation locales, complete day coverage, local-date alignment and day hours inside the event. Internal issue codes will be translated by the future editor. Database guards remain in force for drafts; full submission validation is separate.
- `deriveEventDays`: includes both endpoint dates, clips hours to the event range and each local date, and uses timezone calendar arithmetic across DST. An end exactly at midnight creates a zero-duration final day. `getTodayInEventTimezone` accepts an explicit clock instant.
- `generateEventSlug`: takes the primary-locale title and a caller-supplied random 6–12 character alphanumeric suffix. It normalizes Latin accents and preserves Arabic letters. `resolveEventSlug` retains a previously published slug. The database is the final enforcement boundary.

`canTransitionOrganizer` in `src/features/organizers/lib/status.ts` permits owner resubmission (`rejected → pending`) and admin approval/rejection, suspension and reinstatement. Same-state and all other transitions are forbidden. These functions authorize transitions only; future sensitive mutation actions must also write audit entries in their transaction.

## Authorization and reads

`requireOrganizerAccess(id)` requires an approved organizer owned by the signed-in user. `requireEventAccess(id, "manage")` checks that ownership/status for the event's organizer, or requires an admin for an organizer-less seeded event. Admin status grants no access to another organizer's management or registrants. `scan` and `check_in` currently fail closed. Session failures, including suspension, propagate unchanged.

The pure `can()` permission matrix accepts a server-derived ownership/status scope for organizer capabilities. Never accept that scope from client input.

`getOrganizerForUser()` reads only the caller's application, including pending/rejected/suspended status. `getEventForOwner(id, afterDay?)` authorizes on every call and projects editor fields, translations and a bounded page of days. Follow `nextDayCursor` until null for events longer than `EVENTS.daysPageSize` (100 days). Day order is stable and the cursor is an ISO local date. Both queries are uncached, and import the application database only when called. No public page reads these queries.

Use `eventTag(id)`, `eventSlugTag(slug)`, `eventsListTag()` and `organizerTag(id)` from `src/lib/cache/tags.ts` for future cache reads/invalidation. This foundation adds no cache entries or mutation endpoints.

## Public catalogue (home and calendar)

Routes: `src/app/[locale]/(catalogue)/page.tsx` (home) and `(catalogue)/events/page.tsx`
(calendar, `/fr/evenements`, `/ar/events`, `/en/events`). Components live in
`src/features/events/components/`.

**URL filters.** The calendar is described entirely by its query string:
`q` (a search, 2 to 60 characters), `domain`, `type`, `city` (slugs, repeatable or comma-separated, at most 20 each),
`date=today|this-week|this-month|custom` with `from`/`to` (`YYYY-MM-DD`; dates without a
preset count as a custom range), `sponsors=1`, `past=1`, `view=for-you` and `cursor`.
`parseCalendarSearchParams` (Zod) ignores anything malformed or unknown; `calendarQuery`
writes the canonical query back. Presets are resolved with `resolveDateRange` in the
platform time zone (`DEFAULT_TIME_ZONE`, weeks start on Monday) and compared with each
event's own local dates; an event matches when its local start/end dates overlap the
range, so ongoing multi-day events are included.

**Search.** Every word of `q` must appear in the event's titles or summaries (any
language), venue, organizer or city name. `lib/search-text.ts` folds both sides the same
way (capitals, French accents, the Arabic letters people type interchangeably); Postgres
does it with `translate()`, so no extension or extra column is needed at this size. A
search address is `noindex`, and its words never reach analytics.

**Cached list.** `listPublishedEvents(query, cursor, locale)` is a `use cache: remote` function
tagged `events:list` (`cacheLife("hours")`). Its argument is a `ListQuery` built by
`toListQuery`: taxonomy slugs mapped to IDs, unknown slugs dropped, IDs sorted, keys in a
fixed order, so equal filters always hit the same cache entry. It returns only the card
columns, keyset-paginated on `(starts_at, id)` (12 per page, microsecond cursor). Only
`published` events appear; upcoming means `ends_at >= now()`, past (`past=1`) means ended,
newest first. `listPublishedEventsThrough` returns the cards before a cursor (bounded to
10 pages) so a "Load more" address shows everything loaded so far plus the next page and
lands on the first new card (`#next-events`). `countUpcomingEvents()` feeds the home
heading, `countPublishedEvents(query)` the number above the list, and
`countEventsByTaxonomy(past)` the number beside each city, domain and type (one grouped
read): choices are ordered by it and those without events are left out, unless selected
(`lib/filter-options.ts`). Those numbers count the whole view, not the other filters in
use. Indexes: status/start, domain/type/city with start, and a partial index for
published sponsor-seeking events.

**Rendering.** Home and calendar render per request (`instant = false`, no route loading
state) from those cached reads, so the HTML is complete without JavaScript and a repeat
visit served by the same instance runs no query. The filter form is a GET form; the
`FilterSheet` island turns it into a bottom sheet on phones (`#filters` opens it without
JavaScript too) and applies each change at once on desktop. The custom range uses
`DateField` (shadcn date picker; a native date input without JavaScript); a picked date
selects the custom range like a typed one. Active filters are links that
remove themselves. The search field above the list belongs to the same form through its
`form` attribute. When a link changes the address, the form is reset to what the page
shows.

**Cards.** A card shows cover, title, summary, when, city, type and price on every screen,
plus the sponsor badge and the registration state only when it is out of the ordinary
("Complet", "Inscriptions bientôt", "Inscription externe"; computed at request time,
outside the cache). `whenLabels` (`lib/when-labels.ts`) writes the date: "Vendredi · 17:00"
beside the date tile, "14–20 déc." for several days, "En cours · jusqu’au 20 déc." while it
takes place. `spansSeveralDays` (`lib/event-when.ts`) decides what counts as several days:
a night ending by 06:00 is one evening. Cards are white; lime means under way. On phones,
the calendar shows its first event as a full card and the others as short rows.

**Home.** The ink tile holds the heading (the number of upcoming events), the search
field (a plain GET form to the calendar) and links to today, this week, this month and the
three cities with the most events. Below: Pour vous, Tous les filtres and Cherche
sponsors; the five upcoming events; the cities and domains that have events, with their
number; the organizer and agency tiles. From `lg` a 6-column grid puts a lime install tile
(`InstallLink` to `/install`) beside the ink tile, and shows the first event as a large
card (4 columns, 2 rows, marked "Prochain événement" or "En cours") with two cards stacked
beside it, two more and the green organizer tile. With no upcoming event, the page links
to past ones.

**Calendar and landing pages on desktop.** Calendar and landing lists use the same
compact desktop card as the home row (`desktopLayout="bottom"`: 170 px cover, title,
summary, date line, city, tags and date tile). The calendar keeps two cards per row beside
its filters. The title, the search field and the results are three rows beside the filter
panel; only the last one grows, so a short list never stretches the title's row. The title
follows the view: Événements, Événements passés or Pour vous. Filters apply on change
once the page has hydrated, so the panel's "Voir les événements" footer only shows
without JavaScript and on phones. City, domain, type and month pages show three cards
per row under a tinted hero tile: the kind as an eyebrow, the title in `text-hero`, the
intro in ink (sky for a city, peach for a domain, lime for a type or the month). The
explore links sit in a white tile with a visible heading. Phones keep their layout:
the hero uses `display: contents`, and the explore heading is visually hidden there.

**For you.** `view=for-you` reads the session, `listOwnInterests()` and the reader's city at
request time, then calls the same cached list with domain and city IDs (nothing about the
person in the key or the cached value). The page says which domains it uses, with a link
to change them; it lists the reader's city first, then the rest of the country, and each
card says which domain explains it. A domain in the address is ignored here. Signed out or
without interests, it explains what the view does, without filters, and shows upcoming
events. An empty list offers to clear the filters first, when there are any.

**Analytics.** `events_filtered` (filter names only) and `event_card_clicked` (source and
position only); the analytics module loads on first use.

## Seed and test fixtures

Run `pnpm db:migrate && pnpm db:seed` with development connection variables. Taxonomy and the foundation marker remain available in every environment. Synthetic catalogue insertion runs only for exact `APP_ENV=development`; preview (staging) gets the showcase seed instead (see [staging](staging.md)), and production, test, missing and unknown values exclude both.

The catalogue adds two approved organizers, three synthetic accounts (including a fixture admin) and 15 published events. It covers past/today/future dates, cities/domains/types, single/multi-day ranges, free/paid entry, optional capacity, sponsor seeking, contact/no-button modes and an organizer-less external-link event. Every event has French text, with partial Arabic/English. Addresses and URLs use `example.test`; no emails are sent. Missing slugs are inserted; reruns preserve edits, dates, statuses and ownership. Existing example dates are not rolled forward on each deployment.

`tests/helpers/calendar-fixtures.ts` replaces all events in the disposable browser-test
database with a known calendar (filter matches, a draft, a past event, enough events for
"Load more"); `scripts/start-e2e.ts` seeds it before the test server starts.

`tests/helpers/factories.ts` exports `createUser`, `createOrganizer` and transactional `createEvent`, with overrides and optional translation/day children. All data is synthetic. The seed uses the same pure validation/day/slug rules; factories support isolated ownership fixtures. Integration tests run in disposable local databases and never use Neon production data.

The CLI composition root is `scripts/seed.ts` with `scripts/seed-data.ts`; catalogue insertion lives in `src/features/events/seed.ts`. Infrastructure seed code stays independent of feature imports. The existing `pnpm db:seed` command is unchanged.

## Event page (Built)

`/[locale]/events/[slug]` (`/fr/evenements/…`), in the `(event)` route group.

**Reads.** `getPublishedEventBySlug(slug, locale)` (`use cache: remote`, `cacheLife("max")`, tags
`event-slug:<slug>`, `event:<id>` and `organizer:<id>`) returns published and cancelled
events only; drafts, submissions, rejected and archived events are `null`. It projects
the page's columns, one translation (requested locale, else fr → en → ar; the result says
which), the days in order (bounded) and the organizer only while it is approved
(name, slug, logo, website, public contact email/phone). The sponsor contact email is
never read. `getRegisteredCount(id)` has its own entry (`event-count:<id>`,
`cacheLife("minutes")`); registrations must invalidate it at most once a minute.

**Rendering.** Per request from those cached reads, like the calendar (`instant = false`,
complete HTML without JavaScript, no query while the instance cache holds), because the
call to action depends on the current time. Unknown or non-public slugs render the
not-found page with `noindex`; with Cache Components the status stays 200 (see
decisions). Sections: cover (LCP, `priority`), title, then on phones when, where and how
much on three lines (the desktop side column says the same), one row to share or add to a
calendar, the summary and chips linking to the calendar filtered by
domain, type and city, a note when the text is in another language, info tiles (dates in
the event time zone, venue with an "Open in Maps" link, audience, organizer or source),
every day's hours for multi-day events, description, programme, the sponsors banner
(contact name, button to the sponsor form), the source line and claim link for events added by HEC
(claim → contact page until the claim flow), and the organizer block (website in a new
tab with `noopener noreferrer`, link to the organizer page).

**Event page on desktop.** From `lg` the page follows the desktop design in two columns
(content, 392 px side column). The top bar marks Events as the current section
(`aria-current="true"`, `NavLink section`), and breadcrumbs use chevrons. Tiles have the
24 px radius, the title is set in `text-title`, and the side column has a 64×70 date badge.
The price stands in the registration tile, above the button. While registration is open,
an ink note says the card arrives in the account and by email and works offline
(`eventPage.cardNote`). For events added by HEC, the source line and the claim offer move
to the side column; phones keep them in the page column. Full and closed states are
outlined, and a finished event reads in ink. Two content fixes apply on every screen:
organizer initials come from `initialsOf` (first letters of the first two words), and the
venue, address and city never repeat one another (`placeLines`,
`lib/event-page-text.ts`).

**Several days.** When every day has the same hours the date tile gives them once ("09:00
to 18:00 each day", `commonHours`), otherwise the number of days. Programme items have a
time and no date, so `programmeByDay` starts a new day whenever the time goes back, and
the headings appear only if that gives exactly the event's number of days; else the
programme stays one list. The editor tells organizers to list the items day after day.

**Nothing left to join.** A full, closed, cancelled or past event offers up to three
upcoming ones (`findSimilarEvents`: same domain first, then same city, then the soonest),
read from the calendar's own cached lists. The note under the state links to them. Past
events have no bar at the bottom of a phone; the notice at the top is enough.

**Call to action.** `getEventCta(event, now)` (pure, `lib/event-cta.ts`) turns
`getRegistrationState` and `cta_mode` into one of: register (link to sign-in with
`next` back to the page until registration exists), not open, closed, full, external
(https only), contact (organizer's public email or phone), past, cancelled or none.
Cancelled wins, then "ended". `EventCtaRegion` renders it as the sticky bar on phones and
in the side column on desktop, with one explanatory note. While the event can be joined
the phone bar repeats its date and price above the button.

**Registered count.** Shown when the organizer allows it and at least five people are
registered (a smaller number works against the event), in its own Suspense boundary;
a failing read is reported and the widget renders nothing.

**Sharing.** `ShareSheet` uses the Web Share API where available, else (and without
JavaScript, through `#share`) a sheet with WhatsApp, Telegram, Facebook, X, email and a
copy field. Shared links are the canonical URL plus `utm_source=<channel>`
(`lib/share.ts`); the page's own address never includes it.

**Add to calendar.** `GET /api/events/[slug]/ics?locale=fr` (public, Zod-validated, reads
the cached event) returns a `.ics` with one VEVENT per day in UTC instants (correct local
time in Google, Apple and Outlook calendars), RFC 5545 escaping and 75-octet folding
(`lib/calendar-export.ts`). Google Calendar and Outlook.com links span the whole event.

**Analytics.** `event_viewed`, `event_shared` (channel), `event_added_to_calendar`
(method) and `organizer_website_clicked` (source), with no other properties.

## Organizer page (Built)

`/[locale]/organizers/[slug]` (`/fr/organisateurs/…`), in the catalogue group.
`getPublicOrganizerBySlug` (`organizer-slug:<slug>`, `organizer:<id>`) returns approved
organizers only, with their organization type and city. `listOrganizerEvents(id, past,
locale)` (`organizer:<id>` and `events:list`) returns up to `EVENTS.organizerListMax`
(120) upcoming (soonest first) or past (latest first) events, and
`countOrganizerEvents(id)` the true totals: upcoming, past, and held (past and not
cancelled).

- **Profile.** Name, a verified mark (lime check), then one line of facts: organization
  type · city · "N événements organisés" (held events only, so a cancelled event never
  inflates the record). A no-break space keeps each "·" after the fact before it.
- **Contacts.** `publicContacts` (`features/organizers/lib/public-contacts.ts`) lists
  every channel the organizer gave, in a fixed order: call (`tel:`), email (`mailto:`),
  website (https only, through `OrganizerWebsiteLink` for `organizer_website_clicked`).
  The first button is lime on every screen; the others are secondary. The settings
  preview (`public-card-preview.tsx`) uses the same function, so it shows the same
  buttons.
- **Lists.** Each heading shows its total. The first `EVENTS.organizerPageSize` (12)
  events are shown; the rest open from "Voir les N événements …" (a `<details>`, no
  request, works without JavaScript). Upcoming events use the full listing card (date
  line and price tag on every screen; a single event gets a flatter 21:9 cover).
  Past events are a compact list; a cancelled one is greyed and tagged "Annulé". With no
  upcoming event, the empty state links to the calendar.
- **Layout.** From `lg` the profile is one ink tile (avatar | name, facts and
  description | stacked buttons); phones keep the ink name tile and a white tile below
  it. The two tiles become `display: contents` of a desktop-only grid, so nothing is
  rendered twice. Below it, past events sit in a column beside the upcoming ones.
  Sections are separated by more space than their contents.
- **SEO.** The page carries Organization structured data (name, page URL, description,
  website as `sameAs`).

## Organizer applications (Built)

A signed-in participant becomes an organizer by applying; an administrator decides.

| Piece                                                    | Where                                                                                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Form `/become-organizer` (fr `/devenir-organisateur`)    | `src/app/[locale]/(account)/become-organizer`, `features/organizers/components/application-form.tsx`                                                               |
| Request `/profile/organizer` (fr `/profil/organisateur`) | `OrganizerRequestPanel` in `features/organizers/components/organizer-status.tsx`                                                                                   |
| Entry points                                             | home organizers tile and header menu ("Become an organizer"); for an applicant, the account sidebar, the account menu and a link under the settings tabs on phones |
| Action                                                   | `submitOrganizerApplicationAction` in `features/organizers/actions.ts`                                                                                             |
| Rules                                                    | `organizerApplicationSchema` (`schemas.ts`), `submissionKind` and `generateOrganizerSlug` (`lib/`)                                                                 |

- **Who**: `requireUser()` and a completed profile (the page redirects to onboarding; the
  action refuses with `FORBIDDEN`). One organizer per user: a second application answers
  `ORGANIZER_EXISTS`. Only a rejected application can be edited and resubmitted
  (rejected → pending, `canTransitionOrganizer`).
- **Protection**: per-user limit (`ORGANIZER.submissionsPerHour`), Turnstile with the
  `organizer-application` action, `verifyUpload` on the logo and every new document
  before anything is written.
- **One transaction**: the owner's user row is locked; the organizer (status `pending`,
  slug from the name with a random suffix when taken), its `organizer_documents`, an
  audit row (`organizer.application_submitted` / `_resubmitted`) and the
  `organizer-application-received` email are written together or not at all. A
  resubmission keeps documents still listed, removes the others and regenerates the slug
  if the name changed (a rejected organizer was never public).
- **Documents**: 1–3, image or PDF, at most 5 MB each, `private_document` preset
  (authenticated delivery). The table stores the public ID and format only; links are
  signed on demand after authorization (`/api/private-documents/[id]`, administrators
  only, see [administrator console](admin.md#private-documents)).
- **Fields added** (migration `0009`): `organizers.organization_type` (company,
  association, public body, school/university, individual, other) and `organizers.city_id`.
  A future city merge must repoint `organizers.city_id` too.
- **Decision**: administrators approve or refuse (with a reason) from the console; see
  [administrator console](admin.md#organizer-verification). A pending organizer row is
  the queue entry counted by the daily admin summary.
- **Names**: "Become an organizer" (fr "Devenir organisateur") is the act; "My organizer
  application" (fr "Ma demande organisateur") is the request's page, in the three languages
  and the emails. "Organizer workspace" (fr "Espace organisateur") names only `/organizer`.
- **Request page** `/profile/organizer`: a page of its own (no settings tabs, back to the
  account on phones). The state is the `h1`: "sent" for `ORGANIZER.sentHeadlineMinutes`
  after a (re)submission, then "under review" (`pendingHeadline`, `lib/request-stage.ts`),
  with the three steps (spoken done/current/to come), the usual answer time
  (`ORGANIZER.reviewHours`, 48 h, owner decision) and a fold with the answers as sent;
  "to correct" with the reason and "your answers and documents are kept"; "suspended" with
  the reason and the event-day check-in links. With `AGENCY_CONTACT_EMAIL` set, a help line
  links to it and the confirmation email replies to it. Without a request the page sends
  to `/become-organizer`; an approved organizer goes to `/organizer/events`.
- **Workspace** `/organizer`: `OrganizerGate` renders the pages only for an approved owner
  and redirects anyone else to the request page. Navigation shows built destinations only.
  On phones the organizer's bar reads Accueil, Mes événements (current on every workspace
  page through `sectionAlso`), Créer, Compte.
- **Settings** `/organizer/settings`: `updateOrganizerProfileAction` (guard
  `requireOrganizerAccess`) edits the public profile and logo, never the name; the slug
  never changes; tags `organizer:<id>`, `organizer-slug:<slug>` and `organizers:list` are
  expired with `updateTag`. The page groups the fields (identity, presentation, public
  contact), shows a live preview of the public card (`PublicCardPreview`), flags unsaved
  changes, can discard them and asks before the tab closes with them.
- **Verified name** (migration `0036`, table `organizer_name_requests`): an approved
  organizer's name is locked. `requestOrganizerNameChangeAction` records a new name and a
  reason (one pending request per organizer, partial unique index; same name refused with
  `ORGANIZER_NAME_UNCHANGED`, a second request with `ORGANIZER_NAME_PENDING`; audit
  `organizer.name_change_requested`). Administrators see pending name changes at the top
  of the organizer queue and decide on the review page (`decideOrganizerNameAction`):
  accepting renames the organizer (audit `organizer.renamed`, public tags expired);
  refusing needs a reason, shown in the organizer's settings (audit
  `organizer.name_change_refused`). No email is sent for a name decision yet.
- **Analytics**: `organizer_application_started` (first focus), `organizer_application_submitted`
  (`resubmission` flag only).
- **Tests**: unit (schema, slug, submission rule, status transitions, uploader, email),
  integration `tests/integration/organizer-application.test.ts` (atomicity, one per user,
  concurrency, authenticated documents only, resubmission, cross-owner edits, rate limit,
  name requests), `tests/integration/admin-organizers.test.ts` (name decisions), browser
  `tests/e2e/organizer-application.spec.ts` (real logo and PDF upload from a phone,
  pending status, unsigned document URLs refused, Arabic resubmission, settings preview
  and a name request).

## Event authoring (Built)

An approved organizer creates an event on a phone, saves it as a draft, previews it and
submits it for moderation.

| Piece                                                                                                      | Where                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List `/organizer/events` (upcoming, drafts and past tabs, title search, status filter, keyset "Show more") | `components/authoring/own-event-list.tsx`, `owner-queries.ts`, `lib/own-event-views.ts`                                                                                                                                     |
| Overview `/organizer/events/[id]/overview` before publication (checklist, send for review)                 | `components/authoring/draft-overview.tsx`, `components/authoring/submission-issues.ts`                                                                                                                                      |
| New event `/organizer/events/new`                                                                          | `components/authoring/create-event-form.tsx`                                                                                                                                                                                |
| Editor `/organizer/events/[id]?step=…`                                                                     | `components/authoring/event-editor.tsx`, `step-page.tsx` (one step), `step-form.tsx` (one section), the `*-step.tsx` sections                                                                                               |
| Save (create + each step)                                                                                  | `saveEventDraftAction` in `features/events/actions.ts`                                                                                                                                                                      |
| Submit, withdraw, cancel, duplicate, delete a draft                                                        | `features/events/lifecycle-actions.ts`                                                                                                                                                                                      |
| Rules                                                                                                      | `lib/submission.ts`, `lib/published-edit.ts`, `buildEventDays` (`lib/days.ts`), `lib/local-time.ts`, `lib/editor-steps.ts`, `lib/map-location.ts`, `lib/content-locale.ts`, `lib/audience.ts`, step schemas in `schemas.ts` |

- **Creating**: the first screen asks only the name and when (a date with start and end
  times, labelled "Date et début" and "Heure de fin", or "Sur plusieurs jours" for an
  end date; the time selects are named by what they set, "Début : heures"). The content language is guessed from
  the name (`guessContentLocale`: Arabic script → Arabic, otherwise the interface
  language, French on the Arabic interface) and the time zone is `Africa/Nouakchott`;
  both are hidden fields, and the guessed language is said under the name ("Langue du
  texte : Français", changed in step 1). Above the form, the organizer page says that
  the button ("Créer le brouillon") saves a draft, then lists the four steps and the
  review by the editor's own step names (from lg; phones get the count), with the time
  they take (the sum of
  `EVENT_AUTHORING.stepMinutes`). A start date already past in Nouakchott shows a
  warning (`isPastDay`; such an event cannot be sent), and a one-day start proposes an end
  two hours later (`endTimeAfter`, capped at 23:55) until the organizer picks one; both
  come from the `guide` option of `EventDateFields`, set on the create screen only. The save creates the draft (one translation, one `event_days`
  row per local date) and shares the phone number by default
  (`PROFILE_FIELDS_BY_DEFAULT`). Drafts per organizer are rate limited
  (`EVENT_AUTHORING.draftsPerHour`).
- **Steps** (`EDITOR_STEPS`, four then the review; `?step=` values of the former eight
  steps open the step that holds them, `editorStepOf`): **L'essentiel** (text in the
  content language with examples, type, domain; the language can be corrected, which
  relabels the saved text unless a translation already uses that language,
  `TRANSLATION_EXISTS`; poster and website), **Date et lieu** (dates, one entry per day
  for a multi-day event with an optional label and hours; city, venue, address, an
  optional map position pasted as a link or coordinates, `parseMapLocation`; online),
  **Inscription** (free or paid entry, capacity, registered count, optional
  opening/closing; [registration questions](#registration-questions-built)), **Programme
  et plus** (optional: audience with suggestion chips in the event's language, programme,
  sponsors, and every translation in one panel), then the review. The navigation shows
  the share of steps done and the minutes left (`stepProgress`,
  `EVENT_AUTHORING.stepMinutes`): a step behind the organizer counts, and is ticked, only
  when `submissionIssues` finds nothing missing in it (`ISSUE_STEP` gives each issue its
  step); otherwise it says how many items are missing (`stepState`), so the review reaches
  100 % only when the event can be sent. Phones pick the step from a menu, tablets list
  the steps in a row, and from `xl` the steps run down a sticky side column, with the
  status banner and share panel under them. The review lists what is missing (each a
  link to its step) with "Compléter la fiche" as its main button until the event is
  complete, then the public page at full width. The create page shows the same step list
  with each step's estimate beside the form from `xl`.
  Times use `TimeField` (hours and five-minute steps in two shadcn selects).
- **Sections**: a step holds one or more sections; each is its own form and save
  (`basics`, `media`, `schedule`, `registration`, `questions`, `programme`, `sponsors`,
  and one `translation` save per other language: text, audience and programme, removed
  once emptied). `basics` sends only the content language; a language left out keeps its
  saved text.
- **Autosave**: a draft or rejected event saves each section 1.5 s after the last
  change, and every changed section before moving to another step (staying on the step
  if one cannot be saved);
  the browser warns before leaving with unsaved changes. Form controls post dotted
  names (`translations.fr.title`, `days.0.label`) read by `nestValues`, so error paths
  land under their control. `useActionForm().submit({ quiet: true })` saves without
  moving focus while typing.
- **Constraints**: drafts may be incomplete but every save keeps the database checks:
  the step schemas refuse inconsistent dates, coordinates and paid entry without
  capacity; the action refuses a registration window outside the event
  (`REGISTRATION_WINDOW_CONFLICT`) and a capacity below the registered count
  (`CAPACITY_BELOW_REGISTERED`). Only draft, rejected and published events are edited
  (`EVENT_NOT_EDITABLE` otherwise); events added by the platform are not edited here.
- **Submission** (`submitEventAction`, draft/rejected → submitted): refused with
  `EVENT_INCOMPLETE` until `submissionIssues` is empty (title, summary and description in
  the content language, domain, type, city, venue unless online, a future start, sponsor
  contact when seeking sponsors, plus every `validateEvent` rule). Sets `submitted_at`,
  clears the previous refusal reason, fixes the slug from the content-language title,
  writes `event.submitted` to the audit log. A submitted event is not public; it counts
  in the admin `moderation` queue. `withdrawSubmissionAction` takes it back to draft.
- **Deleting a draft** (`deleteDraftAction`, My events and the draft's own pages, after
  a confirmation): removes a never-published draft for good, with its texts, days and
  questions. An option request still waiting for the agency is cancelled with it; a draft
  whose option is active or paid is refused (`DRAFT_HAS_OPTION`). Writes
  `event.draft_deleted`. Submitted events are withdrawn to draft first.
- **Published events**: edits are saved on demand and must keep the event complete. A
  new date (start, end, time zone, day hours) or venue (city, venue, address,
  coordinates, online) is saved only after the organizer confirms
  (`CONFIRMATION_REQUIRED` triggers the dialog), writes `event.dates_changed` /
  `event.venue_changed` and sets `recheck_requested_at` for moderators. The slug never
  changes. Each saved change expires `event:<id>`, `event-slug:<slug>` and `events:list`
  through `invalidatePublicEvent` (`src/lib/cache/invalidate.ts`).
- **Cancel** (`cancelEventAction`, published → cancelled): a reason and a confirmation
  box; the reason goes to the audit row (`event.cancelled`), the public page shows the
  event as cancelled. Telling registrants comes with registration emails.
- **Duplicate**: a new draft with the same content, dates, days, settings and questions
  (archived questions are left out, ids are new); not copied:
  status, address, registrations, review history, QR option and card template.
- **Review step**: the missing items link to their step; the preview is the public
  `EventDetail` in `preview` mode (no structured data, view tracking or live count)
  inside an `inert` container, rendered as it will look once published.
- **Columns added** (migration `0011`): `events.content_locale`, `submitted_at`,
  `recheck_requested_at`, `is_online`. The public page shows "Online" for online events
  and prefers the event's own website over the organizer's.
- **Analytics**: `event_draft_created` (`duplicate`) and `event_submitted` (`resubmission`).
- **After moderation** (see [admin](admin.md#event-moderation)): the list and the editor
  show the team's reason on returned, unpublished and cancelled events (bidi-isolated,
  since it may be in another script). A returned event is edited and resubmitted as
  before. Once published, the editor shows "Share your event" (`share-panel.tsx`): the
  public link (`utm_source=copy`), a WhatsApp button and a QR code of the link
  (`utm_source=qr`), drawn as an inline SVG on the server from `src/lib/qr/matrix.ts`
  (the `uqr` encoder, black on white with a four-module quiet zone) and downloadable as an
  SVG file to print. In preview mode the call-to-action bar stays in the page flow instead
  of floating over the editor.

## Registration questions (Built)

What an event asks its registrants, edited in the editor's "Questions" step (before the
review), in one ordered list in `event_questions` (migration `0013`):

- **Profile fields** (`kind = 'profile'`, `profile_field` email / phone / city /
  birth_date): shared from the participant's profile with their consent, never asked
  again as a typed question. First and last name are always shared and are not stored.
- **Custom questions**: `short_text`, `long_text`, `single_choice` (shown as a list) and
  `multiple_choice`, with a label in the event's content language plus optional
  translations (jsonb per locale), optional help text, required or optional, and 2–30
  options for choices. Options carry stable ids; answers store ids, not labels. At most
  20 questions in use (`REGISTRATION_QUESTIONS` in `src/lib/config.ts`).

| Piece                                                                                                               | Where                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Builder step (reorder by drag or up/down, duplicate, archive, translations, live preview, "Student forum" template) | `components/authoring/questions-step.tsx`                                                                                                                |
| Participant fields (preview now, registration and walk-in forms later)                                              | `src/components/question-fields.tsx` (`QuestionFields`)                                                                                                  |
| Save (step `questions` of `saveEventDraftAction`), read, copy on duplicate                                          | `features/events/questions.ts`, `getQuestionsForOwner` in `queries.ts`                                                                                   |
| Pure rules                                                                                                          | `features/registrations/lib/`: `buildAnswerSchema`, `buildConsentFieldList`, `missingProfileFields`, `questionListIssues`, `questionEditIssues`, presets |

- `buildConsentFieldList(questions)` is the single source of the consent screen and of
  the registration snapshot: names first, then the requested profile fields in a fixed
  order (email, phone, city, birth date).
- `buildAnswerSchema(questions)` validates a registrant's answers keyed by question id:
  only questions in use (not archived, not profile fields), unknown keys refused, choices
  limited to the question's option ids, a form's multiple choice posted as ids joined by
  commas.
- `missingProfileFields(profile, questions)`: requested fields the profile lacks; the
  participant completes the profile, they are never event answers.
- **Once people registered** (any registration row, cancelled ones included), `questionEditIssues` and the save
  refuse (`QUESTION_CHANGE_REFUSED`, 409) removing a question, changing its kind,
  removing an option, and any newly required question (new, restored, or optional made
  required). Labels, help text, translations, order, new options, new optional questions,
  archiving (`archived_at`, hidden for new registrants, answers kept) and making a
  question optional stay allowed. The builder offers only those changes.
- Question ids are generated in the browser (`crypto.randomUUID`); the save refuses an id
  that belongs to another event. Saving a published event's questions expires its tags
  like every other step.

## Added events and claims (Built)

Administrators add events that have no registered organizer (see
[administrator console](admin.md#added-events-and-claims)); the source line marks them.

- **Public page**: an event without organizer states its source ("added by HEC from …",
  with the source link), names its unregistered organizer when known, and, while
  published and not past, offers "Is this your event? Claim it" with the organizer's
  website. The contact button uses the event's own contact first. Once claimed, the page
  shows the organizer as usual; the source stays in the database as history.
- **Claim page** `/[locale]/claim?event=<slug>` (fr `/revendiquer`, account area; a query
  rather than a route parameter keeps the account shell prerenderable;
  completed profile required): event summary, then by state — the claim form (organization,
  message, optional private evidence through `DocumentUploader`), "claim pending", "apply
  first" (link to `/become-organizer?claim=<slug>`, whose form then returns here), a
  suspended account, or "can no longer be claimed". From `lg` the event (large cover) and
  the verification note form the start column, with the title and the state's tile
  beside them. A desktop-only grid ends in a flexible row that takes the start column's
  extra height. Phones keep one column.
- **Rules** (`src/features/claims/lib/rules.ts`): `claimRefusal` (published, organizer-less
  event; organizer approved or pending; one pending claim) and `approvalRefusal` (pending
  claim, event still unclaimed, organizer approved).
- **Action** `submitClaimAction` (`requireUser`, completed profile, 10 claims per user per
  hour, `verifyUpload` of the evidence): locks the event and the organizer, inserts the
  claim (the partial unique index `event_claims_pending_unique` backs the one-pending
  rule), audits `claim.submitted` and queues `claim-received` in one transaction.
- **Table** `event_claims`: event, organizer, message, optional evidence (public ID +
  format, both or neither), status pending/approved/rejected, submitter, decider, reason,
  decision time (set exactly when not pending). At most one approved claim per event.
  Evidence lives in the private document folder and is registered with the orphan
  cleanup.
- **After the transfer** the organizer manages the event exactly like one they created
  (`requireEventAccess` follows `events.organizer_id`), including its future
  registrations; administrators no longer edit it as an added event.
