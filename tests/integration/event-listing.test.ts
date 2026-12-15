import { asc } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { createEvent } from "../helpers/factories";
import { events } from "@/db/schema/events";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { seed } from "@/db/seed-data";
import type { ListQuery } from "@/features/events/lib/calendar-filters";

vi.mock("server-only", () => ({}));
// The cache directives only work inside a Next.js build; here the reads run directly.
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined }));

const database = createTestDatabase(inject("databaseName"));
const testUrl = new URL(getTestDatabaseUrl());
testUrl.pathname = `/${inject("databaseName")}`;
vi.stubEnv("DATABASE_URL", testUrl.toString());
vi.stubEnv("APP_ENV", "test");
const {
  listPublishedEvents,
  listPublishedEventsThrough,
  countUpcomingEvents,
  countPublishedEvents,
  countEventsByTaxonomy,
} = await import("@/features/events/queries");
const { db: applicationDb } = await import("@/db");
const { EVENTS } = await import("@/lib/config");

afterAll(() => Promise.all([database.close(), applicationDb.$client.end()]));

const ALL: ListQuery = {
  search: null,
  domainIds: [],
  typeIds: [],
  cityIds: [],
  excludedCityIds: [],
  from: null,
  to: null,
  sponsors: false,
  past: false,
};
const DAY = 86_400_000;
const at = (days: number, hour = 10) =>
  new Date(Math.floor(Date.now() / DAY) * DAY + days * DAY + hour * 3_600_000);
const localDay = (days: number) => at(days).toISOString().slice(0, 10);

type Taxonomy = { id: string; slug: string }[];
let taxonomy: { domains: Taxonomy; types: Taxonomy; cities: Taxonomy };
const pick = (list: Taxonomy, index: number) => {
  const entry = list[index];
  if (!entry) throw new Error("Seed taxonomy is smaller than expected");
  return entry.id;
};

beforeEach(async () => {
  await database.reset();
  await seed(database.db);
  const read = (table: typeof domains | typeof eventTypes | typeof cities) =>
    database.db
      .select({ id: table.id, slug: table.slug })
      .from(table)
      .orderBy(asc(table.position))
      .limit(20);
  taxonomy = {
    domains: await read(domains),
    types: await read(eventTypes),
    cities: await read(cities),
  };
});

async function published(
  title: string,
  patch: Partial<typeof events.$inferInsert> = {},
  translations?: { locale: "fr" | "ar" | "en"; title: string }[],
) {
  const startsAt = patch.startsAt ?? at(3);
  return createEvent(
    database.db,
    {
      status: "published",
      startsAt,
      endsAt: patch.endsAt ?? new Date(startsAt.getTime() + 8 * 3_600_000),
      ...patch,
    },
    { translations: translations ?? [{ locale: "fr", title }] },
  );
}

const titles = (page: { items: { title: string }[] }) => page.items.map((item) => item.title);

describe("listPublishedEvents", () => {
  test("only published events that have not ended, in start order", async () => {
    await published("Bientôt", { startsAt: at(5) });
    await published("Demain", { startsAt: at(1) });
    await published("En cours", { startsAt: at(-1), endsAt: at(1) });
    await published("Terminé", { startsAt: at(-3), endsAt: at(-2) });
    for (const status of ["draft", "submitted", "rejected", "cancelled", "archived"] as const)
      await published(`Statut ${status}`, { status, startsAt: at(2) });

    expect(titles(await listPublishedEvents(ALL, null, "fr"))).toEqual([
      "En cours",
      "Demain",
      "Bientôt",
    ]);
    expect(await countUpcomingEvents()).toBe(3);
    // Past events, newest first, are reachable separately.
    expect(titles(await listPublishedEvents({ ...ALL, past: true }, null, "fr"))).toEqual([
      "Terminé",
    ]);
  });

  test("each filter alone and all combined", async () => {
    const [d0, d1] = [pick(taxonomy.domains, 0), pick(taxonomy.domains, 1)];
    const [t0, t1] = [pick(taxonomy.types, 0), pick(taxonomy.types, 1)];
    const [c0, c1] = [pick(taxonomy.cities, 0), pick(taxonomy.cities, 1)];
    await published("Match", {
      domainId: d0,
      eventTypeId: t0,
      cityId: c0,
      seekingSponsors: true,
      startsAt: at(2),
    });
    await published("Autre domaine", {
      domainId: d1,
      eventTypeId: t0,
      cityId: c0,
      seekingSponsors: true,
      startsAt: at(2),
    });
    await published("Autre type", {
      domainId: d0,
      eventTypeId: t1,
      cityId: c0,
      seekingSponsors: true,
      startsAt: at(2),
    });
    await published("Autre ville", {
      domainId: d0,
      eventTypeId: t0,
      cityId: c1,
      seekingSponsors: true,
      startsAt: at(2),
    });
    await published("Sans sponsors", {
      domainId: d0,
      eventTypeId: t0,
      cityId: c0,
      startsAt: at(2),
    });
    await published("Plus tard", {
      domainId: d0,
      eventTypeId: t0,
      cityId: c0,
      seekingSponsors: true,
      startsAt: at(20),
    });

    const list = async (patch: Partial<ListQuery>) =>
      titles(await listPublishedEvents({ ...ALL, ...patch }, null, "fr")).sort();
    expect(await list({ domainIds: [d0] })).toEqual([
      "Autre type",
      "Autre ville",
      "Match",
      "Plus tard",
      "Sans sponsors",
    ]);
    expect(await list({ domainIds: [d0, d1] })).toHaveLength(6);
    expect(await list({ typeIds: [t1] })).toEqual(["Autre type"]);
    expect(await list({ cityIds: [c1] })).toEqual(["Autre ville"]);
    expect(await list({ sponsors: true })).not.toContain("Sans sponsors");
    expect(await list({ from: localDay(0), to: localDay(5) })).not.toContain("Plus tard");
    expect(
      await list({
        domainIds: [d0],
        typeIds: [t0],
        cityIds: [c0],
        sponsors: true,
        from: localDay(0),
        to: localDay(5),
      }),
    ).toEqual(["Match"]);
  });

  test("a search finds every word in the title, summary, venue, organizer or city", async () => {
    const kiffa = taxonomy.cities.find((city) => city.slug === "kiffa")?.id ?? "";
    await published("Défilé des créateurs", { startsAt: at(1), venueName: "Salle Le Phare" });
    await published("Rock Night", { startsAt: at(2), cityId: kiffa });
    await published("Remise 100%", { startsAt: at(3), organizerName: "Les Créateurs réunis" });
    await published("Poésie", { startsAt: at(4) }, [
      { locale: "fr", title: "Poésie" },
      { locale: "ar", title: "أمسية شعرية" },
    ]);
    const search = async (text: string) =>
      titles(await listPublishedEvents({ ...ALL, search: text }, null, "fr"));
    expect(await search("createurs")).toEqual(["Défilé des créateurs", "Remise 100%"]);
    expect(await search("phare défilé")).toEqual(["Défilé des créateurs"]);
    expect(await search("night kiffa")).toEqual(["Rock Night"]);
    // Found through the Arabic title, with the letters people type interchangeably.
    expect(await search("امسيه")).toEqual(["Poésie"]);
    // A LIKE wildcard is an ordinary character.
    expect(await search("0%")).toEqual(["Remise 100%"]);
    expect(await search("rock phare")).toEqual([]);
    expect(await countPublishedEvents({ ...ALL, search: "createurs" })).toBe(2);
  });

  test("elsewhere leaves out the given cities and keeps events without one", async () => {
    const [c0, c1] = [pick(taxonomy.cities, 0), pick(taxonomy.cities, 1)];
    await published("Ici", { cityId: c0, startsAt: at(1) });
    await published("Ailleurs", { cityId: c1, startsAt: at(2) });
    await published("Sans ville", { cityId: null, startsAt: at(3) });
    const page = await listPublishedEvents({ ...ALL, excludedCityIds: [c0] }, null, "fr");
    expect(titles(page)).toEqual(["Ailleurs", "Sans ville"]);
  });

  test("events are counted per domain, type and city, upcoming and past apart", async () => {
    const [d0, d1] = [pick(taxonomy.domains, 0), pick(taxonomy.domains, 1)];
    const [t0, c0] = [pick(taxonomy.types, 0), pick(taxonomy.cities, 0)];
    await published("Un", { domainId: d0, eventTypeId: t0, cityId: c0 });
    await published("Deux", { domainId: d0, eventTypeId: t0, cityId: null });
    await published("Brouillon", { domainId: d1, status: "draft" });
    await published("Passé", { domainId: d1, startsAt: at(-3), endsAt: at(-2) });
    const upcoming = await countEventsByTaxonomy(false);
    expect([upcoming[d0], upcoming[t0], upcoming[c0], upcoming[d1]]).toEqual([2, 2, 1, undefined]);
    expect((await countEventsByTaxonomy(true))[d1]).toBe(1);
  });

  test("date ranges compare the event's local dates and include ongoing events", async () => {
    // 22:00 UTC on day 4 is already day 5 in Riyadh (UTC+3).
    await published("Riyad tard", {
      timezone: "Asia/Riyadh",
      startsAt: at(4, 22),
      endsAt: at(4, 23),
    });
    await published("Plusieurs jours", { startsAt: at(1), endsAt: at(6) });
    await published("Hors période", { startsAt: at(7) });
    const range = (from: string | null, to: string | null) =>
      listPublishedEvents({ ...ALL, from, to }, null, "fr").then((page) => titles(page).sort());
    expect(await range(localDay(5), localDay(5))).toEqual(["Plusieurs jours", "Riyad tard"]);
    expect(await range(localDay(4), localDay(4))).toEqual(["Plusieurs jours"]);
    expect(await range(null, localDay(3))).toEqual(["Plusieurs jours"]);
    expect(await range(localDay(7), null)).toEqual(["Hors période"]);
  });

  test("pagination has no duplicates or gaps when rows share a start date", async () => {
    const shared = at(4);
    const total = EVENTS.listPageSize * 2 + 3;
    for (let index = 0; index < total; index++)
      await published(`Même heure ${String(index).padStart(2, "0")}`, { startsAt: shared });
    await published("Premier", { startsAt: at(1) });

    const seen: string[] = [];
    let cursor = null;
    let pages = 0;
    do {
      const page = await listPublishedEvents(ALL, cursor, "fr");
      expect(page.items.length).toBeLessThanOrEqual(EVENTS.listPageSize);
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
      pages++;
    } while (cursor && pages < 10);

    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(total + 1);
    const ids = await database.db.select({ id: events.id }).from(events).limit(100);
    expect(new Set(seen)).toEqual(new Set(ids.map((row) => row.id)));
  });

  test("past pagination walks backwards without gaps", async () => {
    const shared = at(-5);
    for (let index = 0; index < EVENTS.listPageSize + 2; index++)
      await published(`Passé ${index}`, { startsAt: shared, endsAt: at(-4) });
    const first = await listPublishedEvents({ ...ALL, past: true }, null, "fr");
    expect(first.nextCursor).not.toBeNull();
    const second = await listPublishedEvents({ ...ALL, past: true }, first.nextCursor, "fr");
    expect(second.nextCursor).toBeNull();
    const ids = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(EVENTS.listPageSize + 2);
  });

  test("a load-more address shows everything through the cursor, then the next page", async () => {
    for (let index = 0; index < EVENTS.listPageSize * 2 + 1; index++)
      await published(`Événement ${String(index).padStart(2, "0")}`, {
        startsAt: at(1 + Math.floor(index / 5)),
      });
    const first = await listPublishedEvents(ALL, null, "fr");
    const second = await listPublishedEvents(ALL, first.nextCursor, "fr");
    if (!second.nextCursor) throw new Error("Expected a third page");
    const shown = await listPublishedEventsThrough(ALL, second.nextCursor, "fr");
    expect(shown.map((item) => item.id)).toEqual(
      [...first.items, ...second.items].map((item) => item.id),
    );
    const third = await listPublishedEvents(ALL, second.nextCursor, "fr");
    expect(third.items).toHaveLength(1);
    expect(third.nextCursor).toBeNull();
  });

  test("titles follow the locale, then French, English and Arabic", async () => {
    await published("x", { startsAt: at(1) }, [
      { locale: "fr", title: "Titre" },
      { locale: "ar", title: "عنوان" },
    ]);
    await published("x", { startsAt: at(2) }, [{ locale: "en", title: "Only English" }]);
    expect(titles(await listPublishedEvents(ALL, null, "ar"))).toEqual(["عنوان", "Only English"]);
    expect(titles(await listPublishedEvents(ALL, null, "en"))).toEqual(["Titre", "Only English"]);
  });

  test("the card receives only the columns it needs", async () => {
    await published("Carte", { startsAt: at(1), sponsorContactEmail: "private@example.test" });
    const [item] = (await listPublishedEvents(ALL, null, "fr")).items;
    expect(Object.keys(item ?? {}).sort()).toEqual(
      [
        "capacity",
        "cityId",
        "coverPublicId",
        "ctaMode",
        "domainId",
        "endsAt",
        "entryType",
        "eventTypeId",
        "id",
        "priceText",
        "registeredCount",
        "registrationClosesAt",
        "registrationOpensAt",
        "seekingSponsors",
        "slug",
        "startsAt",
        "status",
        "summary",
        "timezone",
        "title",
        // The title's language, for its font and direction in the list.
        "titleLocale",
        // The home page's featured card shows "venue · city" on desktop.
        "venueName",
      ].sort(),
    );
  });
});
