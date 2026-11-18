"use server";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { headers } from "next/headers";

import { notificationPreferences, notifications, pushOutbox } from "@/db/schema/notifications";
import { requireUser } from "@/lib/authz";
import { PUSH } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { fail, ok } from "@/lib/errors/result";
import { PREFERENCE_OF, PUSH_CATEGORIES } from "@/lib/push/policy";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";

import { deviceLabel } from "./lib/device-label";
import {
  emptySchema,
  pushDeviceSchema,
  pushEndpointSchema,
  pushPreferencesSchema,
  subscribePushSchema,
} from "./schemas";
import { revokePushSubscription, savePushSubscription } from "./subscriptions";

async function allowSubscribe(userId: string) {
  const { db } = await import("@/db");
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const key = rateLimitKey("push-subscribe", userId, secret);
  return (await consumeRateLimit(db, key, PUSH.subscribesPerHour, 3600)).allowed;
}

/** Saves this browser's subscription after the person tapped "Activer" and allowed it. */
export const subscribePushAction = createSafeAction({
  name: "notifications.subscribe",
  schema: subscribePushSchema,
  guard: requireUser,
  async handler({ subscription, timeZone }, { userId, locale }) {
    if (!userId) return fail("UNAUTHENTICATED");
    if (!(await allowSubscribe(userId))) return fail("RATE_LIMITED");
    const { db } = await import("@/db");
    await savePushSubscription(db, {
      userId,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      label: deviceLabel((await headers()).get("user-agent")),
      locale,
      timeZone,
    });
    return ok({ subscribed: true });
  },
});

/** "Désactiver" on this device: the browser unsubscribes, the server forgets it. */
export const unsubscribePushAction = createSafeAction({
  name: "notifications.unsubscribe",
  schema: pushEndpointSchema,
  guard: requireUser,
  async handler({ endpoint }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    return ok({ removed: await revokePushSubscription(db, userId, { endpoint }) });
  },
});

/** Removes a device from the list (any of the user's own). */
export const removePushDeviceAction = createSafeAction({
  name: "notifications.removeDevice",
  schema: pushDeviceSchema,
  guard: requireUser,
  async handler({ deviceId }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const removed = await revokePushSubscription(db, userId, { id: deviceId });
    return removed ? ok({ removed }) : fail("NOT_FOUND");
  },
});

/** "Pas maintenant": counted, so the sheet waits 30 days and stops after three. */
export const dismissPushPromptAction = createSafeAction({
  name: "notifications.dismissPrompt",
  schema: emptySchema,
  guard: requireUser,
  async handler(_input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const now = new Date();
    await db
      .insert(notificationPreferences)
      .values({ userId, pushPromptDismissCount: 1, pushPromptDismissedAt: now })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: {
          pushPromptDismissCount: sql`least(${notificationPreferences.pushPromptDismissCount} + 1, 100)`,
          pushPromptDismissedAt: now,
        },
      });
    return ok({ dismissed: true });
  },
});

/**
 * The category switches and quiet hours. A switch turned off removes that category's
 * notifications not pushed yet.
 */
export const savePushPreferencesAction = createSafeAction({
  name: "notifications.savePreferences",
  schema: pushPreferencesSchema,
  guard: requireUser,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const off = PUSH_CATEGORIES.filter((category) => !input[PREFERENCE_OF[category]]);
    await db.transaction(async (tx) => {
      await tx
        .insert(notificationPreferences)
        .values({ userId, ...input })
        .onConflictDoUpdate({ target: notificationPreferences.userId, set: input });
      if (off.length > 0)
        await tx
          .delete(pushOutbox)
          .where(
            and(
              eq(pushOutbox.userId, userId),
              eq(pushOutbox.status, "queued"),
              inArray(pushOutbox.category, off),
            ),
          );
    });
    return ok(input);
  },
});

export const markAllNotificationsReadAction = createSafeAction({
  name: "notifications.markAllRead",
  schema: emptySchema,
  guard: requireUser,
  async handler(_input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const rows = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return ok({ marked: rows.length });
  },
});

/** The desktop panel: the latest few, loaded when it opens. */
export const listRecentNotificationsAction = createSafeAction({
  name: "notifications.listRecent",
  schema: emptySchema,
  guard: requireUser,
  async handler(_input, { locale }) {
    const [{ listNotifications, countUnreadNotifications }, { presentNotifications }] =
      await Promise.all([import("./queries"), import("./present")]);
    const [items, unread] = await Promise.all([
      listNotifications(PUSH.panelLimit),
      countUnreadNotifications(),
    ]);
    return ok({ items: presentNotifications(items ?? [], locale, new Date()), unread });
  },
});
