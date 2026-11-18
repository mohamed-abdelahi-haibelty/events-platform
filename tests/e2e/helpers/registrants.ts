import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { auditLog } from "../../../src/db/schema/audit";
import { user } from "../../../src/db/schema/auth";
import { events } from "../../../src/db/schema/events";
import { organizers } from "../../../src/db/schema/organizers";
import { getTestDatabaseUrl } from "../../helpers/db";

function connect() {
  if (process.env.APP_ENV === "production") throw new Error("Registrant fixtures are test-only");
  return new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
}

/** Makes the signed-in test account the owner of the event's organizer. */
export async function giveEventTo(eventId: string, email: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    const [event] = await db
      .select({ organizerId: events.organizerId })
      .from(events)
      .where(eq(events.id, eventId));
    if (!owner || !event?.organizerId) throw new Error("Missing owner or event fixture");
    await db
      .update(organizers)
      .set({ ownerUserId: owner.id })
      .where(eq(organizers.id, event.organizerId));
  } finally {
    await pool.end();
  }
}

/** The export audit rows of an event (the administrator's journal arrives later). */
export async function readExportAudits(eventId: string) {
  const pool = connect();
  try {
    return await drizzle(pool)
      .select({ actorId: auditLog.actorId, metadata: auditLog.metadata })
      .from(auditLog)
      .where(and(eq(auditLog.action, "registrants.exported"), eq(auditLog.entityId, eventId)));
  } finally {
    await pool.end();
  }
}
