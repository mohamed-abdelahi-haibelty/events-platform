import { and, count, eq, inArray, isNotNull, or } from "drizzle-orm";

import type { Database } from "@/db";
import { eventClaims } from "@/db/schema/claims";
import { events } from "@/db/schema/events";
import { optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";

/**
 * Every administrator queue with work waiting. The console's overview and the daily
 * summary email both read this list; a later queue (moderation, claims…) adds an
 * entry here, with its key in `ADMIN_QUEUE_KEYS` and its labels in the catalogues.
 */
export const ADMIN_QUEUE_KEYS = ["organizers", "moderation", "claims", "options"] as const;
export type AdminQueueKey = (typeof ADMIN_QUEUE_KEYS)[number];

type AdminQueue = {
  key: AdminQueueKey;
  /** The queue's console page; `null` until that page is built. */
  path: "/admin/organizers" | "/admin/moderation" | "/admin/events" | "/admin/options" | null;
  /** Items waiting for an administrator (one bounded aggregate query). */
  count: (db: Database) => Promise<number>;
};

export const ADMIN_QUEUES: readonly AdminQueue[] = [
  {
    key: "organizers",
    path: "/admin/organizers",
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(organizers)
        .where(eq(organizers.status, "pending"));
      return row?.value ?? 0;
    },
  },
  {
    // New submissions and published events whose date or venue changed.
    key: "moderation",
    path: "/admin/moderation",
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(events)
        .where(
          or(
            eq(events.status, "submitted"),
            and(eq(events.status, "published"), isNotNull(events.recheckRequestedAt)),
          ),
        );
      return row?.value ?? 0;
    },
  },
  {
    // Claims of events added by the platform, waiting for a decision.
    key: "claims",
    path: "/admin/events",
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(eventClaims)
        .where(eq(eventClaims.status, "pending"));
      return row?.value ?? 0;
    },
  },
  {
    // Paid options waiting for an administrator: to quote, to record payment, to activate
    // (the options queue's "to do" tab). New requests reach the daily summary this way.
    key: "options",
    path: "/admin/options",
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(optionRequests)
        .where(inArray(optionRequests.status, ["requested", "accepted", "paid"]));
      return row?.value ?? 0;
    },
  },
];

export type AdminQueueCount = { key: AdminQueueKey; path: AdminQueue["path"]; count: number };

/** Waiting items per queue. Authorize the caller first (or run from the cron). */
export async function countAdminQueues(db: Database): Promise<AdminQueueCount[]> {
  return Promise.all(
    ADMIN_QUEUES.map(async (queue) => ({
      key: queue.key,
      path: queue.path,
      count: await queue.count(db),
    })),
  );
}
