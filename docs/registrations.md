# Registrations

The server side of registering for an event and cancelling: correct under any
concurrency, idempotent and consent-aware. **Built**: the table, the rules, the services
and the two Server Actions. **Planned**: the registration screens, the card, "My events"
and walk-ins, which use what is described here.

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

- `registerAction(input, locale)` → `{ registrationId, created }`. Limited to
  `REGISTRATION.attemptsPerHour` attempts per user (repeats included). A new
  registration sends its email right after the response (`kickOutbox`).
- `cancelRegistrationAction({ registrationId }, locale)` → `{ cancelled }`.

After a change, `refreshRegisteredCount` expires the public count (`event-count:<id>`)
at most once per `REGISTRATION.countRefreshSeconds` per event: the throttle is a slot in
`rate_limits`, shared by all instances; between refreshes the count's `minutes` cache
lifetime bounds how stale it is.

Server analytics: `registration_completed`, `registration_failed` (the refusal code only)
and `registration_cancelled`. No event id, answer or personal field is sent.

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

## For later work

- Walk-ins must take the event lock and the same conditional counter update.
- Once check-ins exist, cancelling must be refused for a checked-in registration.
- Account deletion releases places through `cancelRegistration`.
