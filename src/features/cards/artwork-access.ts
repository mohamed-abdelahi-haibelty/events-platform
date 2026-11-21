import "server-only";

import { and, eq, ne } from "drizzle-orm";

import type { Database } from "@/db";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";

/** Whether the user owns an approved organizer with a live event that has the custom-card option. */
export async function ownsCustomCardEvent(db: Database, userId: string) {
  const [row] = await db
    .select({ id: events.id })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(
      and(
        eq(organizers.ownerUserId, userId),
        eq(organizers.status, "approved"),
        eq(events.customCardEnabled, true),
        ne(events.status, "cancelled"),
      ),
    )
    .limit(1);
  return row !== undefined;
}
