# Paid options

Publishing and registrations are free. Two paid options are sold **per event**, on a
quote, and paid **offline** to the agency; an administrator records the payment and
activates the option. There is no online payment anywhere in the product.

| Option      | Code          | What activation does                                                               |
| ----------- | ------------- | ---------------------------------------------------------------------------------- |
| QR and scan | `qr_scan`     | Sets `events.qr_enabled`: enables signed QR cards, scan agents and online scanning |
| Custom card | `custom_card` | Sets `events.custom_card_enabled`: unlocks the custom-card workflow                |

The custom card replaces the standard card only once an approved template is assigned to
the event. See [template workflow](cards.md#template-workflow).

## Status

| Area                                                                             | Status  |
| -------------------------------------------------------------------------------- | ------- |
| Request → quote → accept → payment with invoice number → activation, history     | Built   |
| Organizer page "Plan and options", admin queue and request page, invoice file    | Built   |
| Emails `option-quote-sent`, `option-activated`; queue in the admin daily summary | Built   |
| Scan agents and online QR scanning                                               | Built   |
| Offline scanning and custom-card templates                                       | Built   |
| Attendance reports                                                               | Planned |

## Flow and who may act

`src/features/options/lib/status.ts` is the pure state machine (unit-tested for every
action, state and actor):

```
(none) ─request─▶ requested ─quote─▶ quoted ─accept─▶ accepted ─record_payment─▶ paid ─activate─▶ active
                                 │  ▲ quote (new quote)   │                                       │
                                 │  └──────┘              │                                       └─deactivate─▶ deactivated
                                 └─decline─▶ declined
 requested | quoted | accepted | paid ─cancel─▶ cancelled
```

- Organizer: `request`, `accept` (only while the quote is valid), `decline`, `cancel`.
- Administrator: `quote` (also replaces a quote), `record_payment`, `activate`,
  `cancel` (reason required), `deactivate` (reason required).
- "Record payment" can activate in the same step (checkbox, on by default).
- A payment needs the agency's **invoice number**; the invoice file is optional. The
  database refuses `paid`/`active`/`deactivated` without an invoice number and date.
- One open request per event and option (partial unique index); after `declined`,
  `cancelled` or `deactivated` a new request can be made. Requesting again while one is
  open returns the open one.
- Quote validity is a calendar date in the agency's time zone (`Africa/Nouakchott`);
  no date means no limit. Amounts are integers in minor units with a currency code
  (`OPTIONS.currencies`, default MRU).

## Data

- `option_requests`: event, option, status, organizer note, quote (amount, currency,
  validity, note), payment (date, method, invoice number, optional private invoice
  file), activation and closing times, closing reason, requester, last handling admin.
- `option_request_events`: every status change (from, to, actor, role, note), kept
  forever. Both screens show it as the history; organizers see administrators as "the
  agency".
- `events.qr_enabled`, `events.custom_card_enabled`: written only by activation and
  deactivation. Deactivating the custom-card option also clears its assignment.

## Enforcement

- `hasOption(event, option)` (`src/features/options/lib/has-option.ts`) is the single
  check used by cards, scan agents and online scanning. A flag the caller did not read
  counts as off. See [online scanning](scanning.md).
- Service functions (`src/features/options/service.ts`) lock the event row, then the
  request row, check the state machine, and write the change, the history row, the audit
  row (`option_request.quoted|paid|activated|deactivated|cancelled`) and the outbox email
  in **one transaction**. Two administrators activating at once produce one activation.
- Actions (`actions.ts`): organizer actions require `manage` access to an event that
  belongs to an organizer, and the request must belong to that event; administrator
  actions require `requireAdmin`. After a flag change the event's public cache tags are
  refreshed.
- The invoice file is a private document: `GET /api/option-invoices/[id]` lets an
  administrator or that event's organizer open it through a five-minute signed link,
  audited as `option_invoice.viewed`. Invoice files are known to the orphan cleanup.

## Screens

- Organizer → event dashboard → **Options** (`/organizer/events/[id]/options`): current
  plan, Free vs paid in plain words, and each option's state with its next action and
  history. No price is listed (quotes only).
- Admin → **Options and invoices** (`/admin/options`): tabs To do (requested, accepted,
  paid), each step, and Closed; `/admin/options/[id]` holds the quote form, the payment
  form, activate / cancel / deactivate and the history.

## Emails and analytics

- `option-quote-sent` (amount, validity, note, how to pay, link to the options page) and
  `option-activated`, to the organizer's owner, `notice` priority.
- New requests reach administrators through the `options` queue (overview and the
  daily summary), not a separate email.
- Analytics: `option_requested`, `option_quote_accepted`, `option_activated`, with the
  option name only.

## Tests

- Unit: `lib/status.test.ts` (every transition per actor), `lib/quote.test.ts`,
  `lib/has-option.test.ts`, email render tests.
- Integration: `tests/integration/options.test.ts` (authorization, full flow, invoice
  number required, atomic activation, `hasOption` per state, concurrent activation).
- Browser: `tests/e2e/options.spec.ts` (request → quote → accept → payment and
  activation → the participant's card shows a QR; Arabic at 360 px).
