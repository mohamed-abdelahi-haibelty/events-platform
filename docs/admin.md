# Administrator console

The console at `/[locale]/admin` is for accounts with the `admin` role only. It is
signed-in, never cached (`Cache-Control: private, no-store`) and never indexed
(`X-Robots-Tag: noindex`), like every protected section (`src/proxy.ts`). The layout's
`AreaGuard admin` shows the refusal to anyone else, but every query, action and route
handler calls `requireAdmin()` itself: the layout is not the boundary.

## What is built

| Section                                                 | Route                                                                            | Status |
| ------------------------------------------------------- | -------------------------------------------------------------------------------- | ------ |
| Overview (platform metrics and queues)                  | `/admin`                                                                         | Built  |
| Organizer verification                                  | `/admin/organizers`, `/admin/organizers/[id]`                                    | Built  |
| Event moderation                                        | `/admin/moderation`, `/admin/moderation/[id]`                                    | Built  |
| Added events (no registered organizer) and their claims | `/admin/events`, `/admin/events/new`, `/admin/events/[id]`, `/admin/claims/[id]` | Built  |
| Paid options, support and card templates                | `/admin/options`, `/admin/support`, `/admin/templates`                           | Built  |
| Taxonomy                                                | `/admin/taxonomy`                                                                | Built  |
| Accounts and roles                                      | `/admin/accounts`, `/admin/accounts/[id]`                                        | Built  |
| Personal-data requests                                  | `/admin/data-requests`, `/admin/data-requests/[id]`                              | Built  |
| Sensitive-action log                                    | `/admin/audit-log`, `/admin/audit-log/[id]`                                      | Built  |

The sidebar lists built sections only; each later section adds its entry in
`src/app/[locale]/admin/layout.tsx` when it exists. Its links and counters are wrapped in
`<Suspense>` (with the same links, without the current-page marker, as the fallback)
because review pages have request-time parameters and the current-page marker reads the URL.
On a phone the sections sit in a **Sections** menu (with the total of waiting items); the
menu element itself stays outside the Suspense boundaries, so a menu opened while the
counters stream in stays open.

**Reaching the console.** An administrator signs in straight to `/admin`
(`signInFallback` in `src/features/auth/lib/destination.ts`; a local `next` still wins).
Across the site, the header pill that reads **Organisateurs** for everyone else reads
**Administration** and links to `/admin`, the header menu and account menu start with
**Administration** and the total of waiting items (`countPending` in
`src/lib/admin/pending.ts`, which leaves out the reminders), and so does the account
sidebar. Inside the console the account tile opens the same menu, starting with **Voir le
site** (the languages are on the site: a switcher in the console would share the public
pages' first-load chunk and push their initial JavaScript over budget).

**Irreversible decisions take two steps.** A decision with consequences for someone else
(refuse, suspend or reinstate an organizer, refuse a name change; return, unpublish or
cancel an event) first opens a confirmation in the panel: what happens, who is told, the
reason box (focused) and **Retour**. An empty reason gets its own message. Approve and
publish stay one tap. After a decision, and on a review page with no decision left, a link
leads to the next item of the queue (`getNextOrganizerToReview`,
`getNextEventToModerate`). The event review shows one summary of the checks still to tick
instead of one error per box.

## Building blocks

| Block           | File                                      | Use                                                                                                                                                         |
| --------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DataTable`     | `src/components/admin/data-table.tsx`     | Server-rendered queue: wrapping status tabs, GET search form, "Order" select (`SortSelect`), table on desktop, tappable list on a phone, keyset "next page" |
| `DecisionPanel` | `src/components/admin/decision-panel.tsx` | Reason box plus one button per allowed decision; a choice with `confirm` opens a second step first; optional link to the next item                          |
| `Timeline`      | `src/components/admin/timeline.tsx`       | An entity's audit entries: what, who, when, and the reason                                                                                                  |
| `StatusBadge`   | `src/components/status-badge.tsx`         | Shared status pill (icon + text); `approved` and `suspended` were added                                                                                     |

Queue URLs are parsed by a pure function (see `parseReviewQueueParams`); unknown values
fall back to the defaults. Cursors are `src/lib/keyset-cursor.ts` (timestamp with
microseconds + id, base64url), shared with the public calendar.

## Platform overview

The default reporting period is 30 days, with 7 days, 90 days and all time available.
The selected period applies to activity counts, trends, top registered events and the
attendance rate. Published, upcoming and past event totals, event and organizer status
totals, participant profiles, and published-event taxonomy breakdowns are current
platform totals. Upcoming includes events in progress.
The all-time setting shows the most recent 90 days of daily trends and 26 weeks of
publication trends.

Attendance rate gives every qualifying ended event equal weight. For each event,
divide the number of distinct confirmed registrants who recorded a valid check-in by
the number of confirmed registrations, then take the mean of those ratios. Events
without attendance or confirmed registrations are excluded. The check-in headline
counts live check-in records, including multiple days of the same event.

The page opens on **To do**: one lime tile per queue with work waiting (a link to it),
and the empty queues folded into one "Nothing waiting" line. Lime is kept for that
work; the figures are plain tiles in three labelled rows (events, accounts,
registrations and attendance), each saying whether it is a current total, all time, or
for the selected period. Figures with a matching list link to it (published events,
participants, verified organizers, each event status, the most registered events). A
trend with no data says so instead of drawing a flat line. Pending organizers are not a
figure: the To do strip and the sidebar already count them.

The overview also shows overdue data requests, email usage and backlog age, the nightly
jobs' last run (with what to do when a step fails), active paid options and cards
scanned twice. Only aggregate values and public event and taxonomy names are read. Admin
authorization runs before the five-minute `admin:stats` aggregate cache is accessed.
Queue counts are read independently of that cache.

## Lists

Every queue uses `DataTable` (`src/components/admin/data-table.tsx`): filter groups, a
search, a summary line, a table on a desktop and a tappable list on a phone.

- **Paging** is by keyset, in both directions: `?cursor=` is the page after a row, and
  `?cursor=&back=1` the page before it (`keysetPage` in `src/lib/keyset-cursor.ts`).
  Accounts, the audit log, data requests and added events offer the previous page;
  accounts also show the position ("21–40 sur 125") and the audit log the dates covered.
- **Search** (`AdminSearch`) is a GET form with a visible label. "/" moves to it.
- **Filter pills** are 44 px high and scroll sideways on a phone. The current one is
  outlined, so the page's main button stays the only solid one.
- **Loading**: each list has a `loading.tsx` shaped like a table (`AdminListSkeleton`).

## Sensitive-action log

One form filters by action family (or **Autres actions**, the actions outside every
family), by actor (part of a name, an account email or an ID), by item type, by item
(part of an organizer name, event title or account name, or an ID) and by inclusive
dates in the platform time zone. On a phone the fields fold behind one **Filtres**
button that shows how many apply. Applied filters show above the list as chips that
remove one filter each; a filter the server could not use (a malformed date or ID) is
named in a warning instead of being silently dropped. Each row shows the reason when
there is one and the actor's role, and the actor and item link to their own history.
Ready-made periods (today, 7 and 30 days, in Nouakchott time) apply at once, the end date
cannot come before the start, and the export is disabled when nothing matches.
Entries use a timestamp and ID cursor and can be opened to see the actor, affected item
and the recorded metadata. An item's audit timeline is also available on event,
organizer and account detail pages.

The CSV uses the applied filters (the button asks to apply first when the form was
changed but not applied), streams in 500-row batches, and requires at most 10,000
matching entries. The request records its own audit entry with the count and filter
codes or IDs before streaming; a search by name is recorded as `search: true`, never as
the typed text. PostgreSQL rejects updates and truncation.
Only the database retention routine can delete entries, in daily batches of up to
1,000 after two years.

## Queues and the daily summary

`src/lib/admin/queues.ts` is the one list of queues with work waiting: a key, the
console path and a bounded count query. The overview and the daily summary email both
read it. A later queue adds an entry there, its key in `ADMIN_QUEUE_KEYS`, and its label
under `admin.queues` in the three catalogues.

The daily cron step `admin-summary` (`src/lib/admin/daily-summary.ts`) uses the same
queue counts for the email and web push. It queues a summary only when some queue has
work, for up to `ADMIN.summaryMaxRecipients` active administrators. The UTC day is in
each dedupe key. Administrators can turn off the push in Account → Notifications.

The queues cover organizer applications, event moderation, claims, paid options,
support requests and follow-ups, and personal-data requests and their due dates.

## Event moderation

Moderation checks that the organizer, the date and the venue are real. It does not judge
quality; the review page says so.

- **Queue** `/admin/moderation` (`src/features/events/moderation-queries.ts`): tabs
  To review (default), Published, Returned, Cancelled, Unpublished, with counts. "To
  review" holds new submissions and published events with `recheck_requested_at` (the
  organizer changed the date or venue), longest wait first, or soonest start first with
  the "Order" select (`sort=soonest`, review tab only); its "To check" column says which
  (New event, Date or venue changed, in their own colours). Each row shows the event's
  date, when it was sent (relative, full date on hover) and a flag when it starts within
  `ADMIN.urgentStartHours` (48) or has already started (`startUrgency`). Each tab has its
  own summary line. A waiting event is called "To review" everywhere, its review page
  included. Other tabs show the latest change first. Title search in any language (`ILIKE`,
  pattern characters escaped), keyset pages of `ADMIN.pageSize`. URL parsing:
  `parseModerationQueueParams` (`lib/moderation-queue.ts`).
- **Review** `/admin/moderation/[id]`: the main column holds the title, status, the
  organizer (with its verification status and a link to it), the current reason and the
  public page preview (`EventDetail` in preview mode, `stacked` into one column, inert
  and labelled "not clickable"). From `lg` the decision sits in a sticky rail beside it:
  the three checks with what the event states (organizer and its status, the date range
  in the event's time zone with a warning when past, venue or "online" with a map link),
  the note that quality is not judged, and the decision panel. On a phone a "Decide" bar
  follows the preview down to the decision. The audit timeline and the folded "Listing
  settings" (the main button, `EventButtonForm`) come last. The preview reuses `previewOf`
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

## Added events and claims

Administrators seed the catalogue with events that have no registered organizer, and
hand them over when the real organizer claims them.

- **List** `/admin/events` (`src/features/events/seeded-queries.ts`): every event with a
  source line (added by the team, claimed or not), with its status, claim state and
  registration count. Upcoming events come first, soonest on top; **Passés** lists ended
  ones, most recent first; titles are searchable in every language. Tabs with counts:
  All, To review, Unclaimed, Claimed. The claims to review ignore the period, because a
  claim can wait on an event that has ended. A row opens the oldest pending claim, else
  the editor (unclaimed) or the moderation review (claimed), and says which.
- **Add** `/admin/events/new`: the organizer's create form (language, title, dates) plus
  the required source (label, optional link) and the optional unregistered organizer's
  name and website. It goes through `saveEventDraftAction` with step `create_seeded`
  (guard `requireAdmin`) and writes `event.seeded` to the audit log.
- **Edit** `/admin/events/[id]`: every section of the listing and the team's cards (source
  and organizer, main button) on one page (`EventEditor` with `area="admin"`, inside
  `EventDesk`). Nothing is saved on its own: one bar, or Ctrl/Cmd + S, saves every changed
  section through its own action (`sections.tsx`), then the page refreshes. The side
  column shows how complete the listing is with a link to each section, publishes a draft
  (changes are saved first; `publishSeededEventAction`: draft → published once complete,
  audited `event.published`, no moderation queue), takes a published event down (unpublish
  or cancel, with a reason and a confirmation, through the moderation's
  `decideEventAction`) and holds the history. Required fields still empty are marked
  beside their labels. `?step=` opens the page at that section.
  `requireEventAccess(manage)` lets administrators manage organizer-less events only. Date
  or venue changes by an administrator are audited but do not request a re-check. Once
  claimed, the address redirects to the moderation review, which uses the same frame
  (`AdminEventFrame`).
- **Main button of any event** (`setEventButtonAction`, `requireAdmin`): Register on the
  platform / Visit the website (https address required) / Contact the organizer (email or
  phone required, stored on the event) / No button. Values another mode used are
  cleared. Each change writes `event.button_changed` with `from`/`to` modes. The panel is
  on every added event and on every moderation review.
- **Claim review** `/admin/claims/[id]` (`src/features/claims/review-queries.ts`): the
  event, the claiming organizer and their verification status (with a link to it), the
  message, the evidence link, the registration count and the history. Decisions
  (`decideClaimAction`): refuse with a reason (`claim.rejected`, email `claim-rejected`),
  or approve — only for a verified organizer and an event still without one. Approval is
  one transaction: the event gets the organizer, keeps its source line, switches to
  "register" only if the administrator ticks it, other pending claims on the event are
  refused (`claim.superseded`, email without a reason), and `claim.approved` plus
  `event.claimed` (new organizer, button `from`/`to`) are written; `claim-approved` goes
  to the organizer. The organizer and event cache tags are refreshed after commit.
- **Evidence** `/api/claim-evidence/[id]`: administrators only, each view audited
  (`claim_evidence.viewed`), then a redirect to a five-minute signed link, like
  organizer documents.
- **Registrations of an added event** with the register button are collected by the
  platform until the event is claimed. Administrators see their number only (list and
  claim review), never the registrants; after the transfer the organizer reads them
  like any of their events.

## Organizer verification

- **Queue** `/admin/organizers`: tabs Pending (default), Verified, Refused, Suspended with
  counts; oldest application first (newest with the "Order" select); each row shows how
  long the application has waited and how many supporting documents it holds (no status
  column: the tab says it); name search (`ILIKE`, pattern
  characters escaped); `ADMIN.pageSize` rows per page. Reads in
  `src/features/organizers/review-queries.ts`.
- **Review** `/admin/organizers/[id]`: the application (website, contact email and phone
  as links; missing values muted), the applicant's account (name, verified email, phone,
  needed to verify), the documents (format and upload date: original file names are not
  stored), the decision panel and the organizer's audit timeline. On a phone the
  applicant comes before the documents and the decision. A verified organizer links to
  its public page. Approve buttons use the primary (ink) style.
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
- **Activation**: new submissions, management and paid option requests require
  approval. A suspended organizer has a request page with links to check-in for their
  published events.
- **Name changes**: a verified organizer cannot rename itself; its requests are listed
  above the organizer queue and decided on the review page (accept, or refuse with a
  reason the organizer reads in its settings). Both are audited. Existing registrations and active scan grants continue to work.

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

Option invoice files use the same pattern at `GET /api/option-invoices/[id]`, open to
administrators and the organizer of the event, audited as `option_invoice.viewed` (see
[paid options](options.md)).

## Tests

- Added events and claims: `tests/integration/seeded-events.test.ts` (only administrators
  add, edit or publish organizer-less events and change any button; source required;
  button rules and audit from → to; direct publication) and
  `tests/integration/event-claims.test.ts` (claims refused on non-added, claimed or
  unpublished events, one pending claim per organizer; atomic transfer that refuses
  competing claims and audits the former state; `requireEventAccess` before and after;
  evidence audit). Browser: `tests/e2e/seeded-events.spec.ts` (an added event with
  "Visit the website" → public source and button → organizer claims → administrator
  transfers → organizer manages it; Arabic at 360 px).

- Integration: `tests/integration/admin-organizers.test.ts` (refusals for every read,
  decision and the document route; atomic decisions; reasons; `INVALID_TRANSITION`;
  document-view audit; queue paging and search) and `tests/integration/admin-daily.test.ts`
  (summary once a day, only with work; retention cut-off).
- Browser: `tests/e2e/admin-organizers.spec.ts` (pending applicant → administrator finds
  and approves → workspace opens; refusal without a reason is blocked; French and Arabic
  at 360 px with accessibility checks; participant refused).

## Card templates

`/admin/templates` is a read-only list with the approved standard template, field
visibility and live sample previews with and without QR. French and Arabic previews
use the same card component as participant pages. Custom editing remains planned.

## Taxonomy and accounts

[Taxonomy](taxonomy.md#administration-page) provides translated editing, ordering, search and
merge previews.
Accounts provides search by name, email, phone (spaces and a leading 00 ignored) and
organizer name, role filters (administrators, users, organizer owners) and status
filters with counts, newest or oldest first, and a stable cursor. Each row shows the
organizer the account owns and when it was created. Detail shows a profile summary, the organizer review link,
registration and event counts, and the account and organizer audit timeline.

Suspension and reactivation require a reason (at least 5 characters), and every account
decision (suspend, reactivate, grant or revoke administrator access, suspend or
reinstate the organizer) opens a confirmation that says what will happen first. A
suspended account shows a banner with the date and reason of the suspension. An
administrator cannot suspend their own account or remove their own role: their own page
shows a note instead of the decision form. Suspension updates the Better Auth ban
fields, invalidates sessions and queues a notice in the account's saved language.
Reactivation requires a fresh sign-in. Granting and revoking administrator access also
requires a reason. Administrators cannot remove their own role, and account actions
preserve an active administrator. Each change and its audit entry commit together.

Organizer suspension and reinstatement reuse the organizer review action. Published
events and existing registrations stay available. Owners and scan agents retain
event-day access to published events. Account suspension ends the user's scanner
access at the next request or sync.
