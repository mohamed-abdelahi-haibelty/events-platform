import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { createEvent, createOrganizer } from "../helpers/factories";

vi.mock("server-only", () => ({}));
// The cache directives only work inside a Next.js build; here the reads run directly.
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined }));

const database = createTestDatabase(inject("databaseName"));
const testUrl = new URL(getTestDatabaseUrl());
testUrl.pathname = `/${inject("databaseName")}`;
vi.stubEnv("DATABASE_URL", testUrl.toString());
vi.stubEnv("APP_ENV", "test");
const { countOrganizerEvents, getPublishedEventBySlug, getRegisteredCount, listOrganizerEvents } =
  await import("@/features/events/queries");
const { EVENTS } = await import("@/lib/config");
const { getPublicOrganizerBySlug } = await import("@/features/organizers/queries");
const { db: applicationDb } = await import("@/db");

afterAll(() => Promise.all([database.close(), applicationDb.$client.end()]));
beforeEach(() => database.reset());

const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY);

describe("public event read", () => {
  test("draft, submitted, rejected and archived events return null", async () => {
    for (const status of ["draft", "submitted", "rejected", "archived"] as const) {
      const event = await createEvent(database.db, { status, slug: `hidden-${status}` });
      expect(await getPublishedEventBySlug(event.slug, "fr")).toBeNull();
      expect(await getRegisteredCount(event.id)).toBeNull();
    }
    expect(await getPublishedEventBySlug("does-not-exist", "fr")).toBeNull();
  });

  test("published and cancelled events are public, with days in order", async () => {
    const startsAt = new Date("2026-12-01T09:00:00Z");
    const endsAt = new Date("2026-12-03T17:00:00Z");
    for (const status of ["published", "cancelled"] as const) {
      await createEvent(database.db, { status, slug: `visible-${status}`, startsAt, endsAt });
      const event = await getPublishedEventBySlug(`visible-${status}`, "fr");
      expect(event?.status).toBe(status);
      expect(event?.days.map((day) => day.startsAt.toISOString())).toEqual([
        "2026-12-01T09:00:00.000Z",
        "2026-12-02T00:00:00.000Z",
        "2026-12-03T00:00:00.000Z",
      ]);
    }
  });

  test("reads the requested language, else French, and says which one it is", async () => {
    await createEvent(
      database.db,
      { status: "published", slug: "bilingual" },
      {
        translations: [
          { locale: "fr", title: "Forum", program: [{ time: "09:00", title: "Accueil" }] },
          { locale: "ar", title: "منتدى", targetAudience: "الطلاب" },
        ],
      },
    );
    expect((await getPublishedEventBySlug("bilingual", "ar"))?.translation).toMatchObject({
      locale: "ar",
      title: "منتدى",
      targetAudience: "الطلاب",
    });
    expect((await getPublishedEventBySlug("bilingual", "en"))?.translation).toMatchObject({
      locale: "fr",
      title: "Forum",
      program: [{ time: "09:00", title: "Accueil" }],
    });
  });

  test("shows the organizer only while it is approved, never the sponsor email", async () => {
    const organizer = await createOrganizer(database.db, {
      slug: "comedy-pod",
      name: "Comedy Pod",
      websiteUrl: "https://comedy.example",
      contactEmail: "contact@comedy.example",
    });
    await createEvent(database.db, {
      status: "published",
      slug: "with-organizer",
      organizerId: organizer.id,
      seekingSponsors: true,
      sponsorContactName: "Awa",
      sponsorContactEmail: "awa@private.example",
    });
    const event = await getPublishedEventBySlug("with-organizer", "fr");
    expect(event?.organizer).toMatchObject({
      name: "Comedy Pod",
      slug: "comedy-pod",
      websiteUrl: "https://comedy.example",
      contactEmail: "contact@comedy.example",
    });
    expect(event?.sponsorContactName).toBe("Awa");
    expect(JSON.stringify(event)).not.toContain("awa@private.example");

    const suspended = await createOrganizer(database.db, {
      slug: "suspended",
      status: "suspended",
    });
    await createEvent(database.db, {
      status: "published",
      slug: "suspended-organizer",
      organizerId: suspended.id,
    });
    expect((await getPublishedEventBySlug("suspended-organizer", "fr"))?.organizer).toBeNull();
    expect(await getPublicOrganizerBySlug("suspended")).toBeNull();
  });

  test("registered count of a public event", async () => {
    const event = await createEvent(database.db, {
      status: "published",
      capacity: 50,
      registeredCount: 7,
    });
    expect(await getRegisteredCount(event.id)).toBe(7);
  });
});

describe("public organizer page reads", () => {
  test("approved organizer with upcoming (soonest first) and past (latest first) events", async () => {
    const organizer = await createOrganizer(database.db, { slug: "public-org" });
    expect(await getPublicOrganizerBySlug("public-org")).toMatchObject({ id: organizer.id });
    for (const status of ["pending", "rejected"] as const)
      expect(
        await getPublicOrganizerBySlug(
          (await createOrganizer(database.db, { slug: `org-${status}`, status })).slug,
        ),
      ).toBeNull();

    const make = (title: string, days: number, status: "published" | "draft" = "published") =>
      createEvent(
        database.db,
        {
          status,
          organizerId: organizer.id,
          startsAt: inDays(days),
          endsAt: new Date(inDays(days).getTime() + 3_600_000),
        },
        { translations: [{ locale: "fr", title }] },
      );
    await make("Plus tard", 20);
    await make("Bientôt", 2);
    await make("Brouillon", 3, "draft");
    await make("Hier", -1);
    await make("Il y a longtemps", -30);

    const titles = async (past: boolean) =>
      (await listOrganizerEvents(organizer.id, past, "fr")).map((event) => event.title);
    expect(await titles(false)).toEqual(["Bientôt", "Plus tard"]);
    expect(await titles(true)).toEqual(["Hier", "Il y a longtemps"]);
  });

  test("the public read includes the organization type and city", async () => {
    await createOrganizer(database.db, { slug: "typed-org", organizationType: "association" });
    expect(await getPublicOrganizerBySlug("typed-org")).toMatchObject({
      organizationType: "association",
      cityId: null,
    });
  });

  test("counts: upcoming, past, and held (past and not cancelled); drafts never count", async () => {
    const organizer = await createOrganizer(database.db);
    const make = (days: number, status: "published" | "cancelled" | "draft") =>
      createEvent(database.db, {
        status,
        organizerId: organizer.id,
        startsAt: inDays(days),
        endsAt: new Date(inDays(days).getTime() + 3_600_000),
      });
    await make(5, "published");
    await make(6, "cancelled");
    await make(-2, "published");
    await make(-3, "published");
    await make(-4, "cancelled");
    await make(-5, "draft");
    expect(await countOrganizerEvents(organizer.id)).toEqual({ upcoming: 2, past: 3, held: 2 });
    expect(await countOrganizerEvents((await createOrganizer(database.db)).id)).toEqual({
      upcoming: 0,
      past: 0,
      held: 0,
    });
  });

  test("the lists go past the first page, up to the page's maximum", async () => {
    const organizer = await createOrganizer(database.db);
    for (let index = 1; index <= EVENTS.organizerPageSize + 2; index += 1)
      await createEvent(database.db, {
        status: "published",
        organizerId: organizer.id,
        startsAt: inDays(-index),
        endsAt: new Date(inDays(-index).getTime() + 3_600_000),
      });
    expect(await listOrganizerEvents(organizer.id, true, "fr")).toHaveLength(
      EVENTS.organizerPageSize + 2,
    );
  });
});
