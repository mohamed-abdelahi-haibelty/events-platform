import { and, asc, eq, isNull, or } from "drizzle-orm";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";

import { ADMIN, DEFAULT_LOCALE } from "../config";
import { enqueue } from "../email/outbox";
import { enqueueNotifications } from "../push/enqueue";
import { adminQueueDraft } from "./queue-push";
import { countAdminQueues } from "./queues";

/**
 * The daily summary for administrators (daily cron): one email and notice per active administrator
 * per day, only when a queue has work, with the count per queue. The dedupe key holds
 * the UTC day, so a second run on the same day queues nothing.
 */
export async function sendAdminDailySummary(db: Database, now: Date) {
  const queues = (await countAdminQueues(db)).filter((queue) => queue.count > 0);
  const waiting = queues.reduce((total, queue) => total + queue.count, 0);
  if (waiting === 0) return { waiting: 0, queued: 0 };
  const admins = await db
    .select({ id: user.id, email: user.email, locale: user.locale })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))))
    .orderBy(asc(user.id))
    .limit(ADMIN.summaryMaxRecipients);
  const day = now.toISOString().slice(0, 10);
  const payload = { queues: queues.map(({ key, count }) => ({ key, count })) };
  let queued = 0;
  for (const admin of admins) {
    const result = await enqueue(db, "admin-daily-summary", admin.email, payload, {
      locale: admin.locale ?? DEFAULT_LOCALE,
      priority: "notice",
      dedupeKey: `admin-summary:${admin.id}:${day}`,
      sendAfter: now,
    });
    if (result.queued) queued += 1;
  }
  const drafts = await Promise.all(
    admins.map(({ id, locale }) => adminQueueDraft({ id, locale }, queues, waiting, day, now)),
  );
  if (drafts.length) await db.transaction((tx) => enqueueNotifications(tx, drafts, now));
  return { waiting, queued };
}
