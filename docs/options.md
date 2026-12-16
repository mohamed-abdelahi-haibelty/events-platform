# Paid options

Publishing and registrations are free. Two paid options are sold **per event**. The
organizer asks in **one tap** ("I'm interested"); the agency calls back, agrees the
price for that event and is paid **offline**; an administrator then activates the option,
recording the deal (amount, payment, invoice) when there is one. There is no price list,
no quote in the app and no online payment anywhere in the product.

| Option      | Code          | What activation does                                                               |
| ----------- | ------------- | ---------------------------------------------------------------------------------- |
| QR and scan | `qr_scan`     | Sets `events.qr_enabled`: enables signed QR cards, scan agents and online scanning |
| Custom card | `custom_card` | Sets `events.custom_card_enabled`: unlocks the custom-card workflow                |

The custom card replaces the standard card only once an approved template is assigned to
the event. See [template workflow](cards.md#template-workflow).

## Status

| Area                                                                                  | Status |
| ------------------------------------------------------------------------------------- | ------ |
| One-tap request (one option or both) → agency call → activation with optional deal    | Built  |
| Organizer options page, "My options" page, option chips in the event list, nav pill   | Built  |
| Instant email `option-requested` and push to administrators; `option-activated` email | Built  |
| Admin call queue (oldest first, search, call log, follow-ups) and request page        | Built  |
| Deal completed or corrected after activation                                          | Built  |
| Scan agents, online and offline scanning, custom-card templates, attendance report    | Built  |
| Offers on every event screen, after the first share, and QR option reminders          | Built  |

## Flow and who may act

`src/features/options/lib/status.ts` is the pure state machine (unit-tested for every
action, state and actor):

```
(none) ─request─▶ requested ─activate─▶ active ─deactivate─▶ deactivated
                      └─cancel─▶ cancelled
```

- Organizer: `request`, `cancel`. Administrator: `activate`, `cancel` ("close without a
  deal", reason required), `deactivate` (reason required).
- `quoted`, `accepted` and `paid` remain in the enum for requests made while quotes were
  sent in the app (before 2026-12-14). They count as pending (`PENDING_OPTION_STATUSES`):
  an administrator activates or closes them like `requested`.
- `optionStage(flag, latestStatus)` is what organizer screens show: `active` when the
  event flag is on (whatever the request history), `pending` while the agency is on a
  request, otherwise `available`.
- One open request per event and option (partial unique index); after `cancelled`,
  `declined` or `deactivated` a new request can be made. Requesting again while one is
  open, or for an option already active, changes nothing.
- The number the agency calls (`callback_phone`, E.164) is the one typed with the
  request, else the organization's contact number, else the owner's account number. The
  one-tap button asks for a number only when none is known.
- An administrator notes each call (`logOptionCall`); one call covers every pending option
  of the event. A call replaces the planned follow-up, a plain note leaves it. The deal of
  an active option can be completed or corrected (`updateOptionDeal`).
- An agreed amount is stored in minor units with a currency (`OPTIONS.currencies`,
  default MRU). `parseAmount` reads "15 000", "15.000", "15,000.50" and "15 000 MRU"; a
  currency typed with the amount wins over the select. A payment date is never in the
  future. Known payment methods are stored as codes (`OPTIONS.paymentMethods`). A recorded invoice number is never blank (database check).

## Data

- `option_requests`: event, option, status, organizer note, callback number, the deal
  when recorded (amount and currency, payment date and method, invoice number, optional
  private invoice file), activation and closing times, closing reason, requester, last
  handling admin. Quote validity and note remain for older requests.
- `option_request_events`: every status change (from, to, actor, role, note), kept
  forever. Both screens show it as the history; organizers see administrators as "the
  agency".
- `option_request_calls`: the agency's calls about a waiting request (author, outcome
  `no_answer | call_back | awaiting_payment | note`, private note, day to call again).
  Kept apart from the history because organizers read the history and never see this. The
  latest call and the follow-up are also on `option_requests` (`last_call_at`,
  `last_call_outcome`, `follow_up_on`) so the queue is ordered without reading the log.
- `events.qr_enabled`, `events.custom_card_enabled`: written only by activation and
  deactivation. Deactivating the custom-card option also clears its assignment.

## Enforcement

- `hasOption(event, option)` (`src/features/options/lib/has-option.ts`) is the single
  check used by cards, scan agents and online scanning. A flag the caller did not read
  counts as off. See [online scanning](scanning.md).
- Service functions (`src/features/options/service.ts`) lock the event row, then the
  request row, check the state machine, and write the change, the history row, the audit
  row (`option_request.activated|deactivated|cancelled|contacted|deal_updated`; older rows also have
  `quoted|paid`) and the outbox email
  in **one transaction**. Two administrators activating at once produce one activation.
- Actions (`actions.ts`): organizer actions require `manage` access to an event that
  belongs to an organizer, and the request must belong to that event; administrator
  actions require `requireAdmin`. After a flag change the event's public cache tags are
  refreshed.
- The invoice file is a private document: `GET /api/option-invoices/[id]` lets an
  administrator or that event's organizer open it through a five-minute signed link,
  audited as `option_invoice.viewed`. Invoice files are known to the orphan cleanup.

## Screens

- Organizer → event → **Options** (`/organizer/events/[id]/options`): each option sold by
  what it does (a picture of the card, outcomes for participants and sponsors), its stage
  pill, and by stage: the one-tap request ("I'm interested", plus "I want both" while both
  are available); where the request stands (received → the agency calls → active) with the
  number the agency will call and "Cancel the request"; once active, the next task (invite
  scan agents, open the scanner, create the card). Then how it works in three steps, what
  stays free, the comparison folded away, and a link to write to the agency.
- Organizer → **My options** (`/organizer/options`, sidebar and the phone event list):
  what each option is, once; then the upcoming events in a list with one column per
  option. Each cell shows one thing only: "On" with its next task, "Requested" with
  "Cancel the request", or "Not added" with the button that asks for it ("Add both" sits
  under the title when neither is there). Past events are folded away
  (`components/option-overview.tsx`).
- Event list: chips "QR on", "Custom card on", "the agency will call you", or "No QR card"
  on upcoming published events. The event's sidebar item "Options" carries a pill
  ("Add", or "In progress") until the QR option works; drafts list it too.
- Admin → **Paid options** (`/admin/options`): three tabs with counts, and a search by
  organizer, event or number. **To call back** has one row per event (one call settles
  both options), whoever has waited longest first: the order is the follow-up day, else
  the latest call, else the day of the request. A request nobody called within 24 hours is
  marked late (`callState` in `lib/calls.ts`). Active shows the amount, Closed the reason.
- `/admin/options/[id]`: who to call; note the call; activate (amount first, payment and
  invoice folded); close without a deal. Once active: the deal, the next step (scan agents
  or template) and switching off. Closing and switching off need a reason and a second
  press that says what happens. Every action ends on a message with the next request to
  handle (`?done=`), and the way back keeps the tab, search and page.

## Offers

Organizers do not have to look for the options: each screen offers the one that helps
there, with the same one-tap request (`OptionOffer`, `components/option-offer.tsx`).

| Where                                  | Offers                                         |
| -------------------------------------- | ---------------------------------------------- |
| Events list (soonest event without QR) | QR; not for an event starting within 24 hours  |
| Overview, at every screen size         | QR, then custom card, then request in progress |
| Draft, submitted or returned event     | QR, then custom card, then request in progress |
| Registrants, after the list            | QR, then custom card                           |
| Check-in, below the door's tools       | QR                                             |
| Report, in the locked attendance       | QR                                             |

- `lib/offer.ts` (`pickOffer`) is the pure rule; `getOptionOffer` loads the stages once
  per request and answers only the organizer's owner (never a scan agent or an
  administrator). A cancelled, archived or finished event offers nothing.
- **After the first share** (WhatsApp, poster QR code or copying the link on the overview)
  a dialog offers the QR option once per event and browser (`OfferAfterShare`,
  `localStorage` key `option-offer:<eventId>:share`). It is the only dialog: none opens on
  page load.
- A page of an option the event lacks (scan agents, card template) leads to the options
  page with `?from=…`, which says why; reminder links use `?from=reminder`.
- **Reminders**: the daily step `option-reminders` (`reminders.ts`) writes to the owner of
  a published event that never asked for the QR option, by email (`option-reminder`) and
  push (`org_actions`, where allowed): 10 to 5 days before, 3 to 1 days before, and once
  50 people registered (`OPTIONS.reminders`). One per event and day at most, each kind
  once per event (dedupe key `option-reminder:<eventId>:<kind>`).

## Emails, notifications and analytics

- `option-requested` to every administrator, at once, for each tap (one email for both
  options), with the organizer, the options and the number to call; an `admin_queue` push
  with the same link. This replaces waiting for the daily summary (owner decision,
  2026-12-14); the queue still counts in the summary.
- `option-activated` to the organizer's owner, with the next task as its button (scan
  agents, or the card), and an `org_actions` push.
- `option-reminder`: see [offers](#offers).
- Analytics: `option_requested`, `option_activated`, with the option name only.

## Tests

- Unit: `lib/status.test.ts` (every transition per actor, `optionStage`),
  `lib/offer.test.ts` (what each screen offers, which reminders are due),
  `lib/quote.test.ts`, `lib/has-option.test.ts`, email render tests, sidebar pill.
- Integration: `tests/integration/options.test.ts` (authorization, one tap for both with
  admin email and push, phone fallback, already-active option, activation without and
  with a deal, older quote states, atomic activation, `hasOption` per state, concurrent
  activation, custom-card deactivation, who is offered what, reminders once per kind).
- Browser: `tests/e2e/options.spec.ts` (one tap → My options → admin call and activation
  → the participant's card shows a QR; Arabic at 360 px) and
  `tests/e2e/option-offers.spec.ts` (the offer on each screen, the dialog once, the
  arrival notices).
