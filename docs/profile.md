# Profiles, interests and preferences

Status: **Built** in French, Arabic and English. Sign-in sends a new or incomplete
account to `/[locale]/welcome` (French: `/fr/bienvenue`). Profile completion is the
first step; optional interests are the second. Finishing or skipping returns to the
original local destination, including its query string. Unsafe return URLs and paths
back into onboarding fall back to the profile page.

## Profile

`/fr/profil`, `/ar/profile` and `/en/profile` capture first name, last name, birth
date, phone and city; the verified account email is displayed read-only. Names accept
letters and combining marks in any script, with spaces, apostrophes and hyphens,
and have a trimmed length of 1–80. Birth dates must be real ISO dates and represent
an age from 13 through 120. Phone numbers use `libphonenumber-js/min` 1.12.31,
default country Mauritania (+222), strict whole-input parsing and E.164 storage.
Local eight-digit numbers, `00222`, `+222` and spaces are supported. Extensions,
invalid numbers and surrounding free text are rejected. Phones remain unverified.
Phone, date, email and code controls keep left-to-right order in Arabic.

`src/features/profile/schemas.ts` is shared by the forms and Server Actions. The
forms associate errors with controls, focus the first invalid field, retain entered
values on failure and confirm saves in place. The profile page explains that edits
apply to future registrations only. No registration snapshot is read or rewritten.

Email changes are separate: request a fresh code for the new address, then confirm
it. Better Auth binds the code to the current account and new address, hashes it,
expires it after ten minutes, limits guesses and consumes it once. The normal email
and IP budgets apply even with a session; confirmation has the verification IP limit.
An occupied address gets the same request response and cannot replace another account.
Raw authentication POST endpoints remain closed. The shared code field preserves
native editing and grouped-code paste; entry never submits automatically.

## Interests and preferences

- `/fr/profil/interets`, `/ar/profile/interests`, `/en/profile/interests`: optional
  domain chips. Saving replaces the set in one transaction, including an empty set.
  A lock on the user row serializes simultaneous replacements. Only active, unmerged
  domains may be selected. Interests are read only for the authenticated account;
  no public, organizer or sponsor response includes them.
- `/[locale]/profile/preferences` (French: `/fr/profil/preferences`): preferred language
  and email reminders, enabled by default. A language save updates the account and
  locale cookie, then opens preferences in that language. Changing a viewing language
  through the ordinary switcher does not overwrite the email preference.

Sign-up records the initial viewing language. Profile edits always keep the saved
preference, including before completion. Authentication emails use the stored
language; email-change codes also use it. Future email-producing features must read
this preference and `remindersEnabled` when selecting recipients. Turning reminders off
(here or with the reminder email's one-click link) also deletes the user's reminders not
sent yet (see [registrations](registrations.md#reminders-built)).

## Storage and authorization

Migration `0006_mixed_post.sql` adds nullable profile fields, completion time,
`locale` (French default), `reminders_enabled` (true default), and `user_interests`.
All additions are compatible with existing accounts. Better Auth additional fields
are server-owned (`input: false`) and regenerated through `pnpm db:auth-generate`.
Its generated dates use the library's UTC timestamp convention; birth dates remain
ISO calendar strings. The generated city reference is indexed text and is validated
against the active cities in the mutation transaction. It has no database foreign
key, because taxonomy IDs use UUID columns and the generator emits text here. Taxonomy
merge operations must repoint this reference in the same transaction as the merge.
Interests have a composite primary key and user/domain foreign keys.

Every private query and action calls `requireUser` itself. Client-supplied account
IDs, email, roles and completion timestamps cannot alter the profile mutation target.
Per-user reads have no shared cache, and account/onboarding responses are private and
no-store. Public pages retain their existing caching behavior. Cached taxonomy is
public reference data only. Actions use the shared safe-action result/error pipeline.
Profile edits, preferences and interests do not require an audit entry.

`requireCompletedProfile(next, locale)` in `src/features/profile/queries.ts` is the
registration entry guard: call it when implementing registration. It redirects an
incomplete participant to onboarding and preserves the intended destination. Event
registration is still planned; no registration endpoint exists yet.

Analytics records `profile_completed` once on first completion with no properties,
and `interests_saved` with a bounded count only. Neither event includes domains or
personal fields. Both respect DNT and the existing telemetry environment settings.

## Verification

`schemas.test.ts` exercises phone normalization, invalid phones, names, real dates
and exact age boundaries. `tests/integration/profile.test.ts` exercises caller-only
reads/writes, invalid taxonomy, complete/empty/duplicate interest sets, concurrent
replacement, rollback after an insertion failure and preferences. Authentication
integration tests cover email-change proof and saved email language. Form component
tests cover errors, focus, retained values and input direction. Browser journeys cover
sign-up → both onboarding steps → account edits, optional interests, preferences,
email changes, accessibility and layout at 360 and 1280 px in French and Arabic.

Use synthetic fixtures and the isolated test mailbox for browser tests. No new
provider, environment variable or paid resource is required.

## Screen examples

Synthetic accounts only; verification fields are empty in email-code captures.

| View                          | French 360 px                                          | Arabic 360 px                                          | French 1280 px                                          | Arabic 1280 px                                          |
| ----------------------------- | ------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------- |
| Profile onboarding            | [View](images/profile/fr-360-onboarding.png)           | [View](images/profile/ar-360-onboarding.png)           | [View](images/profile/fr-1280-onboarding.png)           | [View](images/profile/ar-1280-onboarding.png)           |
| Optional interests onboarding | [View](images/profile/fr-360-onboarding-interests.png) | [View](images/profile/ar-360-onboarding-interests.png) | [View](images/profile/fr-1280-onboarding-interests.png) | [View](images/profile/ar-1280-onboarding-interests.png) |
| Edit profile                  | [View](images/profile/fr-360-profile.png)              | [View](images/profile/ar-360-profile.png)              | [View](images/profile/fr-1280-profile.png)              | [View](images/profile/ar-1280-profile.png)              |
| Edit interests                | [View](images/profile/fr-360-interests.png)            | [View](images/profile/ar-360-interests.png)            | [View](images/profile/fr-1280-interests.png)            | [View](images/profile/ar-1280-interests.png)            |
| Preferences                   | [View](images/profile/fr-360-preferences.png)          | [View](images/profile/ar-360-preferences.png)          | [View](images/profile/fr-1280-preferences.png)          | [View](images/profile/ar-1280-preferences.png)          |

Email change proof: [French](images/profile/fr-360-email-code.png), [Arabic](images/profile/ar-360-email-code.png).
