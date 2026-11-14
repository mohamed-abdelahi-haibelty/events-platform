import { TZDate } from "@date-fns/tz";
import { addDays, setHours, startOfDay } from "date-fns";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { user } from "../../src/db/schema/auth";
import { events, eventDays, eventTranslations } from "../../src/db/schema/events";
import { organizers } from "../../src/db/schema/organizers";
import { cities, domains, eventTypes } from "../../src/db/schema/taxonomy";
import { deriveEventDays } from "../../src/features/events/lib/days";
import { DEFAULT_TIME_ZONE } from "../../src/lib/config";

/** Slugs and texts the event page journeys assert on. */
export const EVENT_PAGE_FIXTURES = {
  organizer: {
    slug: "studio-numerique-fixture",
    name: "Studio numérique",
    website: "https://example.org/studio",
  },
  main: {
    slug: "conference-numerique-nouadhibou",
    title: "Conférence numérique Nouadhibou",
    titleAr: "مؤتمر نواذيبو الرقمي",
    venue: "Palais des congrès",
    audience: "Étudiants et développeurs",
    programme: ["Accueil des participants", "Table ronde", "Clôture"],
    sponsorName: "Awa Ba",
    sponsorEmail: "sponsors-prive@example.test",
    cacheProbe: "Conférence numérique Nouadhibou",
  },
  seeded: {
    slug: "concert-ajoute-par-hec",
    title: "Concert ajouté par HEC",
    source: "Affiche officielle",
    ticketUrl: "https://tickets.example.org/concert",
  },
  cancelled: { slug: "salon-annule-fixture", title: "Salon annulé" },
  past: { slug: "atelier-termine-fixture", title: "Atelier terminé" },
  draft: { slug: "fiche-brouillon-fixture" },
} as const;

const F = EVENT_PAGE_FIXTURES;
const OWNER_ID = "019cba22-0000-7000-8000-0000000000e3";

/**
 * Synthetic event pages for the local browser journeys. Their dates and taxonomy keep
 * them out of the calendar journeys' assertions (beyond the first page, other
 * domains). Runs after the calendar fixtures, which truncate the events.
 */
export async function seedEventPageFixtures<Schema extends Record<string, unknown>>(
  db: NodePgDatabase<Schema>,
  now = new Date(),
) {
  await db
    .insert(user)
    .values({
      id: OWNER_ID,
      name: "Fixture organisateur",
      email: "event-page-fixtures@example.test",
    })
    .onConflictDoNothing();
  const [organizer] = await db
    .insert(organizers)
    .values({
      ownerUserId: OWNER_ID,
      name: F.organizer.name,
      slug: F.organizer.slug,
      status: "approved",
      websiteUrl: F.organizer.website,
      description: "Organisation fictive pour les tests de la fiche événement.",
      contactEmail: "contact-studio@example.test",
    })
    .returning({ id: organizers.id });
  if (!organizer) throw new Error("Organizer fixture was not inserted");
  const idOf = async (table: typeof domains | typeof eventTypes | typeof cities, slug: string) => {
    const [row] = await db
      .select({ id: table.id })
      .from(table)
      .where(eq(table.slug, slug))
      .limit(1);
    if (!row) throw new Error(`Seed taxonomy is missing ${slug}`);
    return row.id;
  };
  const today = startOfDay(new TZDate(now, DEFAULT_TIME_ZONE));
  const at = (days: number, hour: number) => new Date(setHours(addDays(today, days), hour));

  async function insert(
    values: Omit<typeof events.$inferInsert, "createdBy">,
    translations: Omit<typeof eventTranslations.$inferInsert, "eventId">[],
  ) {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(events)
        .values({ createdBy: OWNER_ID, timezone: DEFAULT_TIME_ZONE, ...values })
        .returning({ id: events.id, startsAt: events.startsAt, endsAt: events.endsAt });
      if (!row) throw new Error("Event fixture was not inserted");
      await tx
        .insert(eventTranslations)
        .values(translations.map((t) => ({ ...t, eventId: row.id })));
      await tx.insert(eventDays).values(
        deriveEventDays(row.startsAt, row.endsAt, DEFAULT_TIME_ZONE).map((day) => ({
          ...day,
          eventId: row.id,
        })),
      );
    });
  }

  const technology = await idOf(domains, "technologie-numerique");
  await insert(
    {
      slug: F.main.slug,
      organizerId: organizer.id,
      status: "published",
      domainId: technology,
      eventTypeId: await idOf(eventTypes, "conference"),
      cityId: await idOf(cities, "nouadhibou"),
      venueName: F.main.venue,
      venueAddress: "Avenue de la République",
      startsAt: at(60, 9),
      endsAt: at(61, 17),
      capacity: 100,
      registeredCount: 5,
      showRegisteredCount: true,
      ctaMode: "register",
      seekingSponsors: true,
      sponsorContactName: F.main.sponsorName,
      sponsorContactEmail: F.main.sponsorEmail,
    },
    [
      {
        locale: "fr",
        title: F.main.title,
        summary: "Deux jours sur le numérique, à Nouadhibou.",
        description: "Une conférence fictive.\nDeuxième ligne, avec une virgule.",
        targetAudience: F.main.audience,
        program: F.main.programme.map((title, index) => ({ time: `${9 + index}:00`, title })),
      },
      {
        locale: "ar",
        title: F.main.titleAr,
        summary: "يومان حول التقنية الرقمية في نواذيبو.",
        targetAudience: "الطلاب والمطورون",
        program: [{ time: "09:00", title: "استقبال المشاركين" }],
      },
    ],
  );
  await insert(
    {
      slug: F.seeded.slug,
      sourceLabel: F.seeded.source,
      sourceUrl: "https://example.org/affiche",
      status: "published",
      domainId: await idOf(domains, "tourisme-hotellerie"),
      eventTypeId: await idOf(eventTypes, "festival"),
      cityId: await idOf(cities, "atar"),
      startsAt: at(70, 20),
      endsAt: at(70, 23),
      ctaMode: "external_link",
      ctaUrl: F.seeded.ticketUrl,
    },
    [{ locale: "fr", title: F.seeded.title }],
  );
  await insert(
    {
      slug: F.cancelled.slug,
      organizerId: organizer.id,
      status: "cancelled",
      domainId: await idOf(domains, "energie-mines"),
      startsAt: at(50, 10),
      endsAt: at(50, 12),
    },
    [{ locale: "fr", title: F.cancelled.title }],
  );
  await insert(
    {
      slug: F.past.slug,
      organizerId: organizer.id,
      status: "published",
      domainId: technology,
      startsAt: at(-3, 10),
      endsAt: at(-3, 12),
    },
    [{ locale: "fr", title: F.past.title }],
  );
  await insert(
    {
      slug: F.draft.slug,
      organizerId: organizer.id,
      status: "draft",
      startsAt: at(55, 10),
      endsAt: at(55, 12),
    },
    [{ locale: "fr", title: "Brouillon" }],
  );
}
