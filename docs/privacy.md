# Personal-data requests

Participants exercise their rights from **Account → My data** (`/profile/privacy`,
fr `/profil/donnees`); administrators handle requests in **Data requests**
(`/admin/data-requests`). Code lives in `src/features/privacy`.

## The table

`data_requests` (migration 0030): `user_id`, `kind` (`access` / `rectification` /
`deletion`), `status` (`open` / `in_progress` / `closed`), `channel` (`account` /
`email` / `phone`), `details`, `manual_review`, `due_at`, `closed_at`, `handled_by`,
`resolution_note`, `created_by`. One open deletion per account (partial unique index).
`due_at` = creation + `DATA_REQUEST_DUE_DAYS` (30, `src/lib/config.ts`, pending the
confirmed legal basis). Pure rules: `lib/requests.ts` (due date, overdue / due soon,
transitions), `lib/erasure.ts` (the erasure plan), `lib/download-proof.ts`.

## Fresh code

Download and deletion need a fresh one-time code sent to the account's own address:
`fresh-code.ts` uses Better Auth's `email-verification` OTP (same per-address and
per-IP budgets as sign-in; the code is used up on check).

## Download

`confirmDataDownloadAction` checks the code, records a closed `access` request with an
audit row (`data_request.downloaded`) and sets a 10-minute HMAC-signed cookie
(`hec.privacy_download`, path `/api/privacy/export`, bound to the user id). The route
`GET /api/privacy/export?format=json|html` requires the session **and** that proof. The
JSON (machine-readable) and HTML summary are streamed in batches of 200 registrations
(at most 5,000) and never stored: profile, interests, preferences, push devices, the
person's requests, and each registration with its snapshot, answers (question labels),
consent version/date and attendance.

## Deletion

`requestAccountDeletion` (service.ts), in one transaction:

- If the account owns an organizer with events not over (draft, submitted or
  published), the request is created with `manual_review` and **nothing else
  happens**: an administrator settles the events with the person first.
- Otherwise the account is **deactivated**: sessions deleted and `sessions_revoked_at`
  set, push devices revoked, registrations of events not over (and not checked in)
  cancelled through `cancelRegistration` (places released, reminders dropped, no
  per-event email). A Better Auth `session.create.before` hook refuses new sessions
  while a non-flagged deletion request is open (`ACCOUNT_DEACTIVATED`). The browser is
  signed out and sent to the public confirmation page `/account-deleted`.

Both send `data-request-received`.

## Erasure

`executeErasure` (erasure.ts) runs when an administrator closes a deletion request, or
from the daily cron step `data-request-erasure` at `due_at` (flagged requests are never
erased automatically). It sends `account-deleted` directly (never stored in the outbox)
while the address still exists, then in **one transaction** applies
`planAccountErasure`:

- user row kept as a tombstone: name/names/phone/birth date/city/image removed, email
  `deleted-<id>@erased.invalid`;
- sessions, auth accounts, codes, interests, notifications, push data, notification
  preferences and outbox rows to the address deleted;
- remaining upcoming registrations cancelled; **every** snapshot of the person loses
  first/last name, email, phone and birth date (the city stays for the organizer's
  breakdown); counts, check-ins and audit references stay as ids;
- scan-agent invitations, the person's own contact details on organizers they owned and
  on their support requests replaced or cleared; request `details` cleared;
- the request closed and audited (`data_request.closed`, `account.erased`, ids only).

It is idempotent (a closed request returns `already_closed`). Organizers see erased
registrants as "Anonymised participant" in the list and exports.

## Administration

The queue lists requests by time left, late ones first: each row says how many days are
left or late (red when late, orange within 5 days), the due date, how and when the
request arrived, and a **Décision manuelle** badge when an administrator must decide.
A summary line counts the requests to handle, late, due within 5 days and awaiting a
manual decision; the status and kind filters carry counts, and the queue can be
searched by email. Closed requests read most recently closed first, with whether they
met the deadline. The sidebar count turns orange when a request is due soon or late. An
administrator records a request received by email or phone from the
**Enregistrer une demande** sheet in the page header. A second open request of the same
kind for the same account is refused (`DATA_REQUEST_EXISTS`) until the administrator
confirms it (`another`). The
detail page shows the person's own data and counts; **each opening writes
`data_request.data_viewed`**. Actions: take on (open → in progress), close with a
required note (access/correction: `data-request-closed` email to the person;
deletion: runs the erasure). For an open correction, the person's registrations are
listed with the shared fields; a correction rewrites one field of a snapshot
(validated per field, audited as `data_request.snapshot_corrected` with the field name
only) and emails the event's organizer `registrant-data-corrected` (no participant
data). Admin queues `dataRequests` and `dataRequestsDue` feed the overview and the
daily summary (the reminder for requests due within 5 days).

## Privacy policy

`/privacy` now explains the rights and links to My data; the text is marked as a draft
for legal review.

## Launch and analytics

The privacy policy and terms remain labeled placeholders while the owner supplies
approved legal text. Publication of both approved texts is a launch blocker. The
registration consent records the privacy policy version.

PostHog uses a fresh anonymous identifier for each document in memory. It respects
Do Not Track, omits cookies and local storage, and sends only properties in the
event catalogue. The current decision is cookieless capture without a consent banner.
Persistent analytics requires a new legal and product decision.
