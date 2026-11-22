import "server-only";

import { and, count, desc, eq, exists, isNull, or, sql } from "drizzle-orm";

import {
  notificationPreferences,
  notifications,
  pushSubscriptions,
} from "@/db/schema/notifications";
import { user } from "@/db/schema/auth";
import { eventStaff } from "@/db/schema/event-staff";
import { organizers } from "@/db/schema/organizers";
import { requireUser } from "@/lib/authz";
import { PUSH } from "@/lib/config";
import { PUSH_PREFERENCE_DEFAULTS } from "@/lib/push/policy";
import { vapidKeys } from "@/lib/push/send";

import type { PushPreferences } from "./schemas";

const DEFAULT_PREFERENCES: PushPreferences = {
  eventDay: PUSH_PREFERENCE_DEFAULTS.eventDay,
  eventUpdates: PUSH_PREFERENCE_DEFAULTS.eventUpdates,
  cardUpdated: PUSH_PREFERENCE_DEFAULTS.cardUpdated,
  forYou: PUSH_PREFERENCE_DEFAULTS.forYou,
  quietStart: PUSH.defaultQuietHours.start,
  quietEnd: PUSH.defaultQuietHours.end,
};

/** The environment's public VAPID key for `pushManager.subscribe`, or null (push off). */
export function getPushPublicKey(): string | null {
  return vapidKeys()?.publicKey ?? null;
}

async function ownPreferences(userId: string) {
  const { db } = await import("@/db");
  const [row] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  return row ?? null;
}

/** The sheet's history (for the "not now" spacing) and the public key. */
export async function getPushPromptContext() {
  const actor = await requireUser();
  if (!actor.ok) return null;
  const row = await ownPreferences(actor.value.userId);
  return {
    publicKey: getPushPublicKey(),
    dismissCount: row?.pushPromptDismissCount ?? 0,
    dismissedAt: row?.pushPromptDismissedAt?.toISOString() ?? null,
  };
}

/** Account → Notifications: the switches, quiet hours and the active devices. */
export async function getNotificationSettings() {
  const actor = await requireUser();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [row, devices, [roles]] = await Promise.all([
    ownPreferences(actor.value.userId),
    db
      .select({
        id: pushSubscriptions.id,
        endpoint: pushSubscriptions.endpoint,
        label: pushSubscriptions.userAgentLabel,
        createdAt: pushSubscriptions.createdAt,
        lastSuccessAt: pushSubscriptions.lastSuccessAt,
      })
      .from(pushSubscriptions)
      .where(
        and(eq(pushSubscriptions.userId, actor.value.userId), isNull(pushSubscriptions.revokedAt)),
      )
      .orderBy(desc(pushSubscriptions.createdAt))
      .limit(PUSH.maxDevicesPerUser),
    db
      .select({
        organizer: sql<boolean>`${exists(
          db
            .select({ id: organizers.id })
            .from(organizers)
            .where(eq(organizers.ownerUserId, user.id)),
        )}`,
        scanAgent: sql<boolean>`${exists(
          db
            .select({ id: eventStaff.id })
            .from(eventStaff)
            .where(
              and(
                isNull(eventStaff.revokedAt),
                or(
                  eq(eventStaff.userId, user.id),
                  and(
                    isNull(eventStaff.userId),
                    eq(user.emailVerified, true),
                    eq(eventStaff.email, sql`lower(${user.email})`),
                  ),
                ),
              ),
            ),
        )}`,
      })
      .from(user)
      .where(eq(user.id, actor.value.userId))
      .limit(1),
  ]);
  const preferences: PushPreferences = row
    ? {
        eventDay: row.eventDay,
        eventUpdates: row.eventUpdates,
        cardUpdated: row.cardUpdated,
        forYou: row.forYou,
        quietStart: row.quietStart.slice(0, 5),
        quietEnd: row.quietEnd.slice(0, 5),
      }
    : DEFAULT_PREFERENCES;
  return {
    publicKey: getPushPublicKey(),
    preferences: {
      ...preferences,
      ...(roles?.organizer
        ? {
            orgAccountEvents: row?.orgAccountEvents ?? PUSH_PREFERENCE_DEFAULTS.orgAccountEvents,
            orgCapacity: row?.orgCapacity ?? PUSH_PREFERENCE_DEFAULTS.orgCapacity,
            orgDailyRegistrations:
              row?.orgDailyRegistrations ?? PUSH_PREFERENCE_DEFAULTS.orgDailyRegistrations,
            orgActions: row?.orgActions ?? PUSH_PREFERENCE_DEFAULTS.orgActions,
          }
        : {}),
      ...(roles?.organizer || roles?.scanAgent
        ? {
            eventDayScanner: row?.eventDayScanner ?? PUSH_PREFERENCE_DEFAULTS.eventDayScanner,
          }
        : {}),
      ...(roles?.scanAgent
        ? { scanInvite: row?.scanInvite ?? PUSH_PREFERENCE_DEFAULTS.scanInvite }
        : {}),
      ...(actor.value.role === "admin"
        ? { adminQueue: row?.adminQueue ?? PUSH_PREFERENCE_DEFAULTS.adminQueue }
        : {}),
    },
    devices: devices.map((device) => ({
      id: device.id,
      endpoint: device.endpoint,
      label: device.label,
      createdAt: device.createdAt.toISOString(),
      lastSuccessAt: device.lastSuccessAt?.toISOString() ?? null,
    })),
  };
}

/** The in-app list, newest first (bounded; older than 30 days are purged). */
export async function listNotifications(limit: number = PUSH.listLimit) {
  const actor = await requireUser();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: notifications.id,
      title: notifications.title,
      body: notifications.body,
      url: notifications.url,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .where(eq(notifications.userId, actor.value.userId))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    url: row.url,
    unread: row.readAt === null,
    createdAt: row.createdAt.toISOString(),
  }));
}
export type NotificationItem = NonNullable<Awaited<ReturnType<typeof listNotifications>>>[number];

export async function countUnreadNotifications(): Promise<number> {
  const actor = await requireUser();
  if (!actor.ok) return 0;
  const { db } = await import("@/db");
  const [row] = await db
    .select({ total: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, actor.value.userId), isNull(notifications.readAt)));
  return row?.total ?? 0;
}
