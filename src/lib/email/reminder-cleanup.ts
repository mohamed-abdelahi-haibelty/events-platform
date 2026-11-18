import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { emailOutbox } from "@/db/schema/email";
import { registrations } from "@/db/schema/registrations";

/** One reminder of each kind per registration, whatever the number of runs. */
export const reminderKey = (kind: "d3" | "d1", registrationId: string) =>
  `reminder:${kind}:${registrationId}`;

/** The registration id inside a `reminder:<kind>:<registrationId>` key. */
const keyRegistration = sql`split_part(${emailOutbox.dedupeKey}, ':', 3)`;

/**
 * Removes reminders not sent yet, inside the caller's transaction: of one registration
 * (cancelled), of every registration of an event (cancelled event) or of a user (turned
 * reminders off). Sent ones stay as history.
 */
export async function dropQueuedReminders(
  tx: Database | Transaction,
  target: { registrationId: string } | { eventId: string } | { userId: string },
): Promise<number> {
  const queued = and(eq(emailOutbox.template, "reminder"), eq(emailOutbox.status, "queued"));
  const where =
    "registrationId" in target
      ? and(
          queued,
          inArray(emailOutbox.dedupeKey, [
            reminderKey("d3", target.registrationId),
            reminderKey("d1", target.registrationId),
          ]),
        )
      : and(
          queued,
          sql`${keyRegistration} in (select ${registrations.id}::text from ${registrations} where ${
            "eventId" in target
              ? eq(registrations.eventId, target.eventId)
              : eq(registrations.userId, target.userId)
          })`,
        );
  const deleted = await tx.delete(emailOutbox).where(where).returning({ id: emailOutbox.id });
  return deleted.length;
}
