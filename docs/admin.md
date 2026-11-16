# Administrator console

The console at `/[locale]/admin` is for accounts with the `admin` role only. It is
signed-in, never cached (`Cache-Control: private, no-store`) and never indexed
(`X-Robots-Tag: noindex`), like every protected section (`src/proxy.ts`). The layout's
`AreaGuard admin` shows the refusal to anyone else, but every query, action and route
handler calls `requireAdmin()` itself: the layout is not the boundary.

## What is built

| Section                                                                           | Route                                         | Status  |
| --------------------------------------------------------------------------------- | --------------------------------------------- | ------- |
| Overview (queue counts)                                                           | `/admin`                                      | Built   |
| Organizer verification                                                            | `/admin/organizers`, `/admin/organizers/[id]` | Built   |
| Event moderation                                                                  | `/admin/moderation`, `/admin/moderation/[id]` | Built   |
| Claims, options, support, taxonomy, accounts, data requests, templates, audit log | —                                             | Planned |

The sidebar lists built sections only; each later section adds its entry in
`src/app/[locale]/admin/layout.tsx` when it exists. The sidebar is wrapped in
`<Suspense>` (with the same links, without the current-page marker, as the fallback)
because review pages have request-time parameters and the current-page marker reads the URL.

## Building blocks

| Block           | File                                      | Use                                                                                                                             |
| --------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `DataTable`     | `src/components/admin/data-table.tsx`     | Server-rendered queue: status tabs, GET search form, sort links, table on desktop, tappable list on a phone, keyset "next page" |
| `DecisionPanel` | `src/components/admin/decision-panel.tsx` | Reason box plus one button per allowed decision; the feature's schema decides when the reason is required                       |
| `Timeline`      | `src/components/admin/timeline.tsx`       | An entity's audit entries: what, who, when, and the reason                                                                      |
| `StatusBadge`   | `src/components/status-badge.tsx`         | Shared status pill (icon + text); `approved` and `suspended` were added                                                         |

Queue URLs are parsed by a pure function (see `parseReviewQueueParams`); unknown values
fall back to the defaults. Cursors are `src/lib/keyset-cursor.ts` (timestamp with
microseconds + id, base64url), shared with the public calendar.

## Queues and the daily summary

`src/lib/admin/queues.ts` is the one list of queues with work waiting: a key, the
console path and a bounded count query. The overview and the daily summary email both
read it. A later queue adds an entry there, its key in `ADMIN_QUEUE_KEYS`, and its label
under `admin.queues` in the three catalogues.

The daily cron step `admin-summary` (`src/lib/admin/daily-summary.ts`) queues the
`admin-daily-summary` email for each administrator who is not banned (at most
`ADMIN.summaryMaxRecipients`), only when some queue has work. The dedupe key holds the
UTC day, so it is sent at most once a day per administrator.

Queues: `organizers` (pending applications) and `moderation` (submitted events plus
published events whose date or venue changed). A queue whose console page is not built
yet has `path: null`: the overview shows its count without a link and the email links
to `/admin`.

## Event moderation

Moderation checks that the organizer, the date and the venue are real. It does not judge
quality; the review page says so.

- **Queue** `/admin/moderation` (`src/features/events/moderation-queries.ts`): tabs
  To review (default), Published, Returned, Cancelled, Unpublished, with counts. "To
  review" holds new submissions and published events with `recheck_requested_at` (the
  organizer changed the date or venue), longest wait first; its "Reason" column says
  which. Other tabs show the latest change first. Title search in any language (`ILIKE`,
  pattern characters escaped), keyset pages of `ADMIN.pageSize`. URL parsing:
  `parseModerationQueueParams` (`lib/moderation-queue.ts`).
- **Review** `/admin/moderation/[id]`: status, current reason, the three checks with what
  the event states (organizer and its verification status, dates in the event's time
  zone with a warning when past, venue or "online"), the decision panel, the organizer
  card (link to its verification), the event's audit timeline and the public page
  preview (`EventDetail` in preview mode, inert). The preview reuses `previewOf`
  (`features/events/preview.ts`), shared with the organizer's review step.
- **Decisions** (`decideEventAction` in `src/features/events/moderation-actions.ts`, rules
  in `lib/moderation.ts`):

  | Decision    | From                          | To          | Reason   | Email             |
  | ----------- | ----------------------------- | ----------- | -------- | ----------------- |
  | `publish`   | submitted                     | published   | —        | `event-published` |
  | `return`    | submitted                     | rejected    | required | `event-returned`  |
  | `confirm`   | published, re-check requested | (unchanged) | —        | —                 |
  | `unpublish` | published                     | archived    | required | —                 |
  | `cancel`    | published                     | cancelled   | required | —                 |

  Publishing requires the three checkboxes (`checkOrganizer`, `checkDate`, `checkVenue`,
  validation key `mustCheck`) and an organizer that is still approved
  (`ORGANIZER_NOT_APPROVED`; events without an organizer are not published here). One
  transaction locks the event, sets the status, `moderation_reason` (shown to the
  organizer) and clears `recheck_requested_at`, writes the audit row (`event.published`,
  `event.returned`, `event.recheck_confirmed`, `event.unpublished`, `event.cancelled`,
  with the reason) and queues the email in the organizer's language. The database trigger
  sets `published_at` once and freezes the slug from then on. After the commit,
  `invalidatePublicEvent` expires `event:<id>`, `event-slug:<slug>` and `events:list`
  (calendar, landings, sitemap, organizer page), so the change is visible on the next
  request; the event page is rendered and cached on its first request after publication.

- **Emails**: `event-published` (public link in the organizer's language, WhatsApp,
  Facebook, Telegram and X share links with their `utm_source`) and `event-returned`
  (the reason and a link to the editor).
- **Tests**: unit `lib/moderation.test.ts`, `lib/moderation-queue.test.ts`, email render;
  integration `tests/integration/event-moderation.test.ts` (admin only, reasons and
  checks, transitions, publication visible in the public list and page and removed after
  unpublish/return, `published_at` once and frozen slug, rollback of status and audit on
  a failure, queue order/search/counts, re-check); browser
  `tests/e2e/event-moderation.spec.ts` (publish journey to the public calendar and page,
  cached second request, organizer share panel; return journey with the reason in
  Arabic and resubmission).

## Organizer verification

- **Queue** `/admin/organizers`: tabs Pending (default), Verified, Refused, Suspended with
  counts; oldest application first (newest on request); name search (`ILIKE`, pattern
  characters escaped); `ADMIN.pageSize` rows per page. Reads in
  `src/features/organizers/review-queries.ts`.
- **Review** `/admin/organizers/[id]`: the application, the applicant's account (name,
  verified email, phone, needed to verify), the documents, the decision panel and the
  organizer's audit timeline.
- **Decisions** (`decideOrganizerAction` in `src/features/organizers/review-actions.ts`):
  approve and refuse a pending application; suspend an approved organizer; reinstate a
  suspended one. Refuse, suspend and reinstate need a reason (5–1,000 characters). Each
  decision applies to one source status only (`canDecide` in `lib/decision.ts`), so
  "approve" never lifts a suspension; anything else answers `INVALID_TRANSITION`. One
  transaction locks the organizer, updates the status, reviewer and reason, writes the
  audit row with the reason, and queues `organizer-approved` or `organizer-rejected`
  (with the reason) in the applicant's language. Afterwards the tags `organizer:<id>`,
  `organizer-slug:<slug>` and `organizers:list` are expired, so public pages follow.
  Suspension and reinstatement send no email (not specified yet).
- **Activation**: the workspace (`OrganizerGate`) opens only for `approved` organizers.

## Private documents

`GET /api/private-documents/[id]` (`src/app/api/private-documents/[id]/route.ts`):

1. `requireAdmin()`: anonymous 401, any other account 403 (the applicant included).
2. The id must be an existing `organizer_documents` row, else 404.
3. An `organizer_document.viewed` audit row (related organizer in the metadata).
4. 307 redirect to a Cloudinary signed download link valid for
   `ADMIN.documentLinkSeconds` (5 minutes). Every response is `private, no-store`.

Documents stay attached after any decision. The daily step
`organizer-documents-retention` (`src/lib/retention/organizer-documents.ts`) deletes the
documents of organizers rejected more than `RETENTION.rejectedOrganizerDocumentsDays`
(90) days ago, `RETENTION.documentBatchSize` per run: rows first, then the files; a file
whose deletion fails is removed later by the orphan cleanup.

## Tests

- Integration: `tests/integration/admin-organizers.test.ts` (refusals for every read,
  decision and the document route; atomic decisions; reasons; `INVALID_TRANSITION`;
  document-view audit; queue paging and search) and `tests/integration/admin-daily.test.ts`
  (summary once a day, only with work; retention cut-off).
- Browser: `tests/e2e/admin-organizers.spec.ts` (pending applicant → administrator finds
  and approves → workspace opens; refusal without a reason is blocked; French and Arabic
  at 360 px with accessibility checks; participant refused).
