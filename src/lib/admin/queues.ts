import { and, count, countDistinct, eq, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";

import type { Database } from "@/db";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { eventClaims } from "@/db/schema/claims";
import { events } from "@/db/schema/events";
import { optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
import { supportRequests } from "@/db/schema/support-requests";
import { dataRequests } from "@/db/schema/data-requests";

import { DEFAULT_TIME_ZONE, PRIVACY } from "../config";

/**
 * Every administrator queue with work waiting. The console's overview and the daily
 * summary email both read this list; a later queue (moderation, claims…) adds an
 * entry here, with its key in `ADMIN_QUEUE_KEYS` and its labels in the catalogues.
 */
export const ADMIN_QUEUE_KEYS = [
  "organizers",
  "moderation",
  "claims",
  "options",
  "cardRequests",
  "support",
  "followUps",
  "dataRequests",
  "dataRequestsDue",
] as const;
export type AdminQueueKey = (typeof ADMIN_QUEUE_KEYS)[number];

type AdminQueue = {
  key: AdminQueueKey;
  /** The queue's console page; `null` until that page is built. */
  path:
    | "/admin/organizers"
    | "/admin/moderation"
    | "/admin/events"
    | "/admin/options"
    | "/admin/templates"
    | "/admin/support"
    | "/admin/data-requests"
    | null;
  /** The filters that show exactly this queue on its page. */
  query?: Readonly<Record<string, string>>;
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
    // Organizers waiting for a call about a paid option (the options queue's "to call
    // back" tab). One call covers both options of an event, so it counts once. Each new
    // request is also emailed and pushed at once.
    key: "options",
    path: "/admin/options",
    count: async (db) => {
      const [row] = await db
        .select({ value: countDistinct(optionRequests.eventId) })
        .from(optionRequests)
        .where(inArray(optionRequests.status, ["requested", "quoted", "accepted", "paid"]));
      return row?.value ?? 0;
    },
  },
  {
    // Custom cards to prepare: organizer files and briefs nobody has started, and
    // designs the organizer sent back with changes. Cancelled events drop out.
    key: "cardRequests",
    path: "/admin/templates",
    count: async (db) => {
      const [[requests], [changes]] = await Promise.all([
        db
          .select({ value: count() })
          .from(cardArtworkSubmissions)
          .innerJoin(events, eq(events.id, cardArtworkSubmissions.eventId))
          .where(
            and(eq(cardArtworkSubmissions.status, "submitted"), ne(events.status, "cancelled")),
          ),
        db
          .select({ value: count() })
          .from(cardTemplateReviews)
          .innerJoin(events, eq(events.id, cardTemplateReviews.eventId))
          .where(
            and(
              eq(cardTemplateReviews.status, "changes_requested"),
              ne(events.status, "cancelled"),
            ),
          ),
      ]);
      return (requests?.value ?? 0) + (changes?.value ?? 0);
    },
  },
  {
    // Support requests nobody has handled yet.
    key: "support",
    path: "/admin/support",
    query: { status: "new" },
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(supportRequests)
        .where(eq(supportRequests.status, "new"));
      return row?.value ?? 0;
    },
  },
  {
    // Open support requests whose follow-up date has come (the agency's day).
    key: "followUps",
    path: "/admin/support",
    query: { status: "due" },
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(supportRequests)
        .where(
          and(
            inArray(supportRequests.status, ["new", "contacted", "proposal_sent"]),
            lte(supportRequests.followUpOn, sql`(now() at time zone ${DEFAULT_TIME_ZONE})::date`),
          ),
        );
      return row?.value ?? 0;
    },
  },
  {
    // Personal-data requests not closed yet.
    key: "dataRequests",
    path: "/admin/data-requests",
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(dataRequests)
        .where(inArray(dataRequests.status, ["open", "in_progress"]));
      return row?.value ?? 0;
    },
  },
  {
    // The reminder: requests due within the reminder window, or already late.
    key: "dataRequestsDue",
    path: "/admin/data-requests",
    count: async (db) => {
      const [row] = await db
        .select({ value: count() })
        .from(dataRequests)
        .where(
          and(
            inArray(dataRequests.status, ["open", "in_progress"]),
            lte(dataRequests.dueAt, sql`now() + make_interval(days => ${PRIVACY.dueSoonDays})`),
          ),
        );
      return row?.value ?? 0;
    },
  },
];

export type AdminQueueCount = {
  key: AdminQueueKey;
  path: AdminQueue["path"];
  query?: AdminQueue["query"];
  count: number;
};

/** Waiting items per queue. Authorize the caller first (or run from the cron). */
export async function countAdminQueues(db: Database): Promise<AdminQueueCount[]> {
  return Promise.all(
    ADMIN_QUEUES.map(async (queue) => ({
      key: queue.key,
      path: queue.path,
      ...(queue.query ? { query: queue.query } : {}),
      count: await queue.count(db),
    })),
  );
}
