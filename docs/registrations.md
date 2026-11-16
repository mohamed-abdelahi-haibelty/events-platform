# Registrations

Registering for an event and cancelling: correct under any concurrency, idempotent and
consent-aware. **Built**: the table, the rules, the services, the two Server Actions and
the registration screen. **Planned**: the card (until then "View my card" opens the
registrations page), "My events", cancelling from the screens and walk-ins.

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
7. Queue the confirmation email (`registration-card`, priority `card`, dedupe key
   `card:<registrationId>`) in the same transaction.

Refusals throw `AppError` with their code and write nothing; any failure rolls back the
counter too. A unique violation on the confirmed index (not reachable while the lock is
taken, kept as the database's guarantee) is answered with the existing registration.
The client sends `{ eventId, answers, consent: { policyVersion, fields } }`
(`registerSchema`); a policy version other than `PRIVACY_POLICY_VERSION` is invalid
input. Answers use the same shape as the questions' form (`QuestionFields`): a multiple
choice may arrive comma-joined.

## Cancelling (Built)

`cancelRegistration(db, { userId, registrationId, now })`: the participant's own
registration only (`NOT_FOUND` otherwise). It locks the event, moves `confirmed` →
`cancelled` with `cancelled_at`, and releases one place with a guarded decrement
(`registered_count > 0`). Cancelling again changes nothing (`cancelled: false`); after
the event's end it is refused (`INVALID_TRANSITION`). Tokens are not rotated: a cancelled
registration's card and QR code stop working because whatever reads a token (card,
scanner) accepts only a confirmed registration. Registering again afterwards creates a new registration with new tokens.

## Server Actions (Built)

In `src/features/registrations/actions.ts`, both guarded by `requireUser`:

- `registerAction(input, locale)` → `{ registrationId, created, emailDelayed }`. Limited
  to `REGISTRATION.attemptsPerHour` attempts per user (repeats included). A new
  registration sends its email right after the response (`kickOutbox`); `emailDelayed`
  is true when today's budget for queued email is spent (`isQueuedEmailDelayed`), so the
  screen says the card is already available.
- `cancelRegistrationAction({ registrationId }, locale)` → `{ cancelled }`.

After a change, `refreshRegisteredCount` expires the public count (`event-count:<id>`)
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
| Registered earlier                                                   | Redirect to the card (the registrations page until the card exists)                      |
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
  invite on WhatsApp, and the delayed-email note when `emailDelayed`.
- `EVENT_FULL`, `REGISTRATION_CLOSED`, `REGISTRATION_NOT_OPEN`, `EVENT_CANCELLED`,
  `NOT_FOUND`: the translated message and a way back to the event.
- `CONFLICT`, or `VALIDATION_FAILED` without field errors (the questions changed):
  the page is refreshed, so the new questions and list appear; inputs of questions that
  remain keep their answers; the policy must be accepted again.
- `PROFILE_INCOMPLETE` / `UNAUTHENTICATED`: refresh (profile step or sign-in).
- No connection: a warning that registering needs a connection, the answers kept, the
  button becomes "Try again". Nothing is queued.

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

## Tests

- Unit: `snapshot.test.ts`, `eligibility.test.ts`, `card-token.test.ts`.
- Integration `tests/integration/registrations.test.ts`: 50 people for 10 places,
  10 parallel submits by one person, the last place submitted repeatedly, no capacity,
  every refusal, consent conflicts, a forced failure after the counter update, profile
  edits after registering, cancelling (also in parallel), registering again and a
  randomised burst of cancels and registrations at full capacity (the count always
  equals the confirmed rows and never exceeds the capacity).
- Integration `tests/integration/registration-actions.test.ts`: the actions, the rate
  limit, the count refresh throttle, analytics and `emailDelayed`.
- Unit `screen.test.ts`, `places-left.test.ts`; component
  `components/registration-form.test.tsx` (exact consent list, button disabled until
  accepted, CONFLICT keeps still-valid answers, refusals, offline retry, confirmation
  kept after the re-render).
- Browser `tests/e2e/registration.spec.ts` (two engines): sign-up → profile → MauriSup
  questions → confirmation (stored snapshot = shown list); returning participant, no
  questions, one tap; the last place taken by two people at once; Arabic at 360 px.

## For later work

- Walk-ins must take the event lock and the same conditional counter update.
- Once check-ins exist, cancelling must be refused for a checked-in registration.
- Account deletion releases places through `cancelRegistration`.
