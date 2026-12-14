import "server-only";

import { sql } from "drizzle-orm";
import { createTranslator } from "next-intl";

import type { Database } from "@/db";
import { EMAIL, OPTIONS, PUSH, type Locale } from "@/lib/config";
import { enqueue } from "@/lib/email/outbox";
import { getAppFormatter } from "@/lib/i18n/format";
import { loadMessages } from "@/lib/i18n/messages";
import { enqueueNotifications, type NotificationDraft } from "@/lib/push/enqueue";
import { eventTag } from "@/lib/push/policy";

import { dueReminders, type ReminderKind } from "./lib/offer";
import { PENDING_OPTION_STATUSES } from "./lib/status";

export const optionReminderKey = (eventId: string, kind: ReminderKind) =>
  `option-reminder:${eventId}:${kind}`;

/**
 * Daily step: the owner of each published, upcoming event without the QR option and
 * without a request for it hears about the option (email, and push where they allow
 * "options and cards"): some days ahead, just before, and once many people registered.
 * At most one reminder per event and run (the first due kind not yet sent), and each
 * kind once per event: the email outbox keeps the dedupe keys for `EMAIL.retentionDays`,
 * so only events starting within that many days are considered. Bounded by
 * `OPTIONS.reminders.eventsPerRun`.
 */
export async function enqueueOptionReminders(
  db: Database,
  { now, limit = OPTIONS.reminders.eventsPerRun }: { now: Date; limit?: number },
) {
  const rules = OPTIONS.reminders;
  const rows = await db.execute<{
    event_id: string;
    user_id: string;
    email: string;
    locale: Locale;
    title: string | null;
    days_left: number;
    registered: number;
    sent: string[];
  }>(sql`
    select * from (
      select e.id as event_id, u.id as user_id, u.email,
        coalesce(u.locale, e.content_locale) as locale,
        (select t.title from event_translations t where t.event_id = e.id
          order by case t.locale when coalesce(u.locale, e.content_locale) then 0
            when e.content_locale then 1 else 2 end limit 1) as title,
        ((e.starts_at at time zone e.timezone)::date
          - (${now}::timestamptz at time zone e.timezone)::date) as days_left,
        e.registered_count as registered,
        array(select q.dedupe_key from email_outbox q
          where q.dedupe_key like 'option-reminder:' || e.id::text || ':%') as sent
      from events e
      join organizers o on o.id = e.organizer_id
      join "user" u on u.id = o.owner_user_id
      where e.status = 'published'
        and not e.qr_enabled
        and e.starts_at > ${now}
        and o.status = 'approved'
        and u.banned is not true
        and not exists (
          select 1 from option_requests r
          where r.event_id = e.id and r.option = 'qr_scan'
            and r.status in (${sql.join(
              PENDING_OPTION_STATUSES.map((status) => sql`${status}`),
              sql`, `,
            )})
        )
    ) candidates
    where days_left between 1 and ${EMAIL.retentionDays}::int
      and (days_left <= ${rules.early[1]}::int or registered >= ${rules.crowd}::int)
    order by days_left, event_id
    limit ${limit}`);

  let emailed = 0;
  const drafts: NotificationDraft[] = [];
  for (const row of rows.rows) {
    if (!row.title) continue;
    const sent = new Set(row.sent);
    const kind = dueReminders(row.days_left, row.registered, rules).find(
      (due) => !sent.has(optionReminderKey(row.event_id, due)),
    );
    if (!kind) continue;
    const dedupeKey = optionReminderKey(row.event_id, kind);
    const { queued } = await enqueue(
      db,
      "option-reminder",
      row.email,
      {
        eventId: row.event_id,
        eventTitle: row.title,
        kind,
        days: row.days_left,
        registered: row.registered,
      },
      { locale: row.locale, priority: "bulk", dedupeKey },
    );
    if (!queued) continue;
    emailed += 1;
    const t = createTranslator({
      locale: row.locale,
      messages: await loadMessages(row.locale),
      namespace: "push.optionReminder",
    });
    drafts.push({
      userId: row.user_id,
      category: "org_actions",
      title: t(`title.${kind}`, {
        count: getAppFormatter({ locale: row.locale }).number(row.registered),
      }),
      body: t("body", { title: row.title }),
      url: `/${row.locale}/organizer/events/${row.event_id}/options?from=reminder`,
      tag: eventTag(row.event_id),
      dedupeKey,
      expiresAt: new Date(now.getTime() + PUSH.ttlSeconds * 1000),
    });
  }
  const pushed = drafts.length
    ? await db.transaction((tx) => enqueueNotifications(tx, drafts, now))
    : { created: 0, queued: 0 };
  return { events: rows.rows.length, emailed, pushed: pushed.created };
}
