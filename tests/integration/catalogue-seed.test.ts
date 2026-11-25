import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { seed } from "../../scripts/seed-data";
import { events, eventTranslations, eventDays } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { user } from "@/db/schema/auth";
import { validateEvent } from "@/features/events/lib/validate-event";
const database = createTestDatabase(inject("databaseName"));
beforeEach(() => database.reset());
afterAll(() => database.close());
for (const environment of ["development"])
  test(`${environment}: complete varied catalogue is idempotent and preserves edits`, async () => {
    vi.stubEnv("APP_ENV", environment);
    await seed(database.db);
    await seed(database.db);
    const list = await database.db.select().from(events).limit(20);
    const ownerList = await database.db.select().from(organizers).limit(5);
    expect(list).toHaveLength(15);
    expect(ownerList).toHaveLength(2);
    expect(ownerList.every((o) => o.status === "approved")).toBe(true);
    expect(new Set(list.map((e) => e.cityId)).size).toBeGreaterThan(2);
    expect(new Set(list.map((e) => e.domainId)).size).toBeGreaterThan(2);
    expect(new Set(list.map((e) => e.eventTypeId)).size).toBeGreaterThan(2);
    expect(list.some((e) => e.startsAt < new Date())).toBe(true);
    expect(list.some((e) => e.startsAt > new Date(Date.now() + 14 * 86400000))).toBe(true);
    expect(list.some((e) => e.capacity === null && e.entryType === "free")).toBe(true);
    expect(list.some((e) => e.capacity !== null && e.entryType === "paid")).toBe(true);
    expect(list.some((e) => e.seekingSponsors)).toBe(true);
    const external = list.find((e) => e.organizerId === null && e.ctaMode === "external_link");
    expect(external?.sourceLabel).toBeTruthy();
    expect(
      (
        await database.db
          .select({ role: user.role })
          .from(user)
          .where(eq(user.id, external?.createdBy ?? ""))
      )[0]?.role,
    ).toBe("admin");
    let multiDay = false;
    for (const event of list) {
      const translations = await database.db
        .select()
        .from(eventTranslations)
        .where(eq(eventTranslations.eventId, event.id));
      const days = await database.db
        .select()
        .from(eventDays)
        .where(eq(eventDays.eventId, event.id));
      expect(translations.some((t) => t.locale === "fr")).toBe(true);
      expect(validateEvent({ ...event, translations, days })).toEqual([]);
      if (days.length > 1) multiDay = true;
    }
    expect(multiDay).toBe(true);
    const folder = "dev";
    for (const event of list)
      expect(event.coverPublicId).toMatch(new RegExp(`^${folder}/event_cover/seed-cover-[1-6]$`));
    expect(new Set(list.map((e) => e.coverPublicId)).size).toBe(6);
    const [withoutCover, editedCover] = list;
    if (!withoutCover || !editedCover) throw new Error("Missing seed events");
    await database.db
      .update(events)
      .set({ coverPublicId: null })
      .where(eq(events.id, withoutCover.id));
    await database.db
      .update(events)
      .set({ coverPublicId: `${folder}/event_cover/owner-choice` })
      .where(eq(events.id, editedCover.id));
    await seed(database.db);
    const covers = new Map(
      (
        await database.db
          .select({ id: events.id, cover: events.coverPublicId })
          .from(events)
          .limit(20)
      ).map((row) => [row.id, row.cover]),
    );
    expect(covers.get(withoutCover.id)).toBe(withoutCover.coverPublicId);
    expect(covers.get(editedCover.id)).toBe(`${folder}/event_cover/owner-choice`);
    const first = list[0];
    if (!first) throw new Error("Missing seed event");
    await database.db
      .update(events)
      .set({ venueName: "Edited fixture" })
      .where(eq(events.id, first.id));
    await seed(database.db);
    expect(
      (
        await database.db
          .select({ venue: events.venueName })
          .from(events)
          .where(eq(events.id, first.id))
      )[0]?.venue,
    ).toBe("Edited fixture");
  });
// Staging (preview) gets the showcase seed instead of the synthetic catalogue.
for (const environment of ["preview", "production", "test", "", "unknown"])
  test(`${environment || "unset"}: never inserts synthetic accounts/organizers/events`, async () => {
    vi.stubEnv("APP_ENV", environment);
    await seed(database.db);
    expect(await database.db.select({ id: user.id }).from(user)).toHaveLength(0);
    expect(await database.db.select({ id: organizers.id }).from(organizers)).toHaveLength(0);
    expect(await database.db.select({ id: events.id }).from(events)).toHaveLength(0);
  });
