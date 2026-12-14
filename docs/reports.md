# Participation reports

**Built.** Organizer → event → **Report** (`/[locale]/organizer/events/[id]/report`,
also a shortcut on the event dashboard) shows an event's participation in aggregate.
The list of people stays in the registrant list and its export
([registrations](registrations.md#registrant-list-and-export-built)).

## What the report contains

| Section       | Free events                                                                                                            | With the "QR and scan" option (`hasOption(event, "qr_scan")`)                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Registrations | Confirmed, cancelled, online, walk-in; confirmed registrations per day (event time zone)                               | Same                                                                                                                                             |
| Answers       | Each choice question (archived ones while answered), shared city (top 10 + others), age bands from a shared birth date | Same                                                                                                                                             |
| Attendance    | Locked preview linking to the options page                                                                             | Attendees (unique people), attendance rate, per day and total for multi-day events, arrivals per hour per day, check-in methods, duplicate scans |

Rules:

- The attendance rate is people present ÷ **confirmed** registrations; with no confirmed
  registration it has no value (shown as "—"). Cancelled registrations never count,
  neither in the denominator nor as presence.
- Attendance counts live check-ins only (`removed_at is null`). Duplicate scans
  (`check_in_duplicates`) are shown separately and never count as presence.
- Hours are wall-clock hours in the event's time zone; a day that runs past midnight
  keeps 23:00 before 00:00. Quiet hours between the first and last arrival show as zero.
- The registrations line fills days without registrations with zero (up to
  `REPORTS.maxSeriesDays`; longer spans show only days with registrations).
- No small-number suppression: the organizer sees their own event.
- For a free event the attendance queries are never run, so no response (page,
  export) can contain attendance numbers. Free organizers still see each registrant's
  check-in status in the registrant list.

## Page order

The page opens on the result, then the details:

1. A status line: where the event stands (`reportPhase`: before, in progress, ended on
   a date, cancelled) and the time the figures were read.
2. A summary: registered (with the online / on-site split), and with the option the
   attendees and the attendance rate (the lime tile).
3. With the option, attendance first (per day, arrivals per hour with the peak hour,
   check-in methods with the duplicate scans); then registrations per day (busiest day
   and the number of cancellations); then the answers. A free event ends on the locked
   attendance preview instead.

City and age rows show their share of everyone registered, "not shared" included;
"not shared" and "other cities" use a quieter bar. Before the event, an event with the
option shows that attendance appears from the first day instead of empty charts.

## Code

`src/features/reports/`:

- `lib/` — pure, unit-tested shaping: `registrations.ts` (totals, gap-filled days),
  `breakdown.ts` (choice questions, age bands, top categories), `attendance.ts` (rate,
  per-day summary, hourly buckets, methods), `report.ts` (`shapeReport`, labels in the
  reader's language).
- `aggregates.ts` — the SQL. Postgres does every grouping (status/source, local day,
  `jsonb_each` + grouping sets for answers, city, age, per-day/unique/hourly/method
  check-ins, duplicates); each query returns a bounded number of groups, never rows of
  people. Expressions with a bound time-zone parameter group by column position.
- `queries.ts` — `authorizeReport` (`manage` access to an organizer's event; another
  organizer and administrators are refused), `getReport` / `loadReportView`, and the
  cached loader.
- `export.ts`, `workbook.ts` — the Excel workbook and the print audit.
- `ready.ts` — the daily "report ready" email.
- `components/` — the page (Server Components), server-rendered SVG charts, the print
  button and the view tracker.

## Caching

The aggregates are a `use cache` function keyed by event, time zone, first day and the
paid flag, tagged `report:<eventId>` (`reportTag`) with a 60-second lifetime
(`REPORTS.cacheSeconds`). It holds counts only and is called after authorization. The
paid flag is read fresh on every request, so activating or removing the option takes
effect at once.

`refreshReport(db, eventId)` (`src/lib/cache/report-refresh.ts`) expires the tag at most
once a minute per event (a shared `rate_limits` slot). It is called after
registrations, cancellations, manual check-ins and their removal, walk-ins, online
scans (`updateTag`) and offline sync (`revalidateTag(tag, { expire: 0 })`, route handler).

## Charts

Line (registrations per day) and columns (arrivals per hour) are SVG rendered on the
server, so no chart code reaches the browser. Each chart has an accessible name and the
same numbers in a table under "Show the data". Shapes stretch with the width; labels are
HTML so they never scale. Answer breakdowns are tables with inline bars.

## Exports

Both are logged in `audit_log` as `report.exported` with `metadata.format`, committed
before the export exists, and tracked as `report_exported` (format only).

- **Excel**: `GET /api/organizer/events/[id]/report/export?locale=` builds one workbook
  in memory (aggregates only): Summary, Breakdown and, with the option, Attendance by
  day and Attendance by hour. Numbers are numeric cells, rates use a percentage format,
  Arabic sheets are right to left. It uses the shared writer in
  `src/features/registrations/lib/spreadsheet.ts` (`xlsxWorkbook`).
- **PDF**: "Save as PDF" calls `logReportPrintAction`, then `window.print()`. The page
  loads `report-print.css`: A4, workspace navigation and buttons hidden, a header with
  the event, the organizer and the report date, blocks kept whole across pages, and
  for a free event a footer naming the platform. The locked attendance preview (an offer meant for the
  organizer) is screen-only, so it never reaches the PDF. The browser shapes Arabic correctly;
  a server-generated PDF remains a later option.

## "Report ready" email

Daily cron step `report-ready` (before the outbox drain): for each published organizer
event whose last day ended before today in its time zone (at most
`REPORTS.readyCatchUpDays` days ago, `REPORTS.readyBatch` events per run), one
`report-ready` email to the organizer's owner, dedupe key `report-ready:<eventId>`,
priority `notice`. It carries the confirmed registrations and, with the option, the
attendees and rate, and links to the report.

## Analytics

`report_viewed` (no properties) and `report_exported` (`format`: `xlsx` | `pdf`).

## Tests

- Unit: `src/features/reports/lib/*.test.ts` (event phase, peak point, zero registrations, multi-day unique vs
  per-day, hours across midnight, multiple choice, archived questions), the workbook
  writer in `spreadsheet.test.ts`, the email in `render.test.ts`.
- Integration: `tests/integration/reports.test.ts` (seeded two-day event in a UTC+4
  zone with a cancelled registration, a removed check-in and a duplicate; free event
  without attendance; another organizer refused; audit rows; the cron email).
- Browser: `tests/e2e/reports.spec.ts` (numbers, Excel download, Arabic print view, the
  summary, the status line, the locked preview kept out of print).
