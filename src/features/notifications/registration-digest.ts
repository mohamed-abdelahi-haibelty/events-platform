import "server-only";

import { and, asc, count, eq, gte, sql } from "drizzle-orm";
import { createTranslator } from "next-intl";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { notificationPreferences } from "@/db/schema/notifications";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { PUSH, REMINDERS } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { loadMessages } from "@/lib/i18n/messages";
import { enqueueNotifications, type NotificationDraft } from "@/lib/push/enqueue";
import { eventTag } from "@/lib/push/policy";

const DAY_MS = 24 * 60 * 60 * 1000;

/** One digest per event with new registrations yesterday in the event's time zone. */
export async function enqueueRegistrationDigests(db: Database, now: Date) {
  const localDay = sql`(${now.toISOString()}::timestamptz at time zone ${events.timezone})::date`;
  const yesterday = sql`(${localDay} - 1)`;
  const registeredOn = sql`(${registrations.createdAt} at time zone ${events.timezone})::date`;
  const rows = await db
    .select({
      eventId: events.id,
      userId: user.id,
      locale: user.locale,
      day: sql<string>`${yesterday}::text`,
      total: events.registeredCount,
      added: count(),
      title: sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
      where ${eventTranslations.eventId} = ${events.id}
      order by case ${eventTranslations.locale} when ${user.locale} then 0
        when ${events.contentLocale} then 1 when 'fr' then 2 when 'en' then 3 else 4 end
      limit 1)`,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .innerJoin(user, eq(user.id, organizers.ownerUserId))
    .innerJoin(notificationPreferences, eq(notificationPreferences.userId, user.id))
    .where(
      and(
        // Use the creation index first, then the exact local day (including DST).
        gte(registrations.createdAt, new Date(now.getTime() - 3 * DAY_MS)),
        sql`${registeredOn} = ${yesterday}`,
        eq(notificationPreferences.orgDailyRegistrations, true),
        sql`${user.banned} is not true`,
      ),
    )
    .groupBy(events.id, user.id)
    .orderBy(asc(events.id))
    .limit(REMINDERS.eventsPerRun);
  const drafts: NotificationDraft[] = await Promise.all(
    rows.map(async (row) => {
      const locale = row.locale;
      const format = getAppFormatter({ locale });
      const t = createTranslator({
        locale,
        messages: await loadMessages(locale),
        namespace: "push.dailyRegistrations",
      });
      return {
        userId: row.userId,
        category: "org_daily_registrations",
        title: t("title", { amount: format.number(row.added), count: row.added }),
        body: t("body", { title: row.title, total: format.number(row.total) }),
        url: `/${locale}/organizer/events/${row.eventId}/overview`,
        tag: eventTag(row.eventId),
        dedupeKey: `org_daily_registrations:${row.eventId}:${row.day}`,
        expiresAt: new Date(now.getTime() + PUSH.ttlSeconds * 1000),
      };
    }),
  );
  if (!drafts.length) return { created: 0, queued: 0 };
  return db.transaction((tx) => enqueueNotifications(tx, drafts, now));
}
