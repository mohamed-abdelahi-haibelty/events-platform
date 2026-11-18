import "server-only";

import { and, asc, eq, gt, sql } from "drizzle-orm";
import { v7 } from "uuid";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { emailOutbox } from "@/db/schema/email";
import { events, eventTranslations } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";

import { EMAIL_PRIORITY, EVENT_CANCELLATION } from "../config";
import { dropQueuedReminders } from "./reminder-cleanup";
import { eventCancelledPayloadSchema } from "./templates/event-cancelled";

/** One `event-cancelled` email per registration: a second call never sends another. */
export const eventCancelledKey = (registrationId: string) => `event-cancelled:${registrationId}`;

/**
 * Queues the `event-cancelled` email for confirmed registrants of cancelled events that
 * have not ended and were not told yet (no outbox row with their key): one bounded
 * select, then one insert. Low priority: the outbox sends them as the daily budget
 * allows, across days if needed. `eventId` limits it to one event.
 */
export async function queueEventCancelledEmails(
  db: Database | Transaction,
  { now, limit, eventId }: { now: Date; limit: number; eventId?: string },
): Promise<{ queued: number }> {
  const rows = await db
    .select({
      registrationId: registrations.id,
      email: user.email,
      locale: user.locale,
      startsAt: events.startsAt,
      timeZone: events.timezone,
      // The title in the registrant's language, else the event's own, else any.
      title: sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
        where ${eventTranslations.eventId} = ${events.id}
        order by case ${eventTranslations.locale} when ${user.locale} then 0
          when ${events.contentLocale} then 1 else 2 end, ${eventTranslations.locale}
        limit 1)`,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .innerJoin(user, eq(user.id, registrations.userId))
    .where(
      and(
        eventId ? eq(registrations.eventId, eventId) : undefined,
        eq(registrations.status, "confirmed"),
        eq(events.status, "cancelled"),
        gt(events.endsAt, now),
        sql`not exists (select 1 from ${emailOutbox}
          where ${emailOutbox.dedupeKey} = 'event-cancelled:' || ${registrations.id})`,
      ),
    )
    .orderBy(asc(registrations.id))
    .limit(limit);
  if (rows.length === 0) return { queued: 0 };

  const inserted = await db
    .insert(emailOutbox)
    .values(
      rows.map((row) => ({
        id: v7(),
        toAddress: row.email,
        template: "event-cancelled",
        payload: eventCancelledPayloadSchema.parse({
          eventTitle: row.title,
          startsAt: row.startsAt.toISOString(),
          timeZone: row.timeZone,
        }),
        locale: row.locale,
        priority: EMAIL_PRIORITY.bulk,
        dedupeKey: eventCancelledKey(row.registrationId),
      })),
    )
    .onConflictDoNothing({ target: emailOutbox.dedupeKey })
    .returning({ id: emailOutbox.id });
  return { queued: inserted.length };
}

/**
 * The event was just cancelled (inside the cancelling transaction): queue the first
 * `EVENT_CANCELLATION.requestBatch` emails now; the daily job queues any remainder.
 * Reminders not sent yet are removed.
 */
export async function notifyEventCancelled(
  tx: Transaction,
  eventId: string,
  now: Date = new Date(),
) {
  await dropQueuedReminders(tx, { eventId });
  return queueEventCancelledEmails(tx, { eventId, now, limit: EVENT_CANCELLATION.requestBatch });
}
