import "server-only";

import { and, count, desc, eq, gt, inArray } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { dataRequests } from "@/db/schema/data-requests";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { requireUser } from "@/lib/authz";

/** Organizers this account owns that still have events to run (not over, not cancelled). */
export async function countOwnedUpcomingEvents(
  db: Database | Transaction,
  userId: string,
  now: Date,
) {
  const [row] = await db
    .select({ value: count() })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(
      and(
        eq(organizers.ownerUserId, userId),
        gt(events.endsAt, now),
        inArray(events.status, ["draft", "submitted", "published"]),
      ),
    );
  return row?.value ?? 0;
}

/**
 * The account's privacy page: its own requests (newest first, bounded) and whether a
 * deletion would need the agency (an organizer with upcoming events). Never cached.
 */
export async function getOwnPrivacyOverview() {
  const actor = await requireUser();
  if (!actor.ok) return null;
  // The session first, then the clock (a prerender stops at the session read).
  const now = new Date();
  const { db } = await import("@/db");
  const userId = actor.value.userId;
  const requests = await db
    .select({
      id: dataRequests.id,
      kind: dataRequests.kind,
      status: dataRequests.status,
      createdAt: dataRequests.createdAt,
      dueAt: dataRequests.dueAt,
      closedAt: dataRequests.closedAt,
      resolutionNote: dataRequests.resolutionNote,
    })
    .from(dataRequests)
    .where(eq(dataRequests.userId, userId))
    .orderBy(desc(dataRequests.createdAt), desc(dataRequests.id))
    .limit(50);
  const pendingDeletion = requests.some(
    (request) => request.kind === "deletion" && request.status !== "closed",
  );
  return {
    requests,
    pendingDeletion,
    organizerWithUpcomingEvents: (await countOwnedUpcomingEvents(db, userId, now)) > 0,
  };
}
export type OwnDataRequest = NonNullable<
  Awaited<ReturnType<typeof getOwnPrivacyOverview>>
>["requests"][number];
