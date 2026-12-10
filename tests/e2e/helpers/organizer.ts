import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { v7 } from "uuid";
import { user } from "../../../src/db/schema/auth";
import { eventDays, events, eventTranslations } from "../../../src/db/schema/events";
import {
  organizerDocuments,
  organizerNameRequests,
  organizers,
} from "../../../src/db/schema/organizers";
import { deriveEventDays } from "../../../src/features/events/lib/days";
import { cities, domains, eventTypes } from "../../../src/db/schema/taxonomy";
import { getTestDatabaseUrl } from "../../helpers/db";

function connect() {
  if (process.env.APP_ENV === "production") throw new Error("Organizer fixtures are test-only");
  return new Pool({
    connectionString: process.env.BASE_URL ? process.env.DATABASE_URL : getTestDatabaseUrl(),
    max: 1,
  });
}

/** Completes the fixture account's profile, as the onboarding step would. */
export async function completeProfile(email: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [city] = await db.select({ id: cities.id }).from(cities).limit(1);
    if (!city) throw new Error("Missing seeded cities");
    await db
      .update(user)
      .set({
        firstName: "Sara",
        lastName: "Exemple",
        birthDate: "2000-01-01",
        phone: "+22222123456",
        cityId: city.id,
        profileCompletedAt: new Date(),
      })
      .where(eq(user.email, email));
  } finally {
    await pool.end();
  }
}

/** Gives the fixture account an organizer in the given state (synthetic data only). */
export async function seedOrganizer(
  email: string,
  status: "pending" | "approved" | "rejected",
  overrides: Partial<typeof organizers.$inferInsert> = {},
) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    const [city] = await db.select({ id: cities.id }).from(cities).limit(1);
    if (!owner || !city) throw new Error("Missing fixture account or seeded cities");
    const suffix = v7().slice(-12).replaceAll("-", "");
    const [organizer] = await db
      .insert(organizers)
      .values({
        ownerUserId: owner.id,
        name: "Collectif Exemple",
        slug: `collectif-exemple-${suffix}`,
        organizationType: "association",
        cityId: city.id,
        description: "Ateliers et rencontres culturelles pour les jeunes de la ville.",
        contactEmail: "contact@collectif.example",
        contactPhone: "+22222123456",
        status,
        ...overrides,
      })
      .returning({ id: organizers.id, slug: organizers.slug });
    if (!organizer) throw new Error("Organizer fixture was not inserted");
    if (status === "rejected")
      await db.insert(organizerDocuments).values({
        organizerId: organizer.id,
        assetPublicId: `dev/private_document/e2e-${suffix}`,
        format: "pdf",
        uploadedBy: owner.id,
      });
    return organizer;
  } finally {
    await pool.end();
  }
}

/** The fixture account's organizer as stored, for assertions. */
export async function readOrganizer(email: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [row] = await db
      .select({
        id: organizers.id,
        status: organizers.status,
        name: organizers.name,
        description: organizers.description,
      })
      .from(organizers)
      .innerJoin(user, eq(user.id, organizers.ownerUserId))
      .where(eq(user.email, email));
    if (!row) return null;
    const documents = await db
      .select({ publicId: organizerDocuments.assetPublicId })
      .from(organizerDocuments)
      .where(eq(organizerDocuments.organizerId, row.id));
    const nameRequests = await db
      .select({ name: organizerNameRequests.name, status: organizerNameRequests.status })
      .from(organizerNameRequests)
      .where(eq(organizerNameRequests.organizerId, row.id));
    return { ...row, documents: documents.map((document) => document.publicId), nameRequests };
  } finally {
    await pool.end();
  }
}

/** Attaches a synthetic supporting document to the fixture account's organizer. */
export async function seedDocument(email: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [row] = await db
      .select({ organizerId: organizers.id, ownerId: user.id })
      .from(organizers)
      .innerJoin(user, eq(user.id, organizers.ownerUserId))
      .where(eq(user.email, email));
    if (!row) throw new Error("Missing organizer fixture");
    const [document] = await db
      .insert(organizerDocuments)
      .values({
        organizerId: row.organizerId,
        assetPublicId: `dev/private_document/e2e-${v7().slice(-12)}`,
        format: "pdf",
        uploadedBy: row.ownerId,
      })
      .returning({ id: organizerDocuments.id });
    if (!document) throw new Error("Document fixture was not inserted");
    return document.id;
  } finally {
    await pool.end();
  }
}

/**
 * A complete event of the fixture account's organizer, sent for review or, with
 * `status: "draft"`, ready to send (synthetic data only). It starts in two hours, so it
 * leads the public calendar once published.
 */
export async function seedSubmittedEvent(
  email: string,
  title: string,
  status: "submitted" | "draft" = "submitted",
) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [row] = await db
      .select({ organizerId: organizers.id, ownerId: user.id, cityId: organizers.cityId })
      .from(organizers)
      .innerJoin(user, eq(user.id, organizers.ownerUserId))
      .where(eq(user.email, email));
    const [domain] = await db.select({ id: domains.id }).from(domains).limit(1);
    const [type] = await db.select({ id: eventTypes.id }).from(eventTypes).limit(1);
    if (!row || !domain || !type) throw new Error("Missing organizer fixture or taxonomy");
    const startsAt = new Date(Date.now() + 2 * 3_600_000);
    const endsAt = new Date(startsAt.getTime() + 3 * 3_600_000);
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${v7().slice(-8)}`;
    return await db.transaction(async (tx) => {
      const [event] = await tx
        .insert(events)
        .values({
          slug,
          organizerId: row.organizerId,
          createdBy: row.ownerId,
          status,
          submittedAt: status === "submitted" ? new Date() : null,
          cityId: row.cityId,
          domainId: domain.id,
          eventTypeId: type.id,
          venueName: "Palais des congrès",
          startsAt,
          endsAt,
          timezone: "Africa/Nouakchott",
        })
        .returning({ id: events.id, slug: events.slug });
      if (!event) throw new Error("Event fixture was not inserted");
      await tx.insert(eventTranslations).values({
        eventId: event.id,
        locale: "fr",
        title,
        summary: "Soirée de stand-up en anglais.",
        description: "Une heure et demie de stand-up, ouverte à tous.",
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

/** Adds an English title behind the cache's back (no invalidation), to probe caching. */
export async function addEnglishTitle(eventId: string, title: string) {
  const pool = connect();
  try {
    await drizzle(pool).insert(eventTranslations).values({ eventId, locale: "en", title });
  } finally {
    await pool.end();
  }
}
