import "server-only";

import { and, inArray, isNull } from "drizzle-orm";
import { v7 } from "uuid";

import type { Database, Transaction } from "@/db";
import {
  notificationPreferences,
  notifications,
  pushOutbox,
  pushSubscriptions,
} from "@/db/schema/notifications";

import { PUSH_PRIORITY } from "../config";
import {
  PREFERENCE_OF,
  PUSH_PREFERENCE_DEFAULTS,
  type PushAction,
  type PushCategory,
} from "./policy";

/** One notification for one user, already in the user's language. */
export type NotificationDraft = {
  userId: string;
  category: PushCategory;
  title: string;
  body: string;
  /** A same-origin path. */
  url: string;
  tag: string;
  /** One notification per user and purpose: `event_day:<registrationId>`. */
  dedupeKey: string;
  actions?: PushAction[];
  /** Not pushed after this (it is still in the list). */
  expiresAt: Date;
  bypassQuietHours?: boolean;
};

const CHUNK = 1_000;

/** Users (of `userIds`) who turned the category off; absent preferences mean defaults. */
async function usersWithCategoryOff(
  tx: Database | Transaction,
  category: PushCategory,
  userIds: string[],
): Promise<Set<string>> {
  const key = PREFERENCE_OF[category];
  const rows = await tx
    .select({ userId: notificationPreferences.userId, enabled: notificationPreferences[key] })
    .from(notificationPreferences)
    .where(inArray(notificationPreferences.userId, userIds));
  const off = new Set(rows.filter((row) => !row.enabled).map((row) => row.userId));
  if (!PUSH_PREFERENCE_DEFAULTS[key]) {
    const on = new Set(rows.filter((row) => row.enabled).map((row) => row.userId));
    for (const userId of userIds) if (!on.has(userId)) off.add(userId);
  }
  return off;
}

/**
 * Writes the in-app notifications and, for users with an active device, their push
 * outbox rows, in the caller's transaction. A category the user turned off writes
 * nothing; a repeated dedupe key is ignored, so re-running sends nothing twice.
 * Bounded by the caller (one batch of recipients). Cron callers pass the run's
 * timestamp so rows are eligible when that run drains the outbox.
 */
export async function enqueueNotifications(
  tx: Database | Transaction,
  drafts: readonly NotificationDraft[],
  readyAt?: Date,
): Promise<{ created: number; queued: number }> {
  let created = 0;
  let queued = 0;
  for (let start = 0; start < drafts.length; start += CHUNK) {
    const chunk = drafts.slice(start, start + CHUNK);
    const userIds = [...new Set(chunk.map((draft) => draft.userId))];
    const offByCategory = new Map<PushCategory, Set<string>>();
    for (const category of new Set(chunk.map((draft) => draft.category)))
      offByCategory.set(category, await usersWithCategoryOff(tx, category, userIds));
    const wanted = chunk.filter((draft) => !offByCategory.get(draft.category)?.has(draft.userId));
    if (wanted.length === 0) continue;

    const byKey = new Map(wanted.map((draft) => [`${draft.userId}\n${draft.dedupeKey}`, draft]));
    const inserted = await tx
      .insert(notifications)
      .values(
        wanted.map((draft) => ({
          id: v7(),
          userId: draft.userId,
          category: draft.category,
          title: draft.title,
          body: draft.body,
          url: draft.url,
          tag: draft.tag,
          dedupeKey: draft.dedupeKey,
        })),
      )
      .onConflictDoNothing({ target: [notifications.userId, notifications.dedupeKey] })
      .returning({
        id: notifications.id,
        userId: notifications.userId,
        dedupeKey: notifications.dedupeKey,
      });
    created += inserted.length;
    if (inserted.length === 0) continue;

    const withDevice = new Set(
      (
        await tx
          .selectDistinct({ userId: pushSubscriptions.userId })
          .from(pushSubscriptions)
          .where(
            and(
              inArray(pushSubscriptions.userId, [...new Set(inserted.map((row) => row.userId))]),
              isNull(pushSubscriptions.revokedAt),
            ),
          )
      ).map((row) => row.userId),
    );
    const rows = inserted.flatMap((row) => {
      const draft = byKey.get(`${row.userId}\n${row.dedupeKey}`);
      if (!draft || !withDevice.has(row.userId)) return [];
      return [
        {
          id: v7(),
          notificationId: row.id,
          userId: row.userId,
          category: draft.category,
          priority: PUSH_PRIORITY[draft.category],
          actions: draft.actions ?? [],
          bypassQuietHours: draft.bypassQuietHours ?? false,
          expiresAt: draft.expiresAt,
          ...(readyAt ? { sendAfter: readyAt } : {}),
        },
      ];
    });
    if (rows.length > 0) {
      await tx.insert(pushOutbox).values(rows);
      queued += rows.length;
    }
  }
  return { created, queued };
}
