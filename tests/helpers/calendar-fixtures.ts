import { TZDate } from "@date-fns/tz";
import { addDays, setHours, startOfDay } from "date-fns";
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { events, eventDays, eventTranslations } from "../../src/db/schema/events";
import { user } from "../../src/db/schema/auth";
import { cities, domains, eventTypes } from "../../src/db/schema/taxonomy";
import { deriveEventDays } from "../../src/features/events/lib/days";
import { DEFAULT_TIME_ZONE } from "../../src/lib/config";

type Fixture = {
  title: string;
  domain: string;
  type: string;
  city: string;
  days: number;
  sponsors?: boolean;
  status?: "published" | "draft";
  ended?: boolean;
};

/** Titles the browser journeys assert on. */
export const CALENDAR_FIXTURES = {
  match: "Forum santé Kiffa",
  noSponsors: "Forum santé Kiffa sans sponsors",
  otherCity: "Santé à Nouakchott",
  otherDomain: "Culture à Kiffa",
  cacheProbe: "Atelier sonde de cache",
  past: "Salon passé",
  draft: "Brouillon invisible",
  fillerPrefix: "Rencontre sportive",
  fillerCount: 12,
} as const;

const F = CALENDAR_FIXTURES;
const FIXTURES: Fixture[] = [
  { title: F.match, domain: "sante", type: "forum", city: "kiffa", days: 2, sponsors: true },
  { title: F.noSponsors, domain: "sante", type: "forum", city: "kiffa", days: 3 },
  {
    title: F.otherCity,
    domain: "sante",
    type: "forum",
    city: "nouakchott",
    days: 4,
    sponsors: true,
  },
  {
    title: F.otherDomain,
    domain: "culture-arts",
    type: "festival",
    city: "kiffa",
    days: 5,
    sponsors: true,
  },
  { title: F.cacheProbe, domain: "environnement", type: "ceremonie", city: "akjoujt", days: 40 },
  {
    title: F.past,
    domain: "finance-banque",
    type: "salon-exposition",
    city: "rosso",
    days: -2,
    ended: true,
  },
  {
    title: F.draft,
    domain: "sante",
    type: "forum",
    city: "kiffa",
    days: 2,
    sponsors: true,
    status: "draft",
  },
  ...Array.from({ length: F.fillerCount }, (_, index) => ({
    title: `${F.fillerPrefix} ${String(index + 1).padStart(2, "0")}`,
    domain: "sport",
    type: "networking",
    city: "aleg",
    days: 10 + index,
  })),
];

const CREATOR_ID = "019cba22-0000-7000-8000-0000000000e2";

/**
 * Synthetic calendar events for the local browser journeys, relative to `now`.
 * Replaces every event: only ever called on the disposable `_test` database.
 */
export async function seedCalendarFixtures<Schema extends Record<string, unknown>>(
  db: NodePgDatabase<Schema>,
  now = new Date(),
) {
  await db.execute(sql`truncate table events cascade`);
  await db
    .insert(user)
    .values({ id: CREATOR_ID, name: "Fixture calendrier", email: "calendar-fixtures@example.test" })
    .onConflictDoNothing();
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
  for (const [index, fixture] of FIXTURES.entries()) {
    const startsAt = new Date(setHours(addDays(today, fixture.days), 10));
    const endsAt = new Date(setHours(addDays(today, fixture.days + (fixture.ended ? 1 : 0)), 18));
    const slug = `fixture-calendrier-${index + 1}`;
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(events)
        .values({
          slug,
          createdBy: CREATOR_ID,
          sourceLabel: "Fixture",
          status: fixture.status ?? "published",
          domainId: await idOf(domains, fixture.domain),
          eventTypeId: await idOf(eventTypes, fixture.type),
          cityId: await idOf(cities, fixture.city),
          seekingSponsors: fixture.sponsors ?? false,
          timezone: DEFAULT_TIME_ZONE,
          startsAt,
          endsAt,
        })
        .returning({ id: events.id });
      if (!row) throw new Error("Fixture event was not inserted");
      await tx
        .insert(eventTranslations)
        .values({ eventId: row.id, locale: "fr", title: fixture.title });
      await tx
        .insert(eventDays)
        .values(
          deriveEventDays(startsAt, endsAt, DEFAULT_TIME_ZONE).map((day) => ({
            ...day,
            eventId: row.id,
          })),
        );
    });
  }
}
