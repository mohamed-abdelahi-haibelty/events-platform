import "server-only";

import { and, asc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { createTranslator } from "next-intl";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import { eventStaff } from "@/db/schema/event-staff";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { PUSH, REMINDERS } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { loadMessages } from "@/lib/i18n/messages";
import { enqueueNotifications, type NotificationDraft } from "@/lib/push/enqueue";
import { eventTag } from "@/lib/push/policy";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Published QR events on their first local morning, and only their current scanner users. */
export async function enqueueScannerMornings(db: Database, now: Date) {
  const candidates = db
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        eq(events.status, "published"),
        eq(events.qrEnabled, true),
        gt(events.endsAt, now),
        gt(events.startsAt, new Date(now.getTime() - DAY_MS)),
        lt(events.startsAt, new Date(now.getTime() + DAY_MS)),
        sql`(${events.startsAt} at time zone ${events.timezone})::date =
        (${now.toISOString()}::timestamptz at time zone ${events.timezone})::date`,
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(REMINDERS.eventsPerRun);

  const rows = await db
    .selectDistinct({
      eventId: events.id,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      userId: user.id,
      locale: user.locale,
      title: sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
      where ${eventTranslations.eventId} = ${events.id}
      order by case ${eventTranslations.locale} when ${user.locale} then 0
        when ${events.contentLocale} then 1 when 'fr' then 2 when 'en' then 3 else 4 end
      limit 1)`,
    })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .leftJoin(eventStaff, and(eq(eventStaff.eventId, events.id), isNull(eventStaff.revokedAt)))
    .innerJoin(user, or(eq(user.id, organizers.ownerUserId), eq(user.id, eventStaff.userId)))
    .where(
      and(
        inArray(events.id, candidates),
        inArray(organizers.status, ["approved", "suspended"]),
        sql`${user.banned} is not true`,
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id), asc(user.id))
    .limit(PUSH.recipientsPerEvent);

  const drafts: NotificationDraft[] = await Promise.all(
    rows.map(async (row) => {
      const locale = row.locale;
      const t = createTranslator({
        locale,
        messages: await loadMessages(locale),
        namespace: "push.scannerMorning",
      });
      const format = getAppFormatter({ locale, timeZone: row.timezone });
      return {
        userId: row.userId,
        category: "event_day_scanner",
        title: t("title"),
        body: t("body", { title: row.title, time: format.dateTime(row.startsAt, "eventTime") }),
        url: `/${locale}/scan/${row.eventId}`,
        tag: eventTag(row.eventId),
        dedupeKey: `event_day_scanner:${row.eventId}`,
        expiresAt: new Date(Math.min(row.endsAt.getTime(), now.getTime() + PUSH.ttlSeconds * 1000)),
      };
    }),
  );
  if (!drafts.length) return { created: 0, queued: 0 };
  return db.transaction((tx) => enqueueNotifications(tx, drafts, now));
}
