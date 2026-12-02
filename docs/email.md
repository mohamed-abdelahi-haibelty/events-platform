# Email

Status: **Built**: the infrastructure, the sign-in code, the organizer and moderation
notices, the registration card and cancellation emails, and event reminders. Each
feature adds its own template.

Email is sent through [Resend](https://resend.com) and written with
[React Email](https://react.email). Sending never blocks or fails a user's action, stays
within the free plan's daily cap, and keeps verification codes ahead of everything else.
Email is never the only path: anything we email (a card, for example) is also shown in
the app.

## Three ways an email leaves

| Path                         | Used for                 | When it is sent                                                  |
| ---------------------------- | ------------------------ | ---------------------------------------------------------------- |
| `sendNow()`                  | Verification codes only  | Immediately, in the request                                      |
| `enqueue()` + `kickOutbox()` | Everything else          | Right after the response (5 rows, newest first), budget allowing |
| Daily cron                   | Whatever is still queued | Once a day (`/api/cron/daily`), budget allowing                  |

```ts
// Verification code (sign-in): immediate, counted against the budget.
const result = await sendNow("verification-code", email, { code, expiresInMinutes: 10 }, locale);
// result.status: "sent" | "suppressed" | "budget_exhausted" | "failed"
// "budget_exhausted" → answer EMAIL_DELAYED; never throw.

// Any other email: inside the transaction of the action that causes it.
await withTransaction(async (tx) => {
  // …the registration itself…
  // "registration-card" is an example: feature templates are added with their features.
  await enqueue(tx, "registration-card", email, payload, {
    locale,
    priority: "card", // "card" | "notice" | "reminder"
    dedupeKey: `card:${registrationId}`, // one email per purpose per person
    sendAfter, // optional, e.g. a reminder date
  });
});
kickOutbox(); // after the transaction: sends a few queued rows after the response
```

- `enqueue` writes to `email_outbox` with the caller's transaction: if the action rolls
  back, no email exists. A repeated `dedupeKey` is ignored (`{ queued: false }`).
- The payload is validated against the template's Zod schema when enqueued and again
  when rendered.
- `kickOutbox()` uses `after()`; it never delays or fails the response. It sends up to
  `EMAIL.kickBatchSize` (5) rows: first those queued in the last `EMAIL.kickFreshSeconds`
  (60 s, so the email the visitor just caused), by priority, then the oldest backlog with
  the slots left (`drainOutbox({ freshSince })`). Without this a new card waited behind
  any backlog; staging, which has no cron, never cleared one.

Code lives in `src/lib/email/`:

| File                    | Role                                                                   |
| ----------------------- | ---------------------------------------------------------------------- |
| `provider.ts`           | Resend REST call (timeout, typed result), transport choice, allow-list |
| `transport.ts`          | The transport for the current environment                              |
| `test-mailbox.ts`       | Transport that stores email in `test_mailbox` (not production)         |
| `budget.ts`, `retry.ts` | Pure rules: daily budget and code reserve; retry schedule              |
| `usage.ts`              | Daily counter in `email_daily_usage` (conditional update)              |
| `send-now.ts`           | `sendNow` for codes                                                    |
| `outbox.ts`             | `enqueue` and `drainOutbox`                                            |
| `kick.ts`               | `kickOutbox` (after-response sending)                                  |
| `maintenance.ts`        | Purge and the admin numbers (`getEmailStats`)                          |
| `templates/`            | Layout, templates, registry and `renderEmail`                          |

## Daily budget and priority

Resend's free plan allows 100 emails a day (quota resets at midnight UTC). The counter
in `email_daily_usage` is keyed by UTC date and only ever raised by one conditional
statement, so the limit holds under any concurrency.

- The limit is `EMAIL_DAILY_LIMIT`, or 100 when unset (`EMAIL.defaultDailyLimit`).
- 30 sends a day are reserved for verification codes (`EMAIL.codeReserve`): queued email
  stops at 70, codes may continue to 100. Codes are never queued behind anything.
- Queued email goes out by priority: cards (1), then workflow notices (2), then
  reminders (3); within a priority, oldest first (`EMAIL_PRIORITY`).
- A send the provider certainly refused is given back to the budget. After a timeout it
  is kept, because the provider may have sent it.
- Suppressed (preview) email does not use the budget.

When the queue is delayed two days running, the plan is to move to Resend Pro; usage is
visible through `getEmailStats()` (sent today, queued, age of the oldest queued email),
which the admin dashboard will show.

## Draining, retries and failures

`drainOutbox({ limit })` sends due rows (`status = 'queued'`, `send_after <= now`):

1. Works out how many queued sends today's budget still allows (minus the reserve).
2. Claims that many rows, highest priority first, with `FOR UPDATE SKIP LOCKED`, and
   moves their `send_after` five minutes ahead (a lease) while incrementing `attempts`.
   Concurrent drains therefore pick different rows and never send one twice. If a
   process dies mid-send, the row reappears after the lease; the provider's
   idempotency key (`outbox-<id>`) prevents a second delivery.
3. Renders each row in its locale and sends it.
4. Settles each row: `sent`, retried later, or `failed`.

| Outcome                                               | Kind      | What happens                                 |
| ----------------------------------------------------- | --------- | -------------------------------------------- |
| Timeout, network error, 5xx, 429 (rate or quota)      | retryable | Queued again after 1 min, 5 min, 30 min, 2 h |
| 401 or a key problem (missing, restricted, suspended) | retryable | Same: a configuration problem is fixable     |
| Missing `RESEND_API_KEY` / `EMAIL_FROM`               | retryable | Same (`not_configured`)                      |
| Other 4xx (refused address, test-sender restriction)  | permanent | `failed` at once                             |
| Unknown template or invalid payload                   | permanent | `failed` at once                             |
| Fifth failed attempt                                  | —         | `failed`                                     |

`last_error` stores a short reason code only (`timeout`, `http_503_service_unavailable`),
never provider text, which can echo the recipient. A provider outage never throws into
the caller; the rows simply stay queued.

## Environments and transports

| `APP_ENV` / mode      | Transport    | Recipients                                      |
| --------------------- | ------------ | ----------------------------------------------- |
| `development`, `test` | Test mailbox | Anyone (nothing leaves the database)            |
| `E2E_TEST_MODE=true`  | Test mailbox | Anyone                                          |
| `preview`             | Resend       | Only `EMAIL_ALLOWLIST`; others are `suppressed` |
| `production`          | Resend       | Anyone                                          |

The **test mailbox** is the `test_mailbox` table (`src/db/test-support/test-mailbox.ts`):
recipient, template, subject, plain text and payload. End-to-end tests read sign-in
codes from it. It exists only outside production: it is not part of `src/db/schema/`, so
Drizzle migrations never create it. `pnpm db:migrate` creates it when `APP_ENV` is
`development`, `test` or `preview`, and the integration test setup creates it in each
disposable database. To read a code locally, open `pnpm db:studio` (or query
`test_mailbox` ordered by `created_at desc`).

## Templates

Templates live in `src/lib/email/templates/` and are table-based React Email components,
for compatibility with Gmail, Outlook and Apple Mail. The shared `EmailLayout` provides
the logo row and centred footer; each content pattern supplies its coloured tiles.

- **Locales and direction:** `<html>` and `<body>` both carry `lang` and `dir` (React
  Email's `Body` defaults to `ltr`/`en`, so it must be set). Arabic reads right to left;
  codes and other data stay left to right with Western digits. The code has both
  `dir="ltr"` and inline direction styling. Its groups use a nonbreaking space so they
  remain in one numeric run even if a client removes direction markup. Arabic subjects
  isolate the grouped code with Unicode LRI/PDI, as in the reference. Plain text starts
  with ordinary spaced digits; copying the visible code introduces no hidden controls.
- **Text:** every string comes from the `email.*` namespace of the catalogues, read with
  `createTranslator` and a literal namespace so `pnpm i18n:check` sees the keys.
- **Plain text:** `renderEmail` produces the plain-text alternative from the HTML.
- **Colours:** email clients cannot read CSS variables, so `templates/theme.ts` holds the
  token values; `theme.test.ts` fails if they drift from `src/app/globals.css`.
- **Images:** the logo, celebrating mascot and security/alert icons are PNGs under
  `public/email/`, with absolute URLs on the app domain. The code and security text
  remain readable with images blocked. Mailbox spam filtering can suppress external
  images even when their public URLs return valid PNGs; this is separate from delivery
  confirmation. Registration QR images are embedded through a private token-bound PNG URL.

Templates in use: `verification-code` (sent immediately);
`organizer-application-received`, `organizer-approved` (link to the workspace) and
`organizer-rejected` (the administrator's reason and a link to correct the application),
queued with `notice` priority in the applicant's saved language; `admin-daily-summary`
(waiting items per queue, each linking to its console page, including new support
requests and due support follow-ups); `support-request-received` (the organizer's
confirmation) and `support-request-updated` (the agency's public note), both linking to
the organizer's Support page; `data-request-received`, `data-request-closed` (with the
team's note) and `account-deleted` (sent directly, never queued, before the address is
erased) to the person, and `registrant-data-corrected` to an organizer (no participant
data); `registration-card`
(email-safe card HTML with frozen participant names, both logos when available, an
inline PNG QR when enabled, card/calendar links and a link to the signed-in cancel page), queued with `card` priority and dedupe key `card:<registrationId>` in the
registration transaction. Old confirmation-only payloads remain renderable. Arabic
uses RTL tables and intact names; the reference stays LTR. The QR route rechecks the
registration and option before serving. `registration-cancelled` (event, date, venue,
cancellation date, a way back to the event page) is queued with `notice` priority and
dedupe key `cancelled:<registrationId>` in the cancel transaction. `event-cancelled`
(one per confirmed registrant, dedupe key `event-cancelled:<registrationId>`) uses the
lowest priority, `bulk`: `notifyEventCancelled` queues the first
`EVENT_CANCELLATION.requestBatch` (200) in the cancelling transaction and the daily step
`event-cancelled-notices` queues the rest (`cronBatch` 1000 per run) until the event's
end; the outbox sends them as the daily budget allows, across days if needed.
`reminder` (D-3 or D-1: event, full date, time, venue with a maps link, card button,
add-to-calendar and a one-click "turn off reminders" link) is queued by the daily step
`reminders` with `reminder` priority and dedupe key `reminder:<d3|d1>:<registrationId>`;
it states the date rather than "tomorrow" because a busy outbox may deliver it later (see
[registrations](registrations.md#reminders-built)). `option-quote-sent` (amount,
validity, note, how to pay offline) and `option-activated` go to the organizer's owner
with `notice` priority; a new quote has its own dedupe key, so a replaced quote is sent
again (see [paid options](options.md)).

### Adding a template

1. Create `templates/<name>.tsx` with `defineTemplate({ payloadSchema, build })`: a Zod
   schema for the payload and a `build` returning `{ subject, element }`, the element
   wrapped in `EmailLayout`.
2. Register it in `EMAIL_TEMPLATES` (`templates/index.ts`).
3. Add `email.<name>.*` keys to `fr.json`, `ar.json` and `en.json`.
4. Add a render test in French, Arabic and English.
5. Enqueue it from the feature's action with a dedupe key and the right priority.

## Daily cron

`GET /api/cron/daily` (`src/app/api/cron/daily/route.ts`) is scheduled once a day at
08:00 UTC in `vercel.json` (Hobby runs it within that hour; cron runs on production
deployments only). Vercel sends `Authorization: Bearer <CRON_SECRET>`; anything else
gets 401 `UNAUTHENTICATED`, and without a configured secret every call is refused.

The job runs the steps in `src/lib/cron/daily.ts` in order:

| Step                            | Does                                                                                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `organizer-documents-retention` | Deletes documents of organizers rejected more than 90 days ago (see [admin](admin.md#private-documents))                                        |
| `admin-summary`                 | Queues the daily admin email and web push when a queue has work (see [admin](admin.md#queues-and-the-daily-summary))                            |
| `event-cancelled-notices`       | Queues the `event-cancelled` emails the cancelling request did not reach                                                                        |
| `reminders`                     | Drops reminders that no longer apply, then queues due D-3/D-1 reminders (see [registrations](registrations.md#reminders-built))                 |
| `report-ready`                  | Queues one `report-ready` email per event the day after it ends (see [reports](reports.md#report-ready-email))                                  |
| `sponsor-inquiries-retention`   | Deletes sponsor inquiries of events that ended more than 12 months ago (see [sponsor inquiries](sponsors.md#retention))                         |
| `email-outbox`                  | `drainOutbox({ limit: 100 })`                                                                                                                   |
| `email-purge`                   | Deletes finished outbox rows and usage days older than 30 days, used email links past expiry, and test mail older than 2 days (bounded batches) |

Each step is isolated: a failing step is reported to Sentry and the next still runs; the
response is 500 if any step failed. One `cron_run_completed` log line summarises the run
(steps, counts, durations; never addresses). To add a step, append `{ name, run }` to
`DAILY_STEPS`; it must be bounded and return counts only.

Calling it by hand (for example against a preview):

```sh
curl -H "Authorization: Bearer $CRON_SECRET" https://<deployment>/api/cron/daily
```

## Privacy

- Logs and Sentry never receive a recipient, a code or an email body: log lines carry
  the outbox id, template and reason code; the logger also redacts keys such as `email`.
  An integration test asserts this.
- Emails contain only what the recipient already knows about themselves.
- Outbox rows (which hold the address and payload) are purged 30 days after they are
  finished. Verification codes are never stored in the outbox.

## Configuration

| Variable            | Where                      | Purpose                                                   |
| ------------------- | -------------------------- | --------------------------------------------------------- |
| `RESEND_API_KEY`    | Vercel preview, production | Send-only key, a different one per environment            |
| `EMAIL_FROM`        | Vercel preview, production | Sender address, `noreply@events.mr` (name ignored)        |
| `EMAIL_ALLOWLIST`   | Vercel preview             | Comma-separated addresses preview may email               |
| `EMAIL_DAILY_LIMIT` | optional                   | Overrides the 100/day default (for example on Resend Pro) |
| `CRON_SECRET`       | Vercel preview, production | Authorises `/api/cron/daily`; at least 16 characters      |

Locally, leave `RESEND_API_KEY` empty: development uses the test mailbox. The
full-access `RESEND_MANAGEMENT_KEY` (account administration: keys, domains) stays only
in the owner's ignored `.env.local` and is never set on Vercel.

### Resend account and sender domain

The account is on the free plan. The sender domain `events.mr` is verified in Resend
(region `eu-west-1`, Ireland), and production and preview send as
`"Events.mr" <noreply@events.mr>`: the address comes from `EMAIL_FROM`, the display name
always from `APP_NAME` (`formatSender` in `src/lib/email/provider.ts`), so a display name
left in the variable is ignored. Preview still emails only its allow-list. The
records Resend needs live in Cloudflare (see [deployment](deployment.md#domain-and-dns)):

| Type  | Name                          | Value                                                          |
| ----- | ----------------------------- | -------------------------------------------------------------- |
| MX    | `send.events.mr`              | `feedback-smtp.eu-west-1.amazonses.com` (priority 10)          |
| TXT   | `send.events.mr` (SPF)        | `v=spf1 include:amazonses.com ~all`                            |
| CNAME | `rsend.events.mr`             | Return path given by Resend                                    |
| TXT   | `resend._domainkey.events.mr` | DKIM public key generated by Resend for the domain             |
| TXT   | `_dmarc.events.mr` (DMARC)    | `v=DMARC1; p=none;` to start, tightened once reports are clean |

Resend's test sender `onboarding@resend.dev` delivers only to the account owner; it is
no longer used.

## Authentication integration

The email-code actions now call `sendNow` directly. Failed or exhausted delivery maps
to `EMAIL_DELAYED`; new and existing addresses share the same response. Only an isolated
non-production `E2E_TEST_MODE=1` preview bypasses the recipient allowlist, and its
transport writes to the mailbox instead of sending mail. The daily cron also performs
bounded authentication-code and rate-limit retention cleanup. See
[authentication](authentication.md).

## Layout and content patterns

The shared layout is a 600 px table shell with 560 px content, inline colours, light
colour-scheme metadata, localized direction on its tables and system font fallbacks.
Rounded corners may appear square in Outlook. Header/footer images are PNGs with
absolute URLs; all essential information remains text when images are blocked.

`templates/patterns.tsx` exports `CodeContent`, `CardReminderContent`,
`GoodNewsContent`, `ActionRequiredContent` and `BadNewsContent`. Each takes translated
`title`, `intro`, optional `label` and child content, plus the email chrome. Use
`EmailAction` for a table-based action (`variant="primary"` or `"secondary"`). Feature templates supply their own reason
for delivery; future emails are not registered or sent until their feature is built.

The sign-in subject begins with the grouped code. The lime hero includes a white code
panel, followed by the sky security note and a footer explaining the request, with
account, reminder, privacy and language links. `sendNow` supplies a UTC request time
and recipient for rendering only: the email shows a masked address and computed expiry.
The original payload remains unchanged. Plain text starts with the code. Integration
tests verify subjects and text in the mailbox in French, Arabic and English.

Browser previews prove HTML layout only. Gmail, Outlook and Apple Mail (light and dark)
require reviewing received messages; those checks remain pending until recorded.
The browser regression removes direction markup and checks the digits' physical order
in Chromium and WebKit. Public-image availability and mailbox image blocking are
separate checks: enable external-image display before comparing the complete design.

The `account-suspended` notice is queued inside the suspension transaction and sent
in the account's saved language. The configured `AGENCY_CONTACT_EMAIL` supplies the
contact link and reply address. The fallback is the agency’s public contact form in
[French](https://www.hamed-events.com/contact) or [English](https://www.hamed-events.com/en/contact).
