# Events and organizers

Status: **Built foundation and public catalogue**. Tables, pure rules, private queries, development fixtures, the home page and the public calendar (filters, "For you") exist. Event pages, organizer applications, editing, moderation actions and registrations remain planned.

## Database contract

`organizers` has one owner per user, a unique stable slug, public contact fields and a review status. Owner and reviewer reference accounts. An organizer is active only when approved.

`events` stores source/ownership, taxonomy, venue and timezone, dates, entry type, capacity/count, registration window, call to action, sponsor contacts and publication metadata. Paid entry requires positive capacity; counts cannot be negative or exceed capacity. End must not precede start. Registration closing cannot follow the end; opening cannot follow closing (or the event start when closing is omitted). External-link buttons require a nonblank URL. An event without an organizer needs a nonblank source label.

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
`domain`, `type`, `city` (slugs, repeatable or comma-separated, at most 20 each),
`date=today|this-week|this-month|custom` with `from`/`to` (`YYYY-MM-DD`; dates without a
preset count as a custom range), `sponsors=1`, `past=1`, `view=for-you` and `cursor`.
`parseCalendarSearchParams` (Zod) ignores anything malformed or unknown; `calendarQuery`
writes the canonical query back. Presets are resolved with `resolveDateRange` in the
platform time zone (`DEFAULT_TIME_ZONE`, weeks start on Monday) and compared with each
event's own local dates; an event matches when its local start/end dates overlap the
range, so ongoing multi-day events are included.

**Cached list.** `listPublishedEvents(query, cursor, locale)` is a `use cache` function
tagged `events:list` (`cacheLife("hours")`). Its argument is a `ListQuery` built by
`toListQuery`: taxonomy slugs mapped to IDs, unknown slugs dropped, IDs sorted, keys in a
fixed order, so equal filters always hit the same cache entry. It returns only the card
columns, keyset-paginated on `(starts_at, id)` (12 per page, microsecond cursor). Only
`published` events appear; upcoming means `ends_at >= now()`, past (`past=1`) means ended,
newest first. `listPublishedEventsThrough` returns the cards before a cursor (bounded to
10 pages) so a "Load more" address shows everything loaded so far plus the next page and
lands on the first new card (`#next-events`). `countUpcomingEvents()` feeds the home
heading. Indexes: status/start, domain/type/city with start, and a partial index for
published sponsor-seeking events.

**Rendering.** Home and calendar render per request (`instant = false`, no route loading
state) from those cached reads, so the HTML is complete without JavaScript and a repeat
visit served by the same instance runs no query. The filter form is a GET form; the
`FilterSheet` island turns it into a bottom sheet on phones (`#filters` opens it without
JavaScript too) and applies each change at once on desktop. The custom range uses
`DateField` (shadcn date picker; a native date input without JavaScript); a picked date
selects the custom range like a typed one. Active filters are links that
remove themselves. Cards show cover, title, date in the event's time zone, city, type,
price text, sponsor badge and the registration hint from `getRegistrationState` (computed
at request time, outside the cache). Card links point to `/events/[slug]`, which the
event page feature builds.

**For you.** `view=for-you` reads the session and `listOwnInterests()` at request time,
then calls the same cached list with the reader's domain IDs (no user data in the key or
the cached value). Signed out → sign-in prompt (returns to the same view); no interests →
link to choose them.

**Analytics.** `events_filtered` (filter names only) and `event_card_clicked` (source and
position only); the analytics module loads on first use.

## Seed and test fixtures

Run `pnpm db:migrate && pnpm db:seed` with development connection variables. Taxonomy and the foundation marker remain available in every environment. Synthetic catalogue insertion runs only for exact `APP_ENV=development` or `preview`; production, test, missing and unknown values exclude it.

The catalogue adds two approved organizers, three synthetic accounts (including a fixture admin) and 15 published events. It covers past/today/future dates, cities/domains/types, single/multi-day ranges, free/paid entry, optional capacity, sponsor seeking, contact/no-button modes and an organizer-less external-link event. Every event has French text, with partial Arabic/English. Addresses and URLs use `example.test`; no emails are sent. Missing slugs are inserted; reruns preserve edits, dates, statuses and ownership. Existing example dates are not rolled forward on each deployment.

`tests/helpers/calendar-fixtures.ts` replaces all events in the disposable browser-test
database with a known calendar (filter matches, a draft, a past event, enough events for
"Load more"); `scripts/start-e2e.ts` seeds it before the test server starts.

`tests/helpers/factories.ts` exports `createUser`, `createOrganizer` and transactional `createEvent`, with overrides and optional translation/day children. All data is synthetic. The seed uses the same pure validation/day/slug rules; factories support isolated ownership fixtures. Integration tests run in disposable local databases and never use Neon production data.

The CLI composition root is `scripts/seed.ts` with `scripts/seed-data.ts`; catalogue insertion lives in `src/features/events/seed.ts`. Infrastructure seed code stays independent of feature imports. The existing `pnpm db:seed` command is unchanged.
