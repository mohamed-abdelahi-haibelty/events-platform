import { afterAll, beforeEach, expect, inject, it, vi } from "vitest";
import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { createEvent, createOrganizer } from "../helpers/factories";
import { seed } from "@/db/seed-data";
import { eq } from "drizzle-orm";
import { cities } from "@/db/schema/taxonomy";

vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/seo/metadata", () => ({ buildMetadata: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined }));
const database = createTestDatabase(inject("databaseName"));
const url = new URL(getTestDatabaseUrl());
url.pathname = `/${inject("databaseName")}`;
vi.stubEnv("DATABASE_URL", url.toString());
vi.stubEnv("APP_ENV", "test");
const { getLanding } = await import("@/features/events/landing");
const { getSitemapData } = await import("@/features/events/seo-queries");
const { db: appDb } = await import("@/db");
afterAll(() => Promise.all([database.close(), appDb.$client.end()]));
beforeEach(async () => {
  await database.reset();
  await seed(database.db);
});

it("includes published past/upcoming events and approved organizers, excludes nonpublic states and empty landings", async () => {
  const [city] = await database.db
    .select({ id: cities.id, slug: cities.slug })
    .from(cities)
    .limit(1);
  if (!city) throw new Error("Missing seeded city");
  const future = new Date(Date.now() + 86400000 * 5);
  const end = new Date(future.getTime() + 3600000);
  const publicEvent = await createEvent(database.db, {
    status: "published",
    cityId: city.id,
    startsAt: future,
    endsAt: end,
  });
  const past = await createEvent(database.db, {
    status: "published",
    startsAt: new Date("2020-01-01T10:00Z"),
    endsAt: new Date("2020-01-01T11:00Z"),
  });
  const hidden = [];
  for (const status of ["draft", "submitted", "rejected", "cancelled", "archived"] as const)
    hidden.push(await createEvent(database.db, { status }));
  const approved = await createOrganizer(database.db);
  const pending = await createOrganizer(database.db, { status: "pending" });
  const data = await getSitemapData();
  expect(data.events.map((row) => row.slug)).toEqual(
    expect.arrayContaining([publicEvent.slug, past.slug]),
  );
  for (const row of hidden) expect(data.events.map((entry) => entry.slug)).not.toContain(row.slug);
  expect(data.organizers.map((row) => row.slug)).toContain(approved.slug);
  expect(data.organizers.map((row) => row.slug)).not.toContain(pending.slug);
  expect(data.landings).toEqual([
    { kind: "city", slug: city.slug, lastModified: expect.any(Date) },
  ]);
  expect(data.events.find((row) => row.slug === publicEvent.slug)?.lastModified).toEqual(
    publicEvent.updatedAt,
  );
});

it("resolves merged taxonomy slugs and keeps empty landings empty", async () => {
  const entries = await database.db.select().from(cities).limit(2);
  const [old, target] = entries;
  if (!old || !target) throw new Error("Missing city fixtures");
  const day = new Date().toISOString().slice(0, 10);
  const empty = await getLanding("city", target.slug, "fr", day);
  expect(empty?.page.items).toEqual([]);
  await database.db
    .update(cities)
    .set({ mergedIntoId: target.id, isActive: false })
    .where(eq(cities.id, old.id));
  const merged = await getLanding("city", old.slug, "ar", day);
  expect(merged).toMatchObject({ slug: target.slug, isRedirect: true });
  expect(await getLanding("city", "missing-city", "fr", day)).toBeNull();
});
