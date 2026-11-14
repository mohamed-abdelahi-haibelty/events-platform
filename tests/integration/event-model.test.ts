import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { v7 } from "uuid";
import { createTestDatabase } from "../helpers/db";
import { user } from "@/db/schema/auth";
import { events, eventDays, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";

const database = createTestDatabase(inject("databaseName"));
const creatorId = v7();
const start = new Date("2026-11-20T10:00:00Z");
const end = new Date("2026-11-20T18:00:00Z");
beforeEach(async () => {
  await database.reset();
  await database.db
    .insert(user)
    .values({ id: creatorId, name: "Fixture", email: "model@example.test" });
});
afterAll(() => database.close());

function eventValues(patch: Partial<typeof events.$inferInsert> = {}) {
  return {
    slug: `event-${v7()}`,
    createdBy: creatorId,
    sourceLabel: "Synthetic source",
    startsAt: start,
    endsAt: end,
    ...patch,
    id: patch.id ?? v7(),
  };
}
async function insertEvent(patch: Partial<typeof events.$inferInsert> = {}) {
  const values = eventValues(patch);
  await database.db.transaction(async (tx) => {
    await tx.insert(events).values(values);
    await tx
      .insert(eventTranslations)
      .values({ eventId: values.id, locale: "fr", title: "Exemple" });
    await tx
      .insert(eventDays)
      .values({ eventId: values.id, dayDate: "2026-11-20", startsAt: start, endsAt: end });
  });
  return values.id;
}

for (const [constraint, patch] of [
  ["events_paid_capacity_check", { entryType: "paid", capacity: null }],
  ["events_capacity_positive_check", { capacity: 0 }],
  ["events_capacity_positive_check", { capacity: -1 }],
  ["events_count_nonnegative_check", { registeredCount: -1 }],
  ["events_count_capacity_check", { capacity: 2, registeredCount: 3 }],
  ["events_date_order_check", { endsAt: new Date(start.getTime() - 1) }],
  ["events_registration_end_check", { registrationClosesAt: new Date(end.getTime() + 1) }],
  ["events_registration_order_check", { registrationOpensAt: end, registrationClosesAt: start }],
  ["events_cta_url_check", { ctaMode: "external_link", ctaUrl: null }],
  ["events_cta_url_check", { ctaMode: "external_link", ctaUrl: " " }],
  ["events_source_check", { sourceLabel: null }],
  ["events_source_check", { sourceLabel: " " }],
  ["events_slug_check", { slug: "bad slug" }],
] satisfies [string, Partial<typeof events.$inferInsert>][]) {
  test(`database rejects ${constraint}: ${JSON.stringify(patch)}`, async () => {
    await expect(insertEvent(patch)).rejects.toMatchObject({
      cause: { code: "23514", constraint },
    });
  });
}

test("accepts unlimited free, exact capacity and paid capacity rows", async () => {
  await insertEvent();
  await insertEvent({ slug: "منتدى-الأعمال-a12bc3" });
  await insertEvent({ capacity: 2, registeredCount: 2, entryType: "paid" });
  await insertEvent({ ctaMode: "external_link", ctaUrl: "https://example.test" });
});

test("slug freezes on first publication, including after archival and attempted timestamp removal", async () => {
  const id = await insertEvent();
  await database.db.update(events).set({ slug: "edited-draft" }).where(eq(events.id, id));
  await database.db.update(events).set({ status: "published" }).where(eq(events.id, id));
  const [published] = await database.db
    .select({ publishedAt: events.publishedAt })
    .from(events)
    .where(eq(events.id, id));
  expect(published?.publishedAt).toBeInstanceOf(Date);
  for (const status of ["published", "cancelled", "archived"] as const) {
    await database.db.update(events).set({ status }).where(eq(events.id, id));
    await expect(
      database.db.update(events).set({ slug: "changed" }).where(eq(events.id, id)),
    ).rejects.toMatchObject({ cause: { constraint: "events_publication_immutable" } });
  }
  await expect(
    database.db.update(events).set({ publishedAt: null }).where(eq(events.id, id)),
  ).rejects.toThrow();
});

test("parent/children transaction is atomic and the last translation/day cannot be removed", async () => {
  await expect(
    database.db.transaction(async (tx) => {
      await tx.insert(events).values(eventValues());
    }),
  ).rejects.toMatchObject({ cause: { constraint: "events_translation_required" } });
  const values = eventValues();
  await expect(
    database.db.transaction(async (tx) => {
      await tx.insert(events).values(values);
      await tx
        .insert(eventTranslations)
        .values({ eventId: values.id, locale: "fr", title: "Exemple" });
    }),
  ).rejects.toMatchObject({ cause: { constraint: "events_day_required" } });
  expect(await database.db.select({ id: events.id }).from(events)).toHaveLength(0);
  const id = await insertEvent();
  await expect(
    database.db.delete(eventTranslations).where(eq(eventTranslations.eventId, id)),
  ).rejects.toMatchObject({ cause: { constraint: "events_translation_required" } });
  await expect(
    database.db.delete(eventDays).where(eq(eventDays.eventId, id)),
  ).rejects.toMatchObject({ cause: { constraint: "events_day_required" } });
  await database.db.delete(events).where(eq(events.id, id));
  expect(await database.db.select({ id: eventDays.id }).from(eventDays)).toHaveLength(0);
});

test("translation/day constraints, unique keys and foreign keys reject invalid data", async () => {
  const id = await insertEvent();
  for (const patch of [{ locale: "de" }, { title: " " }, { program: {} }]) {
    await expect(
      database.db.execute(
        sql`update event_translations set ${sql.join(
          Object.entries(patch).map(
            ([key, value]) =>
              sql`${sql.identifier(key)} = ${typeof value === "object" ? JSON.stringify(value) : value}`,
          ),
          sql`, `,
        )} where event_id = ${id}`,
      ),
    ).rejects.toThrow();
  }
  await expect(
    database.db.insert(eventTranslations).values({ eventId: id, locale: "fr", title: "Duplicate" }),
  ).rejects.toThrow();
  await expect(
    database.db
      .insert(eventDays)
      .values({ eventId: id, dayDate: "2026-11-20", startsAt: start, endsAt: end }),
  ).rejects.toThrow();
  await expect(
    database.db
      .update(eventDays)
      .set({ endsAt: new Date(start.getTime() - 1) })
      .where(eq(eventDays.eventId, id)),
  ).rejects.toMatchObject({ cause: { constraint: "event_days_date_order_check" } });
  for (const field of ["organizerId", "domainId", "cityId", "eventTypeId", "createdBy"] as const) {
    await expect(insertEvent({ [field]: v7() })).rejects.toMatchObject({
      cause: { code: "23503" },
    });
  }
  await expect(
    insertEvent({
      slug: (await database.db.select({ slug: events.slug }).from(events))[0]?.slug ?? "",
    }),
  ).rejects.toThrow();
});

test("organizer ownership is unique and review/owner references and names are constrained", async () => {
  const base = { ownerUserId: creatorId, name: "Exemple", slug: "example" };
  for (const patch of [
    { name: " " },
    { slug: "Bad Slug" },
    { ownerUserId: v7() },
    { reviewedBy: v7() },
  ]) {
    await expect(database.db.insert(organizers).values({ ...base, ...patch })).rejects.toThrow();
  }
  await database.db.insert(organizers).values(base);
  await expect(
    database.db.insert(organizers).values({ ...base, slug: "second" }),
  ).rejects.toThrow();
});

test("deferred child requirements allow atomic replacement but prevent orphaning by reassignment", async () => {
  const first = await insertEvent();
  const second = await insertEvent();
  await database.db.transaction(async (tx) => {
    await tx.delete(eventTranslations).where(eq(eventTranslations.eventId, first));
    await tx
      .insert(eventTranslations)
      .values({ eventId: first, locale: "en", title: "Replacement" });
  });
  await expect(
    database.db
      .update(eventTranslations)
      .set({ eventId: second, locale: "ar" })
      .where(eq(eventTranslations.eventId, first)),
  ).rejects.toMatchObject({ cause: { constraint: "events_translation_required" } });
  await expect(
    database.db
      .update(eventDays)
      .set({ eventId: second, dayDate: "2026-11-21" })
      .where(eq(eventDays.eventId, first)),
  ).rejects.toMatchObject({ cause: { constraint: "events_day_required" } });
});

test("concurrent removal cannot commit an event with zero translations", async () => {
  const id = await insertEvent();
  await database.db.insert(eventTranslations).values({ eventId: id, locale: "ar", title: "مثال" });
  const results = await Promise.allSettled(
    ["fr", "ar"].map((locale) =>
      database.db
        .delete(eventTranslations)
        .where(
          sql`${eventTranslations.eventId} = ${id} and ${eventTranslations.locale} = ${locale}`,
        ),
    ),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  expect(
    await database.db
      .select({ id: eventTranslations.id })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, id)),
  ).toHaveLength(1);
});
