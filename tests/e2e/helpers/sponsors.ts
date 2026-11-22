import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { events } from "../../../src/db/schema/events";
import { emailOutbox } from "../../../src/db/schema/email";
import { getTestDatabaseUrl } from "../../helpers/db";
import { seedRegistrationEvent } from "./registrations";

function connect() {
  if (process.env.APP_ENV === "production") throw new Error("Sponsor fixtures are test-only");
  return new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
}

/**
 * A published organizer event seeking sponsors, on a day of its own (400 to 1,400
 * days ahead), so a calendar filtered on that day lists it even though calendar lists
 * are cached: no other run has asked for that day yet.
 */
export async function seedSponsorEvent(title: string, sponsor: { name: string; email: string }) {
  const startsInDays = 400 + Math.floor(Math.random() * 1000);
  const event = await seedRegistrationEvent({ title, startsInDays });
  const pool = connect();
  try {
    const [row] = await drizzle(pool)
      .update(events)
      .set({
        seekingSponsors: true,
        sponsorContactName: sponsor.name,
        sponsorContactEmail: sponsor.email,
      })
      .where(eq(events.id, event.id))
      .returning({ startsAt: events.startsAt });
    if (!row) throw new Error("Sponsor event fixture was not updated");
    // Nouakchott time is UTC: the event's local date is its UTC date.
    return { ...event, day: row.startsAt.toISOString().slice(0, 10) };
  } finally {
    await pool.end();
  }
}

/** Emails of one template queued for one address (sending is the outbox's job). */
export async function readOutbox(to: string, template: string) {
  const pool = connect();
  try {
    return await drizzle(pool)
      .select({ payload: emailOutbox.payload })
      .from(emailOutbox)
      .where(and(eq(emailOutbox.toAddress, to), eq(emailOutbox.template, template)));
  } finally {
    await pool.end();
  }
}
