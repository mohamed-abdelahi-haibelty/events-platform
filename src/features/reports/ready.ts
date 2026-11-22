import "server-only";

import { sql } from "drizzle-orm";

import type { Database } from "@/db";
import { REPORTS, type Locale } from "@/lib/config";
import { enqueue } from "@/lib/email/outbox";

export type ReportReadySummary = { events: number; enqueued: number };

export const reportReadyKey = (eventId: string) => `report-ready:${eventId}`;

/**
 * Daily step: for each published organizer event whose last day ended before today
 * (event time zone), at most `REPORTS.readyCatchUpDays` ago, queue one `report-ready`
 * email to the organizer's owner (dedupe key per event). One aggregate query returns
 * the headline numbers; the run handles at most `REPORTS.readyBatch` events.
 */
export async function queueReportReadyEmails(
  db: Database,
  { now, limit = REPORTS.readyBatch }: { now: Date; limit?: number },
): Promise<ReportReadySummary> {
  const rows = await db.execute<{
    event_id: string;
    email: string;
    locale: Locale;
    title: string;
    registered: number;
    present: number | null;
  }>(sql`
    select e.id as event_id, u.email, coalesce(u.locale, e.content_locale) as locale,
      (select t.title from event_translations t where t.event_id = e.id
        order by case t.locale when coalesce(u.locale, e.content_locale) then 0
          when e.content_locale then 1 else 2 end limit 1) as title,
      (select count(*)::int from registrations r
        where r.event_id = e.id and r.status = 'confirmed') as registered,
      case when e.qr_enabled then (
        select count(distinct c.registration_id)::int from check_ins c
        join registrations r on r.id = c.registration_id
        join event_days d on d.id = c.event_day_id
        where d.event_id = e.id and c.removed_at is null and r.status = 'confirmed'
      ) end as present
    from events e
    join organizers o on o.id = e.organizer_id
    join "user" u on u.id = o.owner_user_id
    where e.status = 'published'
      and (${now}::timestamptz at time zone e.timezone)::date > (e.ends_at at time zone e.timezone)::date
      and (${now}::timestamptz at time zone e.timezone)::date
        <= (e.ends_at at time zone e.timezone)::date + ${REPORTS.readyCatchUpDays}::int
      and not exists (
        select 1 from email_outbox q where q.dedupe_key = 'report-ready:' || e.id::text
      )
    order by e.ends_at, e.id
    limit ${limit}`);
  let enqueued = 0;
  for (const row of rows.rows) {
    if (!row.title) continue;
    const { queued } = await enqueue(
      db,
      "report-ready",
      row.email,
      {
        eventId: row.event_id,
        eventTitle: row.title,
        registered: row.registered,
        present: row.present,
      },
      { locale: row.locale, priority: "notice", dedupeKey: reportReadyKey(row.event_id) },
    );
    if (queued) enqueued += 1;
  }
  return { events: rows.rows.length, enqueued };
}
