import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { auditLog } from "@/db/schema/audit";
import { user } from "@/db/schema/auth";
import { userInterests } from "@/db/schema/user-interests";
import { organizers } from "@/db/schema/organizers";
import { events } from "@/db/schema/events";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { deleteTaxonomy, saveTaxonomy } from "@/features/taxonomy/admin-service";

import { mergeTaxonomy, readTaxonomyMerge } from "@/features/taxonomy/merge-service";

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

test("a slug already taken, even by a deleted entry, is named as such", async () => {
  const admin = await createUser(db, { role: "admin" });
  const first = await saveTaxonomy(db, admin.id, { ...values, slug: "musique" });
  await expect(saveTaxonomy(db, admin.id, { ...values, slug: "musique" })).rejects.toMatchObject({
    code: "TAXONOMY_SLUG_TAKEN",
  });
  await deleteTaxonomy(db, admin.id, { kind: "domain", id: first.id });
  await expect(saveTaxonomy(db, admin.id, { ...values, slug: "musique" })).rejects.toMatchObject({
    code: "TAXONOMY_SLUG_TAKEN",
  });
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

async function mergeFixture(kind: "domain" | "city" = "domain") {
  const admin = await createUser(db, { role: "admin" });
  const source = await saveTaxonomy(db, admin.id, { ...values, kind });
  const target = await saveTaxonomy(db, admin.id, { ...values, kind });
  const input = { kind, sourceId: source.id, targetId: target.id };
  return { admin, source, target, input };
}

test("domain merge moves events, deduplicates interests, marks the source and audits", async () => {
  const { admin, source, target, input } = await mergeFixture();
  const participant = await createUser(db);
  await db.insert(userInterests).values([
    { userId: admin.id, domainId: source.id },
    { userId: admin.id, domainId: target.id },
    { userId: participant.id, domainId: source.id },
  ]);
  const first = await createEvent(db, { domainId: source.id, status: "published" });
  const second = await createEvent(db, { domainId: source.id });
  expect(await readTaxonomyMerge(db, input)).toMatchObject({
    source: { slug: source.slug, eventCount: 2, interestCount: 2 },
    target: { slug: target.slug },
  });
  await mergeTaxonomy(db, admin.id, input);
  expect((await db.select().from(events)).map(({ id, domainId }) => [id, domainId])).toEqual(
    expect.arrayContaining([
      [first.id, target.id],
      [second.id, target.id],
    ]),
  );
  expect(
    await db
      .select({ userId: userInterests.userId, domainId: userInterests.domainId })
      .from(userInterests),
  ).toEqual(
    expect.arrayContaining([
      { userId: admin.id, domainId: target.id },
      { userId: participant.id, domainId: target.id },
    ]),
  );
  expect(await db.$count(userInterests)).toBe(2);
  expect((await db.select().from(domains).where(eq(domains.id, source.id)))[0]).toMatchObject({
    mergedIntoId: target.id,
    isActive: false,
  });
  expect(
    (await db.select().from(auditLog).where(eq(auditLog.action, "taxonomy.merged")))[0],
  ).toMatchObject({
    entityId: source.id,
    actorId: admin.id,
    metadata: { relatedId: target.id, count: 2 },
  });

  const final = await saveTaxonomy(db, admin.id, values);
  await mergeTaxonomy(db, admin.id, { ...input, sourceId: target.id, targetId: final.id });
  expect((await db.select().from(domains).where(eq(domains.id, source.id)))[0]?.mergedIntoId).toBe(
    final.id,
  );
});

test("city merge moves profile and organizer references and rolls back if audit insertion fails", async () => {
  const { admin, source, target, input } = await mergeFixture("city");
  const participant = await createUser(db, { cityId: source.id });
  const organization = await createOrganizer(db, {
    ownerUserId: participant.id,
    cityId: source.id,
  });
  const event = await createEvent(db, { cityId: source.id, organizerId: organization.id });
  await db.execute(
    sql`alter table audit_log add constraint reject_test_merge check (action <> 'taxonomy.merged')`,
  );
  try {
    await expect(mergeTaxonomy(db, admin.id, input)).rejects.toThrow();
    expect((await db.select().from(events).where(eq(events.id, event.id)))[0]?.cityId).toBe(
      source.id,
    );
    expect((await db.select().from(user).where(eq(user.id, participant.id)))[0]?.cityId).toBe(
      source.id,
    );
    expect((await db.select().from(cities).where(eq(cities.id, source.id)))[0]).toMatchObject({
      isActive: true,
      mergedIntoId: null,
    });
    expect(await db.$count(auditLog, eq(auditLog.action, "taxonomy.merged"))).toBe(0);
  } finally {
    await db.execute(sql`alter table audit_log drop constraint reject_test_merge`);
  }
  await mergeTaxonomy(db, admin.id, input);
  expect((await db.select().from(user).where(eq(user.id, participant.id)))[0]?.cityId).toBe(
    target.id,
  );
  expect(
    (await db.select().from(organizers).where(eq(organizers.id, organization.id)))[0]?.cityId,
  ).toBe(target.id);
  expect((await db.select().from(events).where(eq(events.id, event.id)))[0]?.cityId).toBe(
    target.id,
  );
});

test("merge rejects self, cross-kind, and already merged targets", async () => {
  const { admin, source, target, input } = await mergeFixture();
  const city = await saveTaxonomy(db, admin.id, { ...values, kind: "city" });
  const spare = await saveTaxonomy(db, admin.id, values);
  await expect(mergeTaxonomy(db, admin.id, { ...input, targetId: source.id })).rejects.toThrow();
  await expect(mergeTaxonomy(db, admin.id, { ...input, targetId: city.id })).rejects.toThrow();
  await mergeTaxonomy(db, admin.id, input);
  await expect(
    mergeTaxonomy(db, admin.id, { ...input, sourceId: spare.id, targetId: source.id }),
  ).rejects.toThrow();
  expect(await db.$count(auditLog, eq(auditLog.action, "taxonomy.merged"))).toBe(1);
  expect(target.id).not.toBe(city.id);
});
