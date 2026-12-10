import "server-only";

import { and, asc, eq, gt, inArray, lt, sql } from "drizzle-orm";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import {
  notificationPreferences,
  notifications,
  pushSubscriptions,
} from "@/db/schema/notifications";
import { registrations } from "@/db/schema/registrations";
import { userInterests } from "@/db/schema/user-interests";
import { cardPath } from "@/features/cards/queries";
import { DEFAULT_TIME_ZONE, type Locale, PUSH, REMINDERS } from "@/lib/config";
import { getPathname } from "@/lib/i18n/navigation";
import { logger } from "@/lib/logger";
import { enqueueNotifications, type NotificationDraft } from "@/lib/push/enqueue";
import { eventPagePath, pushTexts, titleIn, type PushTexts } from "@/lib/push/event-notices";
import { eventTag } from "@/lib/push/policy";

import { dueDayPush, forYouWeekend } from "./lib/schedule";

const DAY_MS = 24 * 60 * 60 * 1000;

export type DayPushSummary = { events: number; created: number; forYou: number; batches: number };

type TextCache = Map<string, PushTexts>;
async function textsFor(cache: TextCache, locale: Locale, timeZone: string) {
  const key = `${locale}|${timeZone}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const texts = await pushTexts(locale, timeZone);
  cache.set(key, texts);
  return texts;
}

/** Published events starting within two days (today or tomorrow in any time zone). */
function listCandidates(db: Database, now: Date) {
  return db
    .select({
      id: events.id,
      status: events.status,
      slug: events.slug,
      startsAt: events.startsAt,
      timeZone: events.timezone,
      contentLocale: events.contentLocale,
      isOnline: events.isOnline,
      venueName: events.venueName,
      venueAddress: events.venueAddress,
    })
    .from(events)
    .where(
      and(
        eq(events.status, "published"),
        gt(events.startsAt, now),
        lt(events.startsAt, new Date(now.getTime() + 2 * DAY_MS)),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(REMINDERS.eventsPerRun);
}

/**
 * The "for you" push of the week (Thursdays): users who turned it on and have a device,
 * with the number of published events of the coming weekend in their interests.
 */
async function enqueueForYou(db: Database, now: Date, cache: TextCache): Promise<number> {
  const weekend = forYouWeekend(now, DEFAULT_TIME_ZONE);
  if (!weekend) return 0;
  const rows = await db
    .select({
      userId: notificationPreferences.userId,
      locale: user.locale,
      count: sql<number>`count(distinct ${events.id})::int`,
    })
    .from(notificationPreferences)
    .innerJoin(user, eq(user.id, notificationPreferences.userId))
    .innerJoin(userInterests, eq(userInterests.userId, notificationPreferences.userId))
    .innerJoin(
      events,
      and(
        eq(events.domainId, userInterests.domainId),
        eq(events.status, "published"),
        sql`${events.startsAt} >= ${weekend.from}`,
        lt(events.startsAt, weekend.to),
      ),
    )
    .where(
      and(
        eq(notificationPreferences.forYou, true),
        sql`exists (select 1 from ${pushSubscriptions}
          where ${pushSubscriptions.userId} = ${notificationPreferences.userId}
            and ${pushSubscriptions.revokedAt} is null)`,
      ),
    )
    .groupBy(notificationPreferences.userId, user.locale)
    .orderBy(asc(notificationPreferences.userId))
    .limit(PUSH.forYouUsersPerRun);
  const drafts: NotificationDraft[] = [];
  for (const row of rows) {
    const texts = await textsFor(cache, row.locale, DEFAULT_TIME_ZONE);
    drafts.push({
      userId: row.userId,
      category: "for_you",
      ...texts.forYou(row.count),
      url: `${getPathname({ locale: row.locale, href: "/events" })}?view=for-you`,
      tag: `for-you-${weekend.key}`,
      dedupeKey: `for_you:${weekend.key}`,
      expiresAt: weekend.to,
    });
  }
  return (await enqueueNotifications(db, drafts, now)).created;
}

/**
 * The daily push step, before the outbox drains: the event-day push (with "Open my card"
 * and "Directions") and the day-before push for every confirmed registrant with an
 * account, then the weekly "for you". Keyset batches, bounded per run; rows already
 * written are skipped, so re-running the same day writes nothing new.
 */
export async function enqueueDayNotifications(
  db: Database,
  {
    now,
    batchSize = REMINDERS.batchSize,
    maxRows = REMINDERS.maxPerRun,
  }: { now: Date; batchSize?: number; maxRows?: number },
): Promise<DayPushSummary> {
  const summary: DayPushSummary = { events: 0, created: 0, forYou: 0, batches: 0 };
  const cache: TextCache = new Map();
  const due = (await listCandidates(db, now)).flatMap((event) => {
    const kind = dueDayPush(event, now);
    return kind ? [{ event, kind }] : [];
  });
  summary.events = due.length;
  const titleRows = due.length
    ? await db
        .select({
          eventId: eventTranslations.eventId,
          locale: eventTranslations.locale,
          title: eventTranslations.title,
        })
        .from(eventTranslations)
        .where(
          inArray(
            eventTranslations.eventId,
            due.map(({ event }) => event.id),
          ),
        )
    : [];
  const titles = new Map<string, Map<string, string>>();
  for (const row of titleRows)
    titles.set(row.eventId, (titles.get(row.eventId) ?? new Map()).set(row.locale, row.title));

  let scanned = 0;
  for (const { event, kind } of due) {
    let cursor: string | null = null;
    while (scanned < maxRows) {
      const limit = Math.min(batchSize, maxRows - scanned);
      const rows = await db
        .select({
          id: registrations.id,
          cardToken: registrations.cardToken,
          userId: user.id,
          locale: user.locale,
        })
        .from(registrations)
        .innerJoin(user, eq(user.id, registrations.userId))
        .where(
          and(
            eq(registrations.eventId, event.id),
            eq(registrations.status, "confirmed"),
            cursor ? gt(registrations.id, cursor) : undefined,
            sql`not exists (select 1 from ${notifications}
              where ${notifications.userId} = ${user.id}
                and ${notifications.dedupeKey} = ${`${kind}:`} || ${registrations.id}::text)`,
          ),
        )
        .orderBy(asc(registrations.id))
        .limit(limit);
      summary.batches += 1;
      scanned += rows.length;
      const drafts: NotificationDraft[] = [];
      for (const row of rows) {
        const texts = await textsFor(cache, row.locale, event.timeZone);
        const title = titleIn(titles.get(event.id) ?? new Map(), row.locale, event.contentLocale);
        const card = cardPath(row.locale, row.cardToken);
        const venue = event.isOnline ? null : (event.venueName ?? event.venueAddress ?? "");
        drafts.push({
          userId: row.userId,
          category: kind,
          ...(kind === "event_day"
            ? texts.eventDay(title, event.startsAt, venue)
            : texts.reminder(title, event.startsAt)),
          url: card,
          tag: eventTag(event.id),
          dedupeKey: `${kind}:${row.id}`,
          actions:
            kind === "event_day"
              ? [
                  { action: "card", title: texts.actions.card, url: card },
                  ...(event.isOnline
                    ? []
                    : [
                        {
                          action: "directions",
                          title: texts.actions.directions,
                          url: eventPagePath(row.locale, event.slug),
                        },
                      ]),
                ]
              : [],
          expiresAt: event.startsAt,
        });
      }
      if (drafts.length > 0)
        summary.created += (await enqueueNotifications(db, drafts, now)).created;
      const last = rows.at(-1);
      if (rows.length < limit || !last) break;
      cursor = last.id;
    }
  }
  summary.forYou = await enqueueForYou(db, now, cache);
  logger.info("day_notifications_enqueued", summary);
  return summary;
}
