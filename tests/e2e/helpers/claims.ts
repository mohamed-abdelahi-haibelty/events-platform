import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { v7 } from "uuid";
import { user } from "../../../src/db/schema/auth";
import { eventClaims } from "../../../src/db/schema/claims";
import { eventDays, events, eventTranslations } from "../../../src/db/schema/events";
import { organizers } from "../../../src/db/schema/organizers";
import { cities, domains, eventTypes } from "../../../src/db/schema/taxonomy";
import { deriveEventDays } from "../../../src/features/events/lib/days";
import { getTestDatabaseUrl } from "../../helpers/db";

function connect() {
  if (process.env.APP_ENV === "production") throw new Error("Claim fixtures are test-only");
  return new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
}

async function taxonomy(db: ReturnType<typeof drizzle>) {
  const [domain] = await db.select({ id: domains.id }).from(domains).limit(1);
  const [type] = await db.select({ id: eventTypes.id }).from(eventTypes).limit(1);
  const [city] = await db.select({ id: cities.id }).from(cities).limit(1);
  if (!domain || !type || !city) throw new Error("Missing seeded taxonomy");
  return { domainId: domain.id, eventTypeId: type.id, cityId: city.id };
}

/**
 * Fills what an administrator would enter in the editor's steps (category, place,
 * summary, description), so the added event is complete (synthetic data only).
 */
export async function completeAddedEvent(eventId: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    await db
      .update(events)
      .set({ ...(await taxonomy(db)), venueName: "Grand théâtre" })
      .where(eq(events.id, eventId));
    await db
      .update(eventTranslations)
      .set({ summary: "Concert du soir.", description: "Une soirée au grand théâtre." })
      .where(eq(eventTranslations.eventId, eventId));
    const [row] = await db.select({ slug: events.slug }).from(events).where(eq(events.id, eventId));
    return row?.slug ?? "";
  } finally {
    await pool.end();
  }
}

/** The event's slug now (it follows the title until the first publication). */
export async function readSlug(eventId: string) {
  const pool = connect();
  try {
    const [row] = await drizzle(pool)
      .select({ slug: events.slug })
      .from(events)
      .where(eq(events.id, eventId));
    return row?.slug ?? "";
  } finally {
    await pool.end();
  }
}

/** A published event added by the platform, linking to its website (synthetic data only). */
export async function seedAddedEvent(title: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [admin] = await db.select({ id: user.id }).from(user).limit(1);
    if (!admin) throw new Error("Missing a fixture account");
    const startsAt = new Date(Date.now() + 20 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 3 * 3_600_000);
    const place = await taxonomy(db);
    return await db.transaction(async (tx) => {
      const [event] = await tx
        .insert(events)
        .values({
          slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${v7().slice(-8)}`,
          organizerId: null,
          createdBy: admin.id,
          sourceLabel: "Site du théâtre",
          status: "published",
          ...place,
          venueName: "Grand théâtre",
          startsAt,
          endsAt,
          ctaMode: "external_link",
          ctaUrl: "https://theatre.example.org",
        })
        .returning({ id: events.id, slug: events.slug });
      if (!event) throw new Error("Event fixture was not inserted");
      await tx.insert(eventTranslations).values({
        eventId: event.id,
        locale: "fr",
        title,
        summary: "Concert du soir.",
        description: "Une soirée au grand théâtre.",
      });
      await tx.insert(eventDays).values(
        deriveEventDays(startsAt, endsAt, "Africa/Nouakchott").map((day) => ({
          ...day,
          eventId: event.id,
        })),
      );
      return event;
    });
  } finally {
    await pool.end();
  }
}

/** A pending claim of the event by the fixture account's organizer. */
export async function seedClaim(email: string, eventId: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [row] = await db
      .select({ organizerId: organizers.id, ownerId: user.id })
      .from(organizers)
      .innerJoin(user, eq(user.id, organizers.ownerUserId))
      .where(eq(user.email, email));
    if (!row) throw new Error("Missing organizer fixture");
    const [claim] = await db
      .insert(eventClaims)
      .values({
        eventId,
        organizerId: row.organizerId,
        message: "Nous sommes l'équipe de production de cette soirée.",
        submittedBy: row.ownerId,
      })
      .returning({ id: eventClaims.id });
    if (!claim) throw new Error("Claim fixture was not inserted");
    return claim.id;
  } finally {
    await pool.end();
  }
}
