import "server-only";

import { and, asc, desc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  notificationPreferences,
  notifications,
  pushOutbox,
  pushSubscriptions,
} from "@/db/schema/notifications";

import { PUSH } from "../config";
import { nextAttempt } from "../email/retry";
import { logger } from "../logger";
import {
  buildPushPayload,
  decidePush,
  isCapExempt,
  PREFERENCE_OF,
  PUSH_PREFERENCE_DEFAULTS,
  startOfLocalDay,
  type PushAction,
  type PushCategory,
} from "./policy";
import { defaultPushTransport, type PushTransport } from "./send";

export type PushDrainSummary = {
  processed: number;
  sent: number;
  delayed: number;
  skipped: number;
  retried: number;
  failed: number;
  /** Devices revoked because the push service no longer knows them. */
  revoked: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

type Claimed = {
  id: string;
  userId: string;
  category: PushCategory;
  attempts: number;
  actions: unknown;
  bypassQuietHours: boolean;
  expiresAt: Date;
  notificationId: string;
};

/** Claims due rows (a lease on `send_after`), so concurrent drains never share a row. */
async function claimDue(limit: number, now: Date): Promise<Claimed[]> {
  const due = db
    .select({ id: pushOutbox.id })
    .from(pushOutbox)
    .where(and(eq(pushOutbox.status, "queued"), lte(pushOutbox.sendAfter, now)))
    .orderBy(asc(pushOutbox.priority), asc(pushOutbox.sendAfter), asc(pushOutbox.id))
    .limit(limit)
    .for("update", { skipLocked: true });
  return db
    .update(pushOutbox)
    .set({
      attempts: sql`${pushOutbox.attempts} + 1`,
      sendAfter: new Date(now.getTime() + PUSH.claimLeaseSeconds * 1000),
    })
    .where(inArray(pushOutbox.id, due))
    .returning({
      id: pushOutbox.id,
      userId: pushOutbox.userId,
      category: pushOutbox.category,
      attempts: pushOutbox.attempts,
      actions: pushOutbox.actions,
      bypassQuietHours: pushOutbox.bypassQuietHours,
      expiresAt: pushOutbox.expiresAt,
      notificationId: pushOutbox.notificationId,
    });
}

/** Everything the rules need about the claimed rows' users, in four bounded queries. */
async function loadContext(rows: Claimed[], now: Date) {
  const userIds = [...new Set(rows.map((row) => row.userId))];
  const [preferences, devices, recent, texts] = await Promise.all([
    db
      .select()
      .from(notificationPreferences)
      .where(inArray(notificationPreferences.userId, userIds)),
    db
      .select({
        id: pushSubscriptions.id,
        userId: pushSubscriptions.userId,
        endpoint: pushSubscriptions.endpoint,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
        timeZone: pushSubscriptions.timeZone,
      })
      .from(pushSubscriptions)
      .where(and(inArray(pushSubscriptions.userId, userIds), isNull(pushSubscriptions.revokedAt)))
      .orderBy(desc(pushSubscriptions.createdAt))
      .limit(userIds.length * PUSH.maxDevicesPerUser),
    db
      .select({
        userId: pushOutbox.userId,
        category: pushOutbox.category,
        sentAt: pushOutbox.sentAt,
      })
      .from(pushOutbox)
      .where(
        and(
          inArray(pushOutbox.userId, userIds),
          eq(pushOutbox.status, "sent"),
          gt(pushOutbox.sentAt, new Date(now.getTime() - 2 * DAY_MS)),
        ),
      ),
    db
      .select({
        id: notifications.id,
        title: notifications.title,
        body: notifications.body,
        url: notifications.url,
        tag: notifications.tag,
      })
      .from(notifications)
      .where(
        inArray(
          notifications.id,
          rows.map((row) => row.notificationId),
        ),
      ),
  ]);
  const devicesByUser = new Map<string, typeof devices>();
  for (const device of devices)
    devicesByUser.set(device.userId, [...(devicesByUser.get(device.userId) ?? []), device]);
  return {
    preferences: new Map(preferences.map((row) => [row.userId, row])),
    devicesByUser,
    recent,
    texts: new Map(texts.map((row) => [row.id, row])),
  };
}

/**
 * Sends due web push, service information first, to every active device of each user,
 * following the sending rules (`decidePush`): category, quiet hours, daily cap, expiry.
 * Bounded by `limit`. Without VAPID keys nothing is sent and rows stay queued.
 */
export async function drainPushOutbox({
  limit,
  now = new Date(),
  transport,
}: {
  limit: number;
  now?: Date;
  transport?: PushTransport;
}): Promise<PushDrainSummary> {
  const summary: PushDrainSummary = {
    processed: 0,
    sent: 0,
    delayed: 0,
    skipped: 0,
    retried: 0,
    failed: 0,
    revoked: 0,
  };
  const send = transport ?? (await defaultPushTransport());
  if (!send) return summary;
  const rows = await claimDue(limit, now);
  summary.processed = rows.length;
  if (rows.length === 0) return summary;
  const context = await loadContext(rows, now);
  const sentByCategory = new Map<PushCategory, number>();

  for (const row of rows) {
    const preference = context.preferences.get(row.userId);
    const devices = context.devicesByUser.get(row.userId) ?? [];
    const timeZone = devices[0]?.timeZone ?? "UTC";
    const dayStart = startOfLocalDay(now, timeZone);
    const sentToday = context.recent.filter(
      (entry) =>
        entry.userId === row.userId &&
        !isCapExempt(entry.category) &&
        entry.sentAt !== null &&
        entry.sentAt >= dayStart,
    ).length;
    const decision = decidePush({
      category: row.category,
      now,
      expiresAt: row.expiresAt,
      bypassQuietHours: row.bypassQuietHours,
      categoryEnabled: preference
        ? preference[PREFERENCE_OF[row.category]]
        : PUSH_PREFERENCE_DEFAULTS[PREFERENCE_OF[row.category]],
      quiet: {
        start: preference?.quietStart.slice(0, 5) ?? PUSH.defaultQuietHours.start,
        end: preference?.quietEnd.slice(0, 5) ?? PUSH.defaultQuietHours.end,
      },
      timeZone,
      activeSubscriptions: devices.length,
      sentToday,
    });
    if (decision.kind === "delay") {
      await db
        .update(pushOutbox)
        .set({ sendAfter: decision.until, attempts: sql`${pushOutbox.attempts} - 1` })
        .where(eq(pushOutbox.id, row.id));
      summary.delayed += 1;
      continue;
    }
    if (decision.kind === "skip") {
      await db
        .update(pushOutbox)
        .set({ status: "skipped", lastError: decision.reason })
        .where(eq(pushOutbox.id, row.id));
      summary.skipped += 1;
      continue;
    }
    const text = context.texts.get(row.notificationId);
    if (!text) continue;
    const payload = JSON.stringify(
      buildPushPayload({
        ...text,
        id: row.notificationId,
        actions: Array.isArray(row.actions) ? (row.actions as PushAction[]) : [],
      }),
    );
    let delivered = false;
    let lastFailure: { kind: "retryable" | "permanent"; reason: string } | null = null;
    for (const device of devices) {
      const result = await send(device, payload);
      if (result.status === "sent") {
        delivered = true;
        await db
          .update(pushSubscriptions)
          .set({ lastSuccessAt: now, failureCount: 0 })
          .where(eq(pushSubscriptions.id, device.id));
      } else if (result.status === "gone") {
        await db
          .update(pushSubscriptions)
          .set({ revokedAt: now })
          .where(eq(pushSubscriptions.id, device.id));
        summary.revoked += 1;
      } else {
        lastFailure = { kind: result.kind, reason: result.reason };
        await db
          .update(pushSubscriptions)
          .set({ failureCount: sql`least(${pushSubscriptions.failureCount} + 1, 1000)` })
          .where(eq(pushSubscriptions.id, device.id));
      }
    }
    if (delivered) {
      await db
        .update(pushOutbox)
        .set({ status: "sent", sentAt: now, lastError: null })
        .where(eq(pushOutbox.id, row.id));
      context.recent.push({ userId: row.userId, category: row.category, sentAt: now });
      sentByCategory.set(row.category, (sentByCategory.get(row.category) ?? 0) + 1);
      summary.sent += 1;
      continue;
    }
    const next = lastFailure
      ? nextAttempt(row.attempts, lastFailure.kind, now)
      : { status: "failed" as const };
    await db
      .update(pushOutbox)
      .set({
        status: next.status,
        lastError: lastFailure?.reason ?? "no_device",
        ...(next.status === "queued" ? { sendAfter: next.sendAfter } : {}),
      })
      .where(eq(pushOutbox.id, row.id));
    summary[next.status === "queued" ? "retried" : "failed"] += 1;
  }
  if (summary.sent > 0) {
    const { trackServer } = await import("../analytics/server");
    for (const [category, count] of sentByCategory)
      trackServer(null, "push_sent", { category, count });
  }
  if (summary.failed > 0 || summary.revoked > 0)
    logger.warn("push_send_failed", { failed: summary.failed, revoked: summary.revoked });
  return summary;
}
