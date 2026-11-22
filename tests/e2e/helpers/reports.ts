import { randomUUID } from "node:crypto";

import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { auditLog } from "../../../src/db/schema/audit";
import { checkIns } from "../../../src/db/schema/checkins";
import { eventDays, events } from "../../../src/db/schema/events";
import { registrations } from "../../../src/db/schema/registrations";
import { getTestDatabaseUrl } from "../../helpers/db";

function connect() {
  if (process.env.APP_ENV === "production") throw new Error("Report fixtures are test-only");
  return new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
}

/** Checks the registrations (by card token) in on the event's first day, by QR. */
export async function checkInFixtures(eventId: string, cardTokens: string[]) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [day] = await db
      .select({ id: eventDays.id, startsAt: eventDays.startsAt })
      .from(eventDays)
      .where(eq(eventDays.eventId, eventId))
      .orderBy(asc(eventDays.dayDate))
      .limit(1);
    const [event] = await db
      .select({ createdBy: events.createdBy })
      .from(events)
      .where(eq(events.id, eventId));
    const by = event?.createdBy;
    if (!day || !by) throw new Error("Missing event fixture");
    const rows = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(inArray(registrations.cardToken, cardTokens));
    await db.insert(checkIns).values(
      rows.map((row, index) => ({
        registrationId: row.id,
        eventDayId: day.id,
        method: "qr" as const,
        checkedInBy: by,
        checkedInAt: new Date(day.startsAt.getTime() + (index + 1) * 10 * 60_000),
        clientUuid: randomUUID(),
      })),
    );
  } finally {
    await pool.end();
  }
}

/** The report export audit rows of an event (formats only). */
export async function readReportAudits(eventId: string) {
  const pool = connect();
  try {
    return await drizzle(pool)
      .select({ metadata: auditLog.metadata })
      .from(auditLog)
      .where(and(eq(auditLog.action, "report.exported"), eq(auditLog.entityId, eventId)));
  } finally {
    await pool.end();
  }
}
