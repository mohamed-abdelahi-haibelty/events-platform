import { eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createUser, createOrganizer, createEvent } from "../helpers/factories";
import { organizers } from "@/db/schema/organizers";
import { events } from "@/db/schema/events";

const actor = vi.hoisted(() => ({ userId: "", role: "user" as "user" | "admin", denied: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    actor.denied
      ? { ok: false, code: actor.denied }
      : { ok: true, value: { userId: actor.userId, role: actor.role } },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const guards = await import("@/lib/authz");
const eventQueries = await import("@/features/events/queries");
const organizerQueries = await import("@/features/organizers/queries");
let owner: Awaited<ReturnType<typeof createOrganizer>>;
let event: Awaited<ReturnType<typeof createEvent>>;
beforeEach(async () => {
  await database.reset();
  const account = await createUser(database.db);
  actor.userId = account.id;
  actor.role = "user";
  actor.denied = "";
  owner = await createOrganizer(database.db, { ownerUserId: account.id });
  event = await createEvent(database.db, {
    createdBy: account.id,
    organizerId: owner.id,
    sourceLabel: null,
  });
});
afterAll(() => database.close());

test("approved owner can access the organizer and manage its event", async () => {
  expect(await guards.requireOrganizerAccess(owner.id)).toMatchObject({
    ok: true,
    value: { userId: actor.userId, organizerId: owner.id },
  });
  expect(await guards.requireEventAccess(event.id, "manage")).toMatchObject({
    ok: true,
    value: { eventId: event.id, organizerId: owner.id },
  });
  expect(await eventQueries.getEventForOwner(event.id)).toMatchObject({
    id: event.id,
    translations: [{ locale: "fr", title: "Événement exemple" }],
    days: [{ dayDate: "2026-11-20" }],
  });
  expect(await organizerQueries.getOrganizerForUser()).toMatchObject({
    id: owner.id,
    status: "approved",
  });
});
for (const status of ["pending", "rejected", "suspended"] as const)
  test(`${status} owners cannot manage events`, async () => {
    await database.db.update(organizers).set({ status }).where(eq(organizers.id, owner.id));
    expect(await guards.requireOrganizerAccess(owner.id)).toEqual({ ok: false, code: "FORBIDDEN" });
    expect(await guards.requireEventAccess(event.id, "manage")).toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
    await expect(eventQueries.getEventForOwner(event.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await organizerQueries.getOrganizerForUser()).toMatchObject({ id: owner.id, status });
  });
test("another owner and an unrelated admin cannot manage an organizer event", async () => {
  actor.userId = (await createUser(database.db)).id;
  expect(await guards.requireOrganizerAccess(owner.id)).toEqual({ ok: false, code: "FORBIDDEN" });
  expect(await guards.requireEventAccess(event.id, "manage")).toEqual({
    ok: false,
    code: "FORBIDDEN",
  });
  expect(await organizerQueries.getOrganizerForUser()).toBeNull();
  actor.role = "admin";
  expect(await guards.requireEventAccess(event.id, "manage")).toEqual({
    ok: false,
    code: "FORBIDDEN",
  });
  await expect(eventQueries.getEventForOwner(event.id)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});
test("only admin can manage a seeded event; scan capabilities remain denied", async () => {
  await database.db
    .update(events)
    .set({ organizerId: null, sourceLabel: "Synthetic source" })
    .where(eq(events.id, event.id));
  expect(await guards.requireEventAccess(event.id, "manage")).toEqual({
    ok: false,
    code: "FORBIDDEN",
  });
  actor.role = "admin";
  expect(await guards.requireEventAccess(event.id, "manage")).toMatchObject({
    ok: true,
    value: { organizerId: null },
  });
  expect(await guards.requireEventAccess(event.id, "scan")).toEqual({
    ok: false,
    code: "FORBIDDEN",
  });
  expect(await guards.requireEventAccess(event.id, "check_in")).toEqual({
    ok: false,
    code: "FORBIDDEN",
  });
});
test("session failures are preserved, including account suspension", async () => {
  for (const code of ["UNAUTHENTICATED", "ACCOUNT_SUSPENDED"]) {
    actor.denied = code;
    expect(await guards.requireEventAccess(event.id, "manage")).toEqual({ ok: false, code });
    expect(await guards.requireOrganizerAccess(owner.id)).toEqual({ ok: false, code });
    await expect(organizerQueries.getOrganizerForUser()).rejects.toMatchObject({ code });
  }
});
test("missing and malformed identifiers fail closed; owners get their own scanner scope", async () => {
  for (const id of ["not-an-id", "019cba22-0000-7000-8000-000000000099"]) {
    for (const capability of ["manage", "scan", "check_in"] as const) {
      expect(await guards.requireEventAccess(id, capability)).toEqual({
        ok: false,
        code: "FORBIDDEN",
      });
    }
    expect(await guards.requireOrganizerAccess(id)).toEqual({ ok: false, code: "FORBIDDEN" });
  }
  expect(await guards.requireEventAccess(event.id, "scan")).toMatchObject({
    ok: true,
    value: { userId: actor.userId, eventId: event.id, organizerId: owner.id, scanAgent: false },
  });
});

test("long events page days by stable local date without dropping the tail", async () => {
  const long = await createEvent(database.db, {
    createdBy: actor.userId,
    organizerId: owner.id,
    endsAt: new Date("2027-04-20T18:00Z"),
  });
  const first = await eventQueries.getEventForOwner(long.id);
  expect(first?.days).toHaveLength(100);
  expect(first?.nextDayCursor).toBe(first?.days.at(-1)?.dayDate);
  const second = await eventQueries.getEventForOwner(long.id, first?.nextDayCursor ?? undefined);
  expect(second?.days.length).toBeGreaterThan(0);
  expect((second?.days[0]?.dayDate ?? "") > (first?.nextDayCursor ?? "")).toBe(true);
  expect(second?.nextDayCursor).toBeNull();
  await expect(eventQueries.getEventForOwner(long.id, "invalid")).rejects.toMatchObject({
    code: "VALIDATION_FAILED",
  });
});

test("organizer suspension blocks management but preserves published event-day access", async () => {
  await database.db
    .update(events)
    .set({ status: "published", qrEnabled: true })
    .where(eq(events.id, event.id));
  await database.db
    .update(organizers)
    .set({ status: "suspended" })
    .where(eq(organizers.id, owner.id));
  expect(await guards.requireOrganizerAccess(owner.id)).toMatchObject({ ok: false });
  expect(await guards.requireEventAccess(event.id, "manage")).toMatchObject({ ok: false });
  expect(await guards.requireEventAccess(event.id, "operate")).toMatchObject({
    ok: true,
    value: { scanAgent: false },
  });
  expect(await guards.requireEventAccess(event.id, "scan")).toMatchObject({ ok: true });
  expect(await eventQueries.getPublishedEventBySlug(event.slug, "fr")).toMatchObject({
    id: event.id,
  });

  const agent = await createUser(database.db);
  const { eventStaff } = await import("@/db/schema/event-staff");
  await database.db
    .insert(eventStaff)
    .values({ userId: agent.id, eventId: event.id, email: agent.email, invitedBy: actor.userId });
  actor.userId = agent.id;
  expect(await guards.requireEventAccess(event.id, "scan")).toMatchObject({
    ok: true,
    value: { scanAgent: true },
  });
  expect(await guards.requireEventAccess(event.id, "operate")).toMatchObject({ ok: false });
  actor.denied = "ACCOUNT_SUSPENDED";
  expect(await guards.requireEventAccess(event.id, "checkin")).toMatchObject({
    ok: false,
    code: "ACCOUNT_SUSPENDED",
  });
});
