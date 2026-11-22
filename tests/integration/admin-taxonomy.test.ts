import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { domains, eventTypes } from "@/db/schema/taxonomy";
import { events } from "@/db/schema/events";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createUser } from "../helpers/factories";
import { deleteTaxonomy, saveTaxonomy } from "@/features/taxonomy/admin-service";

const database = createTestDatabase(inject("databaseName"));
const { db } = database;
beforeEach(() => database.reset());
afterAll(() => database.close());

const values = {
  kind: "domain" as const,
  nameFr: "Éducation locale",
  nameAr: "التعليم المحلي",
  nameEn: "Local education",
  slug: "",
  position: 5,
  isActive: true,
};

test("admin taxonomy stores three names, generates unique slugs, and edits unused entries", async () => {
  const admin = await createUser(db, { role: "admin" });
  const first = await saveTaxonomy(db, admin.id, values);
  const other = await saveTaxonomy(db, admin.id, values);
  expect(first.slug).toBe("education-locale");
  expect(other.slug).toBe("education-locale-2");
  await saveTaxonomy(db, admin.id, {
    ...values,
    id: first.id,
    slug: "local",
    position: 3,
    isActive: false,
  });
  expect((await db.select().from(domains).where(eq(domains.id, first.id)))[0]).toMatchObject({
    slug: "local",
    nameFr: values.nameFr,
    nameAr: values.nameAr,
    nameEn: values.nameEn,
    position: 3,
    isActive: false,
  });
  await deleteTaxonomy(db, admin.id, { kind: "domain", id: first.id });
  expect((await db.select().from(domains).where(eq(domains.id, first.id)))[0]?.isDeleted).toBe(
    true,
  );
});

test("once referenced, a slug and item are protected even after the event changes category", async () => {
  const admin = await createUser(db, { role: "admin" });
  const item = await saveTaxonomy(db, admin.id, { ...values, kind: "event_type" });
  const event = await createEvent(db, { eventTypeId: item.id });
  await db.update(events).set({ eventTypeId: null }).where(eq(events.id, event.id));
  await expect(
    saveTaxonomy(db, admin.id, { ...values, kind: "event_type", id: item.id, slug: "changed" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    deleteTaxonomy(db, admin.id, { kind: "event_type", id: item.id }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect((await db.select().from(eventTypes).where(eq(eventTypes.id, item.id)))[0]?.wasUsed).toBe(
    true,
  );
});
