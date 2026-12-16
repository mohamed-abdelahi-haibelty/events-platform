# Agency support requests

An approved organizer asks the agency to call about **communication**, **organisation**,
**finding sponsors** or **something else**. The need is talked through on the phone, not
written on the site. Administrators follow each request through a pipeline, with an
owner, notes and a follow-up date. **A request never carries participant data**: the
agency cannot list, message or export an organizer's registrants through this feature.

## Organizer side

Everything is on one page, `/organizer/support` (sidebar, phone event list, and links on
an event's overview and options pages).

- **Asking takes two taps** (`support-call-form.tsx`): one of four needs, then a dialog
  with the number to call (prefilled from the account, editable, stored in E.164), an
  optional detail (up to 2,000 characters, plain text) and "Call me". `?event=<id>`
  attaches one of the organizer's own events; the page names it above the needs.
  `/organizer/support/new` is kept as a redirect that keeps `?event=`.
- **Following up**: open requests show one of two states, newest first (keyset pages):
  waiting for the call (with the number, and "Cancel the request") or in progress.
  Finished ones are folded away. `progressOf` in `lib/status.ts` maps the pipeline's
  statuses to these three, so "won" and "lost" are never shown to the organizer. The
  agency's public note is shown; internal notes and the owner are never selected here.
- **Cancelling** (`withdrawSupportRequestAction`): only while the request is `new`; it
  becomes `closed` and is logged.
- Sending is limited to 5 requests per organizer per day. The organizer gets an email
  and every administrator an in-app and push notification at once (`admin_queue`),
  because the page promises a call within 24 hours.

## Administrator side

- **Pipeline** (`/admin/support`): the list opens on what is left to do, by urgency: new
  requests oldest first, then follow-ups whose day has come, then other open ones
  (`urgency` in `queries.ts`). Tabs `?status=todo|new|due|finished|all` carry counts, and
  one exact stage works too (`?status=contacted`). Filters by kind and owner, a search by
  organizer, event or number, and an order select. Each row has the number to call; a new
  request older than 24 hours is marked late.
- The board (`?view=board`, offered on computers) shows the three open stages side by side
  and folds the finished ones; each column shows 20 and links to its list.
- `lib/list.ts` reads and writes the list's address; a request carries it, so the way
  back keeps the filters.
- **Request** (`/admin/support/[id]`): the organizer's detail (when given) and contact, the event's
  public information and its registered **count**, and the handling:
  - **Status**: `new` → `contacted` → `proposal_sent` → `won` / `lost` → `closed`. The
    pipeline moves forward only; `won` and `lost` can only be closed; `closed` is final
    (`lib/status.ts`, unit-tested).
  - **Owner**: an active administrator, or nobody. The viewer is listed first.
  - **Internal notes** (administrators only), a **public note** (shown to the organizer
    and emailed when it changes) and a **next follow-up** date.
  - **History**: built from the audit log (`entity_type = 'support_request'`).
  - **Agency method and rates**: a static reference block from
    `src/features/support/content.ts`, written in French (the console's working
    language). Edit that file to change it; there is no pricing engine, and quotes and
    invoices for services stay outside the platform.

## Daily summary

Two queues join the administrators' daily summary and console overview
(`src/lib/admin/queues.ts`): `support` (requests still `new`) and `followUps` (open
requests whose follow-up date is today or earlier, in the agency's time zone).

## Data boundary

Every read in `src/features/support/queries.ts` selects from `support_requests`,
`organizers`, administrators' accounts (owner names) and an event's public fields
(title, date, status, slug, registered count). No registration row is ever read. An
integration test asserts the exact shape of the admin request payload for an event
that has registrations and checks that no participant field appears.

## Code

| File                                          | Role                                                  |
| --------------------------------------------- | ----------------------------------------------------- |
| `src/db/schema/support-requests.ts`           | Table `support_requests` and its enums                |
| `lib/status.ts`                               | Kinds, statuses, transitions, follow-up due rule      |
| `schemas.ts`                                  | Request, cancellation and admin action schemas        |
| `actions.ts`                                  | Create, withdraw, status, assign and notes            |
| `queries.ts`                                  | Organizer page; admin list, board, detail, owners     |
| `content.ts`                                  | Agency method and rates                               |
| `src/lib/email/templates/support-request.tsx` | `support-request-received`, `support-request-updated` |

## Audit and analytics

Audit actions: `support_request.created`, `.status_changed` (from/to),
`.assigned` (from/to admin id), `.internal_notes_updated`, `.public_note_updated`,
`.follow_up_set`. Note text never enters the audit log. Analytics:
`support_request_created` with the kind only.
