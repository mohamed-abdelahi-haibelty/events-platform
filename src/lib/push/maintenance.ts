import "server-only";

import { and, inArray, isNotNull, lt, ne } from "drizzle-orm";

import { db } from "@/db";
import { notifications, pushOutbox, pushSubscriptions } from "@/db/schema/notifications";

import { PUSH } from "../config";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes in-app notifications older than `PUSH.keepDays` (their outbox rows go with
 * them), finished outbox rows and revoked devices past the retention. Each bounded.
 */
export async function purgePush(now: Date = new Date()) {
  const keepCutoff = new Date(now.getTime() - PUSH.keepDays * DAY_MS);
  const retentionCutoff = new Date(now.getTime() - PUSH.retentionDays * DAY_MS);
  const old = await db
    .delete(notifications)
    .where(
      inArray(
        notifications.id,
        db
          .select({ id: notifications.id })
          .from(notifications)
          .where(lt(notifications.createdAt, keepCutoff))
          .limit(PUSH.purgeBatchSize),
      ),
    )
    .returning({ id: notifications.id });
  const finished = await db
    .delete(pushOutbox)
    .where(
      inArray(
        pushOutbox.id,
        db
          .select({ id: pushOutbox.id })
          .from(pushOutbox)
          .where(and(ne(pushOutbox.status, "queued"), lt(pushOutbox.updatedAt, retentionCutoff)))
          .limit(PUSH.purgeBatchSize),
      ),
    )
    .returning({ id: pushOutbox.id });
  const revoked = await db
    .delete(pushSubscriptions)
    .where(
      inArray(
        pushSubscriptions.id,
        db
          .select({ id: pushSubscriptions.id })
          .from(pushSubscriptions)
          .where(
            and(
              isNotNull(pushSubscriptions.revokedAt),
              lt(pushSubscriptions.revokedAt, retentionCutoff),
            ),
          )
          .limit(PUSH.purgeBatchSize),
      ),
    )
    .returning({ id: pushSubscriptions.id });
  return { notifications: old.length, outbox: finished.length, devices: revoked.length };
}
