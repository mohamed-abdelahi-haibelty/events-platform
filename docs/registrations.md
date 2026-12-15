# Registrations

Registering for an event and cancelling: correct under any concurrency, idempotent and
consent-aware. **Built**: the table, the rules, the services, the two Server Actions and
the registration screen and [registration cards](cards.md). **Planned**: the full
"My events" dashboard, cancelling from the screens and walk-ins.

## Table `registrations` (Built)

Migration `0014_registrations` (`src/db/schema/registrations.ts`).

| Column                                   | Meaning                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `event_id`, `user_id`                    | The event and the participant (`user_id` is null only for a walk-in without account) |
| `status`                                 | `confirmed` or `cancelled`; `cancelled_at` is set exactly when cancelled             |
| `source`                                 | `online` (needs a user, a policy version and a consent time) or `walk_in`            |
| `shared_profile`                         | The consented snapshot: what the organizer sees, frozen at registration              |
| `answers`                                | Answers keyed by question id; choices are option ids                                 |
| `consent_policy_version`, `consented_at` | The privacy policy version accepted and when                                         |
| `card_token`                             | 128 random bits, URL-safe, unique: the card link's secret                            |
| `qr_nonce`                               | 96 random bits signed into the QR code                                               |
| `created_by`                             | The participant online; the staff member for a walk-in                               |

Indexes: partial unique `(event_id, user_id) WHERE status = 'confirmed' AND user_id IS NOT
NULL` (one confirmed registration per person and event), `(event_id, status)`,
`(user_id, created_at)`, `created_by`, and a trigram index on
`lower(first_name || ' ' || last_name || ' ' || phone)` of the snapshot for the
registrant-list search (a search query must use the same expression). Foreign keys are
`restrict`: registrations are records and are never deleted with their event or user.

`shared_profile` holds `first_name` and `last_name` always, then exactly the fields the
consent screen listed: `email`, `phone`, `city` (the city id) and `birth_date`. Profile
edits never change it.

## Pure rules (Built)

In `src/features/registrations/lib/`, unit tested:

- `snapshot.ts`: `buildSharedProfile(profile, consentFields)`. Names always, then exactly
  the consented fields; a consented field without a value is a programming error.
- `eligibility.ts`: `decideEligibility({ event, now, profile, questions })`. The event's
  registration state first (`getRegistrationState`), then a completed profile holding
  every profile field the event asks for. Refusals: `EVENT_CANCELLED`,
  `REGISTRATION_NOT_OPEN`, `REGISTRATION_CLOSED`, `EVENT_FULL`, `NOT_FOUND` (not public,
  or the main button is an external link, a contact or none) and `PROFILE_INCOMPLETE`
  (with the missing fields).
- `card-token.ts`: `generateCardToken()` and `generateQrNonce()`.
- Also used: `buildConsentFieldList` (the consent list), `missingProfileFields` and
  `buildAnswerSchema` from the registration questions.

## Registering (Built)

`registerForEvent(db, { userId, input, now })` in `src/features/registrations/service.ts`
runs one transaction (a savepoint when given a transaction):

1. Lock the event row (`FOR NO KEY UPDATE`, with its organizer's status). Registering,
   cancelling, question edits and status changes of an event all lock this row first, so
   they run one after another, always in the same lock order.
2. If the person already has a confirmed registration, return it unchanged
   (`created: false`). Under the lock this is exact, even for the last place.
3. Refuse an event whose organizer is not approved (`NOT_FOUND`), then decide eligibility.
4. Compare the consent list the client showed with `buildConsentFieldList`: a different
   list means the questions changed (`CONFLICT`; the screen must show the new list).
   Check the answers with `buildAnswerSchema` (`VALIDATION_FAILED`).
5. Take a place with one conditional update: status, button mode, window and capacity
   in the `WHERE` of `registered_count = registered_count + 1`.
6. Insert the registration: snapshot, answers, consent version and time, new tokens.
7. Queue the card email (`registration-card`, priority `card`, dedupe key
   `card:<registrationId>`) in the same transaction.

Refusals throw `AppError` with their code and write nothing; any failure rolls back the
counter too. A unique violation on the confirmed index (not reachable while the lock is
taken, kept as the database's guarantee) is answered with the existing registration.
The client sends `{ eventId, answers, consent: { policyVersion, fields } }`
(`registerSchema`); a policy version other than `PRIVACY_POLICY_VERSION` is invalid
input. Answers use the same shape as the questions' form (`QuestionFields`): a multiple
choice may arrive comma-joined.

## Cancelling (Built)

`cancelRegistration(db, { userId, registrationId | cardToken, now })`: the participant's
own registration only, named by id or card token (`NOT_FOUND` otherwise, nothing changes). It locks the event, moves `confirmed` →
`cancelled` with `cancelled_at`, and releases one place with a guarded decrement
(`registered_count > 0`). Cancelling again changes nothing (`cancelled: false`); after
the event's end, or once the person was checked in on some day, it is refused
(`INVALID_TRANSITION`; My events then hides "Cancel"). Tokens are not rotated: a cancelled
registration's card shows a cancelled state and no QR; QR delivery and the future
scanner accept only a confirmed registration. Registering again afterwards creates a new registration with new tokens.
The same transaction queues the `registration-cancelled` email. The result also says
whether the event takes registrations now (`registerAgain`, from `getRegistrationState`
with the released place) and the event slug.

The confirmation (`CancelRegistration`) is a bottom sheet on phones, from My events and
the card page. From `lg` the same sheet is a dialog centred on the page: the title, the
three consequences and one row of answers ending with the cancellation. The email
link's page shows the same confirmation in place, under the site's top bar.

## Server Actions (Built)

In `src/features/registrations/actions.ts`, both guarded by `requireUser`:

- `registerAction(input, locale)` → `{ registrationId, created, firstRegistration, cardToken }`
  (the confirmation links to the card with `cardToken` at once). Limited
  to `REGISTRATION.attemptsPerHour` attempts per user (repeats included). A new
  registration sends its email right after the response (`kickOutbox`), ahead of any
  older queued email.
- `cancelRegistrationAction({ registrationId } | { cardToken }, locale)` →
  `{ cancelled, registerAgain }`. A cancellation expires the public count at once
  (`updateTag`, not throttled), so the released place shows to others and "Register
  again" works right away; it also sends the email right after the response.

After a registration, `refreshRegisteredCount` expires the public count (`event-count:<id>`)
at most once per `REGISTRATION.countRefreshSeconds` per event: the throttle is a slot in
`rate_limits`, shared by all instances; between refreshes the count's `minutes` cache
lifetime bounds how stale it is.

Server analytics: `registration_completed`, `registration_failed` (the refusal code only)
and `registration_cancelled`. No event id, answer or personal field is sent.

## Registration screen (Built)

`/[locale]/events/[slug]/register` (fr `/evenements/<slug>/inscription`), in its own
route group `(registration)`: per request, `noindex`, `private, no-store` (the proxy
treats it as a protected path and sends a visitor without a session to sign-in first).
Signing in with this page as `next` skips onboarding (`isRegistrationPath` in
`src/lib/auth/protected-path.ts`): the page completes the profile itself.

Which screen, from `registrationScreen` (`lib/screen.ts`, pure, tested):

| Situation                                                            | Screen                                                                                   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Registered less than `REGISTRATION.confirmationMinutes` ago          | The confirmation                                                                         |
| Registered earlier                                                   | Redirect to the private card page                                                        |
| Event not open (closed, full, not yet open, cancelled, other button) | The event page's state message and a way back                                            |
| Profile never completed, or missing a field the event shares         | Only the empty fields (`ProfileForm` with `fields`), saved to the profile, then the form |
| Otherwise                                                            | The form                                                                                 |

The form (`components/registration-form.tsx`, client) has three blocks: the shared
details (sky tile, read-only, "Edit" link to the profile), the organizer's questions
(`QuestionFields`, hidden when there are none) and what the organizer receives: the list
from `buildConsentFieldList`, "your answers", the organizer's name and the privacy
policy checkbox. The button stays disabled until the checkbox is ticked; it sends the
displayed list and `PRIVACY_POLICY_VERSION`. Answers are checked on the client with
`buildAnswerSchema` (the server checks again).

Outcomes, in place:

- Success: celebration (`RegistrationSuccess`), "View my card", add to calendar (`.ics`),
  invite on WhatsApp.
- `EVENT_FULL`, `REGISTRATION_CLOSED`, `REGISTRATION_NOT_OPEN`, `EVENT_CANCELLED`,
  `NOT_FOUND`: the translated message and a way back to the event.
- `CONFLICT`, or `VALIDATION_FAILED` without field errors (the questions changed):
  the page is refreshed, so the new questions and list appear; inputs of questions that
  remain keep their answers; the policy must be accepted again.
- `PROFILE_INCOMPLETE` / `UNAUTHENTICATED`: refresh (profile step or sign-in).
- No connection: a warning that registering needs a connection, the answers kept, the
  button becomes "Try again". Nothing is queued.

On phones the screen is one focused column without navigation bars: a close button
back to the event, the title and a compact event tile above the blocks. From `lg` the
layout adds the site's top bar, and `RegistrationHeader` frames every screen in two
columns: a trail back to the event, then the event with a large cover, its date and
place chips and, on the form, a dark note on the start side ("your profile is reused",
with the number of questions); the title ("Confirm your registration", with a short
intro on the form) and the screen on the end side. Short questions sit two by two
(`QuestionFields` `columns`) and the button ends the column. The trail is a plain
navigation without structured data, since the page is private.

Why the confirmation window: the action's count refresh (`updateTag`) re-renders the
current page. The page then sees the registration; within the window it renders the
same form component with `registered`, so React keeps the confirmation (and the
delayed-email note) instead of navigating away.

Questions are read with `getRegistrationQuestions` (`use cache`, tag `event:<id>`,
which question saves expire). `getOwnRegistration` is private and uncached; without a
session cookie it makes no query.

Event page: for a signed-in, registered person the button becomes "View my card" with
the registration date; otherwise "Register", with "N places left" when fewer than 10 %
of the capacity remain (`placesLeftHint`, from the cached count). This is a Suspense
hole (`register-cta.tsx`) whose fallback is the plain button, so the cached page and
the no-JavaScript HTML are unchanged.

Analytics funnel (client): `registration_started` (form shown),
`registration_profile_completed` (profile completed from this page),
`registration_submitted`; then the server events above.

## My events (Built)

`/registrations` (fr `/inscriptions`) is the participant's account home:

- The next confirmed event in a lime tile: "In 4 days" or "Today" (nothing once it has
  started, the date line then says until when), its title linking to the event page, the
  date and time, "venue · city", what to do at the door, a link to the organizer and the
  page's one strong button, the card.
- Two tabs, each its own address (`?tab=past`, works without JavaScript): **Upcoming**
  soonest first and **Past** latest first. An event stays upcoming until the end of its
  last day in its own time zone (the instant its card turns `past`). Each tab lists the
  newest registration per event, 20 per page (`MY_EVENTS.pageSize`), keyset on (event
  start, registration id) with "Show more" / "Back to the start".
- Each item: cover and title (both link to the event page), date and time, venue and
  city, the registration status (confirmed, cancelled, event cancelled) while the event is
  ahead, attendance when someone was checked in, and the current event day's entry stamp.
  Past items offer the organizer's next events. Actions include viewing the card, adding
  to calendar (`.ics`) and
  cancel while allowed (`canCancelRegistration`: confirmed, event not cancelled, not
  ended).
- Registrations the person cancelled are not counted in the tabs. They are listed last,
  under their own heading (at most `MY_EVENTS.cancelledMax`), with "Register again" while
  the event is ahead.
- Reads (`features/registrations/my-events.ts`): `listMyRegistrations` (one query with
  joins), `countMyRegistrations` (one aggregate for the tab labels), `getMyEvents`
  (authorizes, then reads the clock) and `getMyRegistrationByCard` (cancel page). All
  private, never cached. Analytics: `my_events_viewed` with the tab only.
- The device copy of the cards still syncs on every visit (`MyCards`, now a wrapper):
  online the account list shows; offline the device's list replaces it. Cancelled
  cards and cards of cancelled events are removed from the device on the next sync.

Cancelling has three entry points sharing `CancelRegistration` (consequences, then the
action) and `CancelOutcomeProvider` (the outcome with "Register again", kept above the
page because the action re-renders it): the list, the card page (signed-in owner) and
`/registrations/cancel/[cardToken]` (fr `/inscriptions/annuler/…`), the card email's
link, in the `(registration)` route group: sign-in required, owner only (anyone else
gets not found), already cancelled or no longer cancellable registrations say so.

When the organizer (`cancelEventAction`) or an administrator (`decideEventAction`,
cancel) cancels an event, `notifyEventCancelled` (`src/lib/email/event-cancelled.ts`)
queues one `event-cancelled` email per confirmed registrant in the same transaction
(bounded batch; the daily job continues). Registrations stay confirmed; cards show
`event_cancelled` and no QR.

## Reminders (Built)

Confirmed registrants receive a `reminder` email three calendar days (D-3) and one
calendar day (D-1) before the event's first day, counted in the event's time zone.

- Rule: `dueReminders(event, now)` in `lib/reminders.ts` (pure). Each kind stays due one
  more day (`REMINDERS.catchUpDays`) so a missed daily run still sends it; the D-3 window
  (days 3–2) closes before D-1 opens (days 1–0), so D-3 never follows D-1. Nothing is
  due for an event that is not published or has started; a multi-day event is reminded
  before its first day only.
- Daily step `reminders` (`enqueueReminders` in `reminders.ts`): first deletes queued
  reminders that no longer apply (registration cancelled, event not published or already
  started, reminders turned off), then looks at published events starting within
  `lookaheadDays` (4) and, for each due kind, reads confirmed registrations whose user has
  reminders on, in keyset batches (`batchSize` 500, at most `maxPerRun` 20,000 rows per
  run). Rows already queued are excluded by the query, so a later run continues where a
  capped run stopped and a second run the same day queues nothing. Walk-ins without an
  account have no email and are skipped. Each email carries everything it shows (title
  in the registrant's language, venue, maps link, card and calendar URLs, a fresh
  opt-out link). It logs `reminders_enqueued` (events, enqueued, skipped opt-outs,
  dropped, duration) besides the cron run line.
- Timing: the cron runs at 08:00 UTC (08:00 in Nouakchott, no daylight saving) and the
  outbox drain follows in the same run, so D-1 reminders arrive in the morning.
  Reminders have the lowest priority and the cron sends a bounded batch per run: a large
  event's reminders are spread over the after-response sends and the next runs; the admin overview's outbox numbers show the backlog, and reminders still
  queued when the event starts are dropped rather than sent late.
- Turning reminders off: the account switch (`/profile/preferences`) or the email's link
  `GET /api/reminders/off?token=…` (no login). The token is HMAC-signed with
  `BETTER_AUTH_SECRET` for one user (`lib/reminder-opt-out.ts`), expires after 60 days and
  works once (its nonce is recorded in `email_link_uses`, purged after expiry). Both set
  `reminders_enabled = false` and delete that user's queued reminders in the same
  transaction. The route is rate-limited per IP (30/hour) and redirects (303, no-store) to
  a static page per outcome: `/reminders/off/[status]` (fr `/rappels/desactivation/…`),
  `done`, `used`, `invalid` or `limited`.
- Cancelling a registration or an event (`notifyEventCancelled`) deletes its queued
  reminders in the cancelling transaction (`dropQueuedReminders`,
  `src/lib/email/reminder-cleanup.ts`). Sent reminders stay as history.

## Registrant list and export (Built)

Organizer pages: `/organizer/events/[id]/overview` (the event's dashboard: confirmed,
days until the event, cancellations, places left; shortcuts to registrants, questions
and sharing, with options and attendance check marked "coming soon") and
`/organizer/events/[id]/registrants`. The editor links to the dashboard once the event
has been published.

- **Projection** (`registrants.ts`): every read selects `shared_profile`, `answers`,
  status, source and dates, and joins only `cities` (for the snapshot's city name),
  never `user`. A profile field the event did not ask for cannot appear, and profile
  edits never change what the organizer sees. Access is `requireEventAccess(id,
"manage")` on an event that belongs to an organizer (`authorizeRegistrants`): another
  organizer, a participant, an administrator or an anonymous caller gets nothing, and
  the platform's own added events have no registrant owner.
- **List**: newest first (`order=oldest` reverses it), keyset on `(created_at, id)` (index
  `registrations_event_created_idx`), 50 per page (`REGISTRANTS` in `src/lib/config.ts`).
  `cursor` reads the page after a position and `before` the page ending just before one
  (scanned the other way, then reversed), so the list has Previous and Next links plus
  "Back to the start" from the third page (`pageNavigation` in
  `lib/registrant-display.ts`).
  Filters live in the address (`status`, `source`, `from`/`to` as calendar days in the
  event's time zone, `question` + `option` for a choice answer, `q` for name or phone
  through the trigram index `registrations_search_idx`). Columns: name, date, status,
  source, attendance (placeholder until check-in), one per shared profile field and one
  per question; an archived question keeps its column while someone answered it
  (`lib/registrants.ts`). Phones: cards with a call button; from `md` up: a table with a
  column chooser whose choice survives paging, sorting and filtering. Active filters
  other than the status show as removable chips, and an empty filtered list offers
  "Clear filters". A row opens a sheet with call, WhatsApp and email links (only from the
  consented snapshot, `contactLinks`), the answers, the consent time and the policy
  version.
- **Event day**: from the event's first day (`overviewNextStep` returns `check-in` or
  `report`), the summary leads with Present (confirmed registrants with a live check-in,
  counted in `getRegistrantSummary`), and while the event runs the header leads with
  "Open check-in" and a not-yet-present registrant's sheet links to the check-in screen
  searched by their phone, else their name. Before that day the summary leads with
  Registered and Export is the header's ink button.
- **Live**: the list refreshes when the tab regains focus, and polls every 30 s while
  the tab is visible and the event is in its active window (registration opening, else
  publication, to the end of the event). A line beside Refresh shows the time of the last
  update and "Live" while polling. New rows are highlighted and announced. No
  websockets. The meaning of Registered and Present sits in a help popover beside the
  count. The export dialog stays open after a download starts and says the file is on
  its way.
- **Export**: `GET /api/organizer/events/[id]/registrants/export?format=xlsx|csv&locale=…`
  plus the list's filters. Order: authorize, count (more than 20,000 rows is refused with
  `EXPORT_TOO_LARGE`), commit the `registrants.exported` audit row (actor, event, format,
  count, filters; a search is recorded only as `search: true`), then stream. If the audit
  write fails the request fails and no byte is sent. Rows are read 500 at a time in
  registration order and capped at the counted number. Headers are localised; dates are
  `YYYY-MM-DD HH:mm` in the event's time zone. The file name is `<slug>-<date>.<ext>`.
- **Files** (`lib/spreadsheet.ts`, loaded only by an export): xlsx is a small streamed
  writer on `fflate` (inline strings, frozen header, right-to-left sheet in Arabic); CSV
  is UTF-8 with a BOM, comma separated, CRLF. Formula injection: a cell starting with
  `=`, `+`, `-`, `@`, tab or carriage return gets Excel's quote-prefix style in xlsx (the
  text is unchanged and the file has no formulas) and a leading apostrophe in CSV.
- **Analytics**: `registrants_viewed` and `registrants_exported` (format and a row-count
  bucket only).

QR-enabled events and events with recorded scan duplicates include a per-registrant
duplicate count in both export formats. The event overview shows the total. See
[QR scanning](scanning.md).

## On-site check-in and walk-ins (Built)

Code: `src/features/checkin` (`lib/`, `service.ts`, `walk-in.ts`, `queries.ts`,
`actions.ts`, `components/`), page `/[locale]/organizer/events/[id]/check-in`, linked
from the event dashboard. Free for every organizer. Appointed agents use the same search from the paid scanner.

- **Table `check_ins`** (migration 0019): `registration_id`, `event_day_id`, `method`
  (`qr`/`manual`/`walk_in`), `checked_in_by`, `checked_in_at` (device time),
  `received_at`, `device_id`, `client_uuid` (unique), `removed_at`/`removed_by`. A
  partial unique index allows one live check-in per registration and day; a removed
  (mistaken) check-in stays as history.
- **Day rules** (`lib/current-day.ts`): "today" is the day whose hours contain now (a
  day running past midnight stays today), else the day with today's local date in the
  event's time zone, else none (`NOT_EVENT_DAY`). Any other day needs an explicit
  `override`: the screen shows that each validation is then a correction.
- **Decision** (`lib/decide.ts`, shared by the scanner): `wrong_event`, then
  `cancelled`, then `not_event_day`, then `already_used` (with when and how), else
  `valid`. Codes: `QR_WRONG_EVENT`, `REGISTRATION_CANCELLED`, `NOT_EVENT_DAY`,
  `QR_ALREADY_USED`.
- **Service** `checkIn`: replay by `client_uuid` returns the first result; the event row
  is locked `FOR SHARE` (cancellations and walk-ins take it for update, so a check-in
  and a cancellation never cross); insert `ON CONFLICT DO NOTHING`, the loser reads the
  winning row. Manual and walk-in check-ins write `check_in.manual` / `check_in.walk_in`
  audit rows in the same transaction. `removeCheckIn`: without a reason only by the
  person who validated, within `CHECKIN.undoSeconds` (10 s, plus 5 s grace) →
  `check_in.undone`; otherwise a reason is required → `check_in.removed`.
- **Walk-ins** `registerWalkIn`: one transaction locks the event, checks the day and the
  event's required custom questions, takes a place with the conditional counter update
  (published + capacity; no online window; full → `EVENT_FULL`, no override), inserts a
  `walk_in` registration without an account (snapshot = names and the optional phone and
  email typed; consent = current policy version, time, organizer as creator), audits
  `registration.walk_in`, then checks in. No email is sent.
- **Screen**: day chips, counters (present on the day out of confirmed, walk-ins, all
  days' attendances for multi-day events), a debounced (`300 ms`, ≥ 2 characters)
  name/phone search in the address (`?q=`) served by the trigram snapshot index, one-tap
  "Validate" with pending, failed and retry states (nothing is queued offline; the
  attempt keeps its UUID across retries), undo, correction with a reason, and the
  walk-in form. Attendance totals per day are operational counters; attendance rates
  belong to the paid report.
- **Door loop** (organizer screen; `components/door-loop.tsx`, rules in `lib/door.ts`):
  a validation moves the person into a line above the search, with an undo button that
  counts `CHECKIN.undoSeconds` down, and empties the search, which takes the cursor
  back for the next person. Enter validates when the results answer the text typed and
  hold a single confirmed, not-yet-present person (`enterTarget`). Each row shows a
  second detail (phone, then the registration date, "on site" for walk-ins), and rows
  that share a full name, case and accents aside, are flagged "Same name"
  (`sameNameIds`). The search reads one row beyond `CHECKIN.searchLimit` (20) to say
  when only the first ones are shown. A search that found nobody offers "Register on
  site", which fills the walk-in form (a phone-like text goes to the phone, otherwise the
  first word is the first name; `walkInPrefill`). While check-in is open on today's
  date, the screen refreshes every `CHECKIN.pollIntervalMs` (30 s) while visible and on
  focus (`useLiveRefresh`, shared with the registrant list). When validation is closed,
  rows show where the person stands instead of a disabled button. The scanner's manual
  tab renders the same screen without the loop.
- **Attendance elsewhere**: the registrant list and exports show "Present · time ·
  method" for a one-day event and "2/3 days: dates" for a multi-day one; My events
  shows "Present" or "Present 2/3 days".
- **Analytics**: `checkin_manual`, `walkin_registered` (no properties).

## Tests

- Unit: `snapshot.test.ts`, `eligibility.test.ts`, `card-token.test.ts`.
- Integration `tests/integration/registrations.test.ts`: 50 people for 10 places,
  10 parallel submits by one person, the last place submitted repeatedly, no capacity,
  every refusal, consent conflicts, a forced failure after the counter update, profile
  edits after registering, cancelling (also in parallel), registering again and a
  randomised burst of cancels and registrations at full capacity (the count always
  equals the confirmed rows and never exceeds the capacity).
- Integration `tests/integration/registration-actions.test.ts`: the actions, the rate
  limit, the count refresh throttle and analytics.
- Unit `screen.test.ts`, `places-left.test.ts`; component
  `components/registration-form.test.tsx` (exact consent list, button disabled until
  accepted, CONFLICT keeps still-valid answers, refusals, offline retry, confirmation
  kept after the re-render).
- Unit `lib/my-events.test.ts` (search params, cancel rule, badges, countdown in the
  event time zone); integration `tests/integration/my-events.test.ts` (only the caller's
  registrations, time-zone split with an injected `now`, ordering and pages, one item per
  event, event-cancelled emails exactly once, bounded batches, rendering); cancel by
  card token and ownership in the two integration files above.
- Browser `tests/e2e/my-events.spec.ts` (two engines): cancel from the list → place
  released → card cancelled → register again with a new card (capacity 1); cancel from
  the card page; the email link needs sign-in and only works for the owner; Arabic past
  tab, attendance and a cancelled event's card at 360 px.
- Reminders: unit `lib/reminders.test.ts` (exact D-3/D-1 by calendar day, around
  midnight in two zones, event today, multi-day, catch-up, nothing after the start or for
  cancelled events) and `lib/reminder-opt-out.test.ts`; integration
  `tests/integration/reminders.test.ts` (one D-3 and one D-1 however often the job runs,
  opt-outs, cancellations and walk-ins get nothing, cancelling removes queued reminders,
  the stale sweep, the link works once for its own user and cannot be forged, 2,000
  registrations in bounded batches continued by the next run) and the preferences case
  in `tests/integration/profile.test.ts`; browser `tests/e2e/reminders.spec.ts`.
- Browser `tests/e2e/registration.spec.ts` (two engines): sign-up → profile → MauriSup
  questions → confirmation (stored snapshot = shown list); returning participant, no
  questions, one tap; the last place taken by two people at once; Arabic at 360 px.

- Registrant list and export: `src/features/registrations/lib/registrants.test.ts` and
  `lib/spreadsheet.test.ts` (filters, columns with archived questions, cells, escaping,
  valid xlsx); `tests/integration/registrants.test.ts` (no field outside the snapshot in
  the list, CSV or xlsx; snapshot after a profile edit; refusals; one audit row with the
  count; failed audit → no file; filters, search, pagination; 5,000 rows streamed within
  time and memory bounds); browser `tests/e2e/registrants.spec.ts` (refresh, detail,
  filters, search, export and its audit row, Arabic at 360 px).

- Check-in: unit `checkin/lib/current-day.test.ts` (around midnight in two time zones,
  multi-day, override) and `decide.test.ts` (every outcome and their order);
  integration `tests/integration/checkin.test.ts` (two concurrent check-ins → one row,
  three days counted per day and in total, `client_uuid` replay, atomic audit rows,
  undo and correction, cancelled and other-event refusals, cancelling a checked-in
  registration refused, walk-in at capacity creates nothing, required questions,
  another organizer refused, search by phone and name, attendance in the list and My
  events, the "more results" flag); unit `lib/door.test.ts` (walk-in prefill, namesakes,
  Enter target); browser `tests/e2e/checkin.spec.ts` (namesakes flagged → phone search →
  validate → search emptied and focused → counted-down undo → Enter validates a single
  result → empty search fills the walk-in form → walk-in present; Arabic at 360 px).

## For later work

- The [scanner](scanning.md) shares the day and decision rules and the check-in
  service. Offline validation and synchronization are planned.
- The card page does not yet hide "Cancel" for a checked-in registration (the server
  refuses it); the card’s checked-in state is planned.
- Account deletion releases places through `cancelRegistration`.
