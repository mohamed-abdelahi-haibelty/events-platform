# Agency support requests

An approved organizer can ask the agency for help with **communication**,
**organisation** or **sponsorship**. Administrators follow each request through a
pipeline, with an owner, notes and a follow-up date. **A request never carries
participant data**: the agency cannot list, message or export an organizer's
registrants through this feature.

## Organizer side

- **Entry points**: a "Need a hand?" card on the workspace dashboard and on the Support
  page, a **Support** item in the desktop sidebar, and a "Need a hand?" shortcut on each
  event's overview (it opens the form with that event chosen).
- **Form** (`/organizer/support/new`, `?event=<id>` and `?kind=<kind>` preselect):
  kind of help, related event (optional, from the organizer's own events), message
  (20 to 2,000 characters, stored as plain text), preferred contact (email or phone,
  prefilled from the organizer profile, else the account), preferred time (optional).
  A phone contact is stored in E.164.
- **Support page** (`/organizer/support`): the organizer's own requests, newest first
  (keyset pages), each with its status and the agency's public note. Internal notes and
  the owner are never selected for this page.
- Sending is limited to 5 requests per organizer per day (each sends an email).

## Administrator side

- **Pipeline** (`/admin/support`): a list (status tabs, pages) or a board
  (`?view=board`, the newest 20 per status). Both filter by kind and owner
  (`?kind=`, `?owner=<admin id>|none`). An open request whose follow-up date has come
  shows "Follow-up due".
- **Request** (`/admin/support/[id]`): the organizer's message and contact, the event's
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

| File                                          | Role                                                       |
| --------------------------------------------- | ---------------------------------------------------------- |
| `src/db/schema/support-requests.ts`           | Table `support_requests` and its enums                     |
| `lib/status.ts`                               | Kinds, statuses, transitions, follow-up due rule           |
| `schemas.ts`                                  | Form and admin action schemas                              |
| `actions.ts`                                  | `createSupportRequestAction`, status, assign and notes     |
| `queries.ts`                                  | Organizer form and list; admin list, board, detail, owners |
| `content.ts`                                  | Agency method and rates                                    |
| `src/lib/email/templates/support-request.tsx` | `support-request-received`, `support-request-updated`      |

## Audit and analytics

Audit actions: `support_request.created`, `.status_changed` (from/to),
`.assigned` (from/to admin id), `.internal_notes_updated`, `.public_note_updated`,
`.follow_up_set`. Note text never enters the audit log. Analytics:
`support_request_created` with the kind only.
