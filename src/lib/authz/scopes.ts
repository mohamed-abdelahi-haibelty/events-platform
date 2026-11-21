import { and, eq, isNull, sql } from "drizzle-orm";
import { user } from "@/db/schema/auth";
import { eventStaff } from "@/db/schema/event-staff";
import type { Database, Transaction } from "@/db";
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
/** Bind pending grants once to the account that verified the invited address. */
export async function claimScanInvitations(
  db: Database | Transaction,
  userId: string,
  eventId?: string,
) {
  await db
    .update(eventStaff)
    .set({ userId })
    .where(
      and(
        isNull(eventStaff.userId),
        isNull(eventStaff.revokedAt),
        eventId ? eq(eventStaff.eventId, eventId) : undefined,
        eq(
          eventStaff.email,
          sql`(select lower(${user.email}) from ${user}
        where ${user.id} = ${userId} and ${user.emailVerified})`,
        ),
        sql`not exists (select 1 from event_staff as active
        where active.event_id = ${eventStaff.eventId} and active.user_id = ${userId}
          and active.revoked_at is null)`,
      ),
    );
}

export async function activeScanGrant(db: Database | Transaction, userId: string, eventId: string) {
  const rows = await db
    .select({ id: eventStaff.id })
    .from(eventStaff)
    .where(
      and(
        eq(eventStaff.userId, userId),
        eq(eventStaff.eventId, eventId),
        isNull(eventStaff.revokedAt),
      ),
    )
    .limit(1)
    .for("share");
  return rows[0] ?? null;
}

export async function eventAccess(
  db: Database,
  actor: Identity,
  eventId: string,
  capability: "manage" | "scan" | "check_in" | "checkin" = "manage",
) {
  const [event] = await db
    .select({
      id: events.id,
      organizerId: events.organizerId,
      ownerUserId: organizers.ownerUserId,
      status: organizers.status,
      qrEnabled: events.qrEnabled,
    })
    .from(events)
    .leftJoin(organizers, eq(events.organizerId, organizers.id))
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return fail("FORBIDDEN");
  const owner =
    event.organizerId === null
      ? capability === "manage" && can(actor.role, "edit_seeded_events")
      : can(actor.role, "edit_organizer_events", {
          organizer: {
            isOwner: event.ownerUserId === actor.userId,
            status: event.status ?? "pending",
          },
        });
  let scanAgent = false;
  if (
    !owner &&
    capability !== "manage" &&
    event.organizerId &&
    event.qrEnabled &&
    event.status === "approved"
  ) {
    let grant = await activeScanGrant(db, actor.userId, eventId);
    if (!grant) {
      await claimScanInvitations(db, actor.userId, eventId);
      grant = await activeScanGrant(db, actor.userId, eventId);
    }
    scanAgent = can(actor.role, "check_in", { scanAgent: Boolean(grant) });
  }
  return owner || scanAgent
    ? ok({ ...actor, eventId: event.id, organizerId: event.organizerId, scanAgent })
    : fail("FORBIDDEN");
}
