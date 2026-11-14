import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { user } from "@/db/schema/auth";
import { cities, domains } from "@/db/schema/taxonomy";
import { userInterests } from "@/db/schema/user-interests";
import { v7 } from "uuid";

const actor = vi.hoisted(() => ({ userId: "", allowed: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ dnt: "1" }) }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz", () => ({
  requireUser: async () =>
    actor.allowed
      ? { ok: true, value: { userId: actor.userId } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const actions = await import("@/features/profile/actions");
const queries = await import("@/features/profile/queries");
const otherId = v7();
const cityId = v7();
const domainIds = [v7(), v7(), v7()] as const;
const profile = {
  firstName: "Sara",
  lastName: "Exemple",
  birthDate: "2000-01-01",
  phone: "22123456",
  cityId,
};
beforeEach(async () => {
  await database.reset();
  actor.userId = v7();
  actor.allowed = true;
  await database.db
    .insert(user)
    .values(
      [actor.userId, otherId].map((id) => ({ id, name: "Fixture", email: `${id}@example.test` })),
    );
  await database.db
    .insert(cities)
    .values({ id: cityId, slug: "city", nameFr: "Ville", nameAr: "مدينة", nameEn: "City" });
  await database.db.insert(domains).values(
    domainIds.map((id, i) => ({
      id,
      slug: `domain-${i}`,
      nameFr: "Domaine",
      nameAr: "مجال",
      nameEn: "Domain",
    })),
  );
});
afterAll(() => database.close());

test("profile writes and reads use only the caller; payload identity/email/role are ignored", async () => {
  expect(
    await actions.saveProfileAction(
      { ...profile, userId: otherId, email: "hijack@example.test", role: "admin" },
      "ar",
    ),
  ).toMatchObject({ ok: true });
  const rows = await database.db.select().from(user).orderBy(user.id);
  expect(rows.find((row) => row.id === otherId)).toMatchObject({
    firstName: null,
    profileCompletedAt: null,
  });
  expect(rows.find((row) => row.id === actor.userId)).toMatchObject({
    firstName: "Sara",
    phone: "+22222123456",
    locale: "ar",
    role: null,
  });
  expect(await queries.getOwnProfile()).toMatchObject({
    firstName: "Sara",
    email: `${actor.userId}@example.test`,
  });
  const completedAt = rows.find((row) => row.id === actor.userId)?.profileCompletedAt;
  await actions.saveProfileAction({ ...profile, firstName: "Amina" }, "en");
  expect((await queries.getOwnProfile())?.profileCompletedAt).toEqual(completedAt);
});

test("unknown, merged and inactive cities fail without completing a profile", async () => {
  for (const city of [v7(), cityId]) {
    if (city === cityId)
      await database.db.update(cities).set({ isActive: false }).where(eq(cities.id, cityId));
    expect(await actions.saveProfileAction({ ...profile, cityId: city }, "fr")).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
  }
  const target = v7();
  await database.db
    .insert(cities)
    .values({ id: target, slug: "target", nameFr: "Ville", nameAr: "مدينة", nameEn: "City" });
  await database.db
    .update(cities)
    .set({ isActive: true, mergedIntoId: target })
    .where(eq(cities.id, cityId));
  expect(await actions.saveProfileAction(profile, "fr")).toMatchObject({ ok: false });
  expect((await queries.getOwnProfile())?.profileCompletedAt).toBeNull();
});

test("interest replacement is atomic, deduplicated, private, and accepts none", async () => {
  await actions.saveInterestsAction(
    { domainIds: [domainIds[0], domainIds[1], domainIds[0]], userId: otherId },
    "fr",
  );
  expect((await queries.listOwnInterests()).sort()).toEqual(domainIds.slice(0, 2).sort());
  await database.db.insert(userInterests).values({ userId: otherId, domainId: domainIds[2] });
  expect(
    await actions.saveInterestsAction({ domainIds: [domainIds[2], v7()] }, "fr"),
  ).toMatchObject({ ok: false });
  expect((await queries.listOwnInterests()).sort()).toEqual(domainIds.slice(0, 2).sort());
  await actions.saveInterestsAction({ domainIds: [] }, "fr");
  expect(await queries.listOwnInterests()).toEqual([]);
  expect(
    await database.db.select().from(userInterests).where(eq(userInterests.userId, otherId)),
  ).toHaveLength(1);
});

test("concurrent replacements produce one complete set", async () => {
  const sets = [domainIds.slice(0, 2), domainIds.slice(2)];
  await Promise.all(sets.map((domainIds) => actions.saveInterestsAction({ domainIds }, "fr")));
  const saved = (await queries.listOwnInterests()).sort();
  expect(sets.some((set) => JSON.stringify(set.sort()) === JSON.stringify(saved))).toBe(true);
});

test("inactive or merged interests cannot be newly selected", async () => {
  await database.db.update(domains).set({ isActive: false }).where(eq(domains.id, domainIds[0]));
  expect(await actions.saveInterestsAction({ domainIds: [domainIds[0]] }, "fr")).toMatchObject({
    ok: false,
  });
  await database.db
    .update(domains)
    .set({ mergedIntoId: domainIds[2] })
    .where(eq(domains.id, domainIds[1]));
  expect(await actions.saveInterestsAction({ domainIds: [domainIds[1]] }, "fr")).toMatchObject({
    ok: false,
  });
});

test("unauthenticated actions/queries cannot access personal data", async () => {
  actor.allowed = false;
  expect(await actions.saveProfileAction(profile, "fr")).toMatchObject({
    ok: false,
    error: { code: "UNAUTHENTICATED" },
  });
  expect(await actions.saveInterestsAction({ domainIds: [] }, "fr")).toMatchObject({
    ok: false,
    error: { code: "UNAUTHENTICATED" },
  });
  await expect(queries.getOwnProfile()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await expect(queries.listOwnInterests()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
});
