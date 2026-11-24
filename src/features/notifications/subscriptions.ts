import "server-only";

import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";

import type { Database } from "@/db";
import { pushSubscriptions } from "@/db/schema/notifications";
import { type Locale, PUSH } from "@/lib/config";

/**
 * Saves this browser's subscription for the user (a renewed one replaces the old
 * endpoint). Another account on the same browser can move an existing endpoint by
 * presenting its current subscription keys. Beyond `PUSH.maxDevicesPerUser` active devices the oldest are revoked.
 */
export async function savePushSubscription(
  db: Database,
  input: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    label: string;
    locale: Locale;
    timeZone: string;
    oldEndpoint?: string | null;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [saved] = await tx
      .insert(pushSubscriptions)
      .values({
        userId: input.userId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgentLabel: input.label,
        locale: input.locale,
        timeZone: input.timeZone,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId: input.userId,
          p256dh: input.p256dh,
          auth: input.auth,
          userAgentLabel: input.label,
          locale: input.locale,
          timeZone: input.timeZone,
          failureCount: 0,
          revokedAt: null,
        },
        setWhere: or(
          eq(pushSubscriptions.userId, input.userId),
          and(eq(pushSubscriptions.auth, input.auth), eq(pushSubscriptions.p256dh, input.p256dh)),
        ),
      })
      .returning({ id: pushSubscriptions.id });
    if (!saved) return { id: null };
    if (input.oldEndpoint && input.oldEndpoint !== input.endpoint)
      await tx
        .update(pushSubscriptions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(pushSubscriptions.endpoint, input.oldEndpoint),
            eq(pushSubscriptions.userId, input.userId),
          ),
        );
    const active = await tx
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, input.userId), isNull(pushSubscriptions.revokedAt)))
      .orderBy(asc(pushSubscriptions.createdAt))
      .limit(PUSH.maxDevicesPerUser * 2);
    const others = active.filter((row) => row.id !== saved.id);
    const excess = others.slice(0, Math.max(0, active.length - PUSH.maxDevicesPerUser));
    if (excess.length > 0)
      await tx
        .update(pushSubscriptions)
        .set({ revokedAt: now })
        .where(
          inArray(
            pushSubscriptions.id,
            excess.map((row) => row.id),
          ),
        );
    return saved;
  });
}

/** Revokes one of the user's devices, by endpoint (this browser) or by id (the list). */
export async function revokePushSubscription(
  db: Database,
  userId: string,
  target: { endpoint: string } | { id: string },
  now: Date = new Date(),
): Promise<boolean> {
  const rows = await db
    .update(pushSubscriptions)
    .set({ revokedAt: now })
    .where(
      and(
        eq(pushSubscriptions.userId, userId),
        isNull(pushSubscriptions.revokedAt),
        "endpoint" in target
          ? eq(pushSubscriptions.endpoint, target.endpoint)
          : eq(pushSubscriptions.id, target.id),
      ),
    )
    .returning({ id: pushSubscriptions.id });
  return rows.length > 0;
}
