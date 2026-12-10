import { randomBytes } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer } from "../helpers/factories";
import { user } from "@/db/schema/auth";
import { emailOutbox } from "@/db/schema/email";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import { cities, domains } from "@/db/schema/taxonomy";
import { userInterests } from "@/db/schema/user-interests";
import { v7 } from "uuid";

const actor = vi.hoisted(() => ({ userId: "", allowed: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/navigation", () => ({ redirect: vi.fn() }));
const nextCache = vi.hoisted(() => ({ refresh: vi.fn(), updateTag: vi.fn() }));
vi.mock("next/cache", () => nextCache);
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ dnt: "1" }),
  cookies: async () => ({ set: vi.fn() }),
}));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz", () => {
  const session = async () =>
    actor.allowed
      ? { ok: true, value: { userId: actor.userId } }
      : { ok: false, code: "UNAUTHENTICATED" };
  return { requireUser: session, getSession: session };
});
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
    locale: "fr",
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

test("saving interests clears the reader's stale For you pages in the browser", async () => {
  const { readerTag } = await import("@/lib/cache/tags");
  nextCache.updateTag.mockClear();
  await actions.saveInterestsAction({ domainIds: [domainIds[0]] }, "fr");
  // updateTag (not refresh alone) makes the browser drop its prefetched calendar pages.
  expect(nextCache.updateTag).toHaveBeenCalledWith(readerTag(actor.userId));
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

test("preferences update only the caller and profile edits preserve the saved language", async () => {
  expect(
    await actions.savePreferencesAction(
      { locale: "ar", remindersEnabled: false, userId: otherId },
      "fr",
    ),
  ).toMatchObject({ ok: true });
  expect(await queries.getOwnProfile()).toMatchObject({ locale: "ar", remindersEnabled: false });
  expect(
    await database.db
      .select({ locale: user.locale, reminders: user.remindersEnabled })
      .from(user)
      .where(eq(user.id, otherId)),
  ).toEqual([{ locale: "fr", reminders: true }]);
  await actions.saveProfileAction(profile, "en");
  expect((await queries.getOwnProfile())?.locale).toBe("ar");
  await actions.savePreferencesAction({ locale: "en", remindersEnabled: true }, "ar");
  await actions.saveProfileAction({ ...profile, firstName: "Amina" }, "ar");
  expect((await queries.getOwnProfile())?.locale).toBe("en");
  actor.allowed = false;
  expect(
    await actions.savePreferencesAction({ locale: "fr", remindersEnabled: true }, "fr"),
  ).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
});

test("turning reminders off removes the caller's queued reminders only", async () => {
  const event = await createEvent(database.db, { status: "published" });
  const keys: string[] = [];
  for (const userId of [actor.userId, otherId]) {
    const id = v7();
    await database.db.insert(registrations).values({
      id,
      eventId: event.id,
      userId,
      sharedProfile: { first_name: "Prénom", last_name: "Nom" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: new Date(),
      cardToken: randomBytes(16).toString("base64url"),
      qrNonce: randomBytes(12).toString("base64url"),
    });
    keys.push(`reminder:d3:${id}`);
  }
  await database.db.insert(emailOutbox).values(
    keys.map((dedupeKey) => ({
      toAddress: "fixture@example.test",
      template: "reminder",
      payload: {},
      locale: "fr",
      priority: 3,
      dedupeKey,
    })),
  );
  await actions.savePreferencesAction({ locale: "fr", remindersEnabled: true }, "fr");
  expect(await database.db.select().from(emailOutbox)).toHaveLength(2);
  await actions.savePreferencesAction({ locale: "fr", remindersEnabled: false }, "fr");
  expect(
    (await database.db.select({ key: emailOutbox.dedupeKey }).from(emailOutbox)).map(
      (row) => row.key,
    ),
  ).toEqual([keys[1]]);
});

test("a failed insert rolls back the deleted interests", async () => {
  await actions.saveInterestsAction({ domainIds: [domainIds[0]] }, "fr");
  await database.db.execute(
    sql`create function fail_interest_insert() returns trigger language plpgsql as $$ begin raise exception 'fixture insertion failure'; end $$`,
  );
  await database.db.execute(
    sql`create trigger fail_interest_insert before insert on user_interests for each row execute function fail_interest_insert()`,
  );
  try {
    expect(await actions.saveInterestsAction({ domainIds: [domainIds[1]] }, "fr")).toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(await queries.listOwnInterests()).toEqual([domainIds[0]]);
  } finally {
    await database.db.execute(sql`drop trigger fail_interest_insert on user_interests`);
    await database.db.execute(sql`drop function fail_interest_insert()`);
  }
});

test("the registration guard returns completed profiles and routes incomplete users back through onboarding", async () => {
  const { redirect } = await import("@/lib/i18n/navigation");
  vi.mocked(redirect).mockImplementationOnce(() => {
    throw new Error("onboarding redirect");
  });
  await expect(
    queries.requireCompletedProfile("/en/registrations?from=event", "en"),
  ).rejects.toThrow("onboarding redirect");
  expect(redirect).toHaveBeenLastCalledWith({
    locale: "en",
    href: { pathname: "/welcome", query: { next: "/en/registrations?from=event" } },
  });
  await actions.saveProfileAction(profile, "en");
  expect(await queries.requireCompletedProfile("/en/registrations?from=event", "en")).toMatchObject(
    { firstName: "Sara" },
  );
  actor.allowed = false;
  vi.mocked(redirect).mockImplementationOnce(() => {
    throw new Error("sign-in redirect");
  });
  await expect(queries.requireCompletedProfile("/en/registrations", "en")).rejects.toThrow(
    "sign-in redirect",
  );
  expect(redirect).toHaveBeenLastCalledWith({
    locale: "en",
    href: { pathname: "/sign-in", query: { next: "/en/registrations" } },
  });
});

test("the shell's account summary says whether the person is an approved organizer", async () => {
  expect(await queries.getAccountSummary("fr")).toMatchObject({
    organizer: false,
    organizerRequest: null,
  });
  const organizer = await createOrganizer(database.db, {
    ownerUserId: actor.userId,
    status: "pending",
  });
  // A request that is not approved: its page is offered, not the workspace.
  expect(await queries.getAccountSummary("fr")).toMatchObject({
    organizer: false,
    organizerRequest: "pending",
  });
  await database.db
    .update(organizers)
    .set({ status: "approved" })
    .where(eq(organizers.id, organizer.id));
  expect(await queries.getAccountSummary("ar")).toMatchObject({
    organizer: true,
    organizerRequest: null,
  });
  actor.allowed = false;
  expect(await queries.getAccountSummary("fr")).toBeNull();
});
