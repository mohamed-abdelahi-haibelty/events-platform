import { and, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { fail, ok } from "@/lib/errors/result";
import type { Identity } from "./session";
import { can } from "./permissions";

export async function organizerAccess(db: Database, actor: Identity, organizerId: string) {
  const [owner] = await db
    .select({ id: organizers.id })
    .from(organizers)
    .where(
      and(
        eq(organizers.id, organizerId),
        eq(organizers.ownerUserId, actor.userId),
        eq(organizers.status, "approved"),
      ),
    )
    .limit(1);
  return owner ? ok({ ...actor, organizerId: owner.id }) : fail("FORBIDDEN");
}
export async function eventAccess(db: Database, actor: Identity, eventId: string) {
  const [event] = await db
    .select({
      id: events.id,
      organizerId: events.organizerId,
      ownerUserId: organizers.ownerUserId,
      status: organizers.status,
    })
    .from(events)
    .leftJoin(organizers, eq(events.organizerId, organizers.id))
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return fail("FORBIDDEN");
  const permitted =
    event.organizerId === null
      ? can(actor.role, "edit_seeded_events")
      : can(actor.role, "edit_organizer_events", {
          organizer: {
            isOwner: event.ownerUserId === actor.userId,
            status: event.status ?? "pending",
          },
        });
  return permitted
    ? ok({ ...actor, eventId: event.id, organizerId: event.organizerId })
    : fail("FORBIDDEN");
}
