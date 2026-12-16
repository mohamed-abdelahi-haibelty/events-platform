import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { emailOutbox } from "@/db/schema/email";
import { createAuth } from "@/lib/auth/create-auth";
import { readSession } from "@/lib/authz/session";
import { session, user } from "@/db/schema/auth";
import { ADMIN } from "@/lib/config";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.stubEnv("BETTER_AUTH_SECRET", "integration-account-secret-32-characters");
const database = createTestDatabase(inject("databaseName"));
const { db } = database;
const identity = { userId: "", role: "admin" as "user" | "admin" };

vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
vi.mock("@/lib/authz", () => ({
  requireAdmin: () =>
    identity.role === "admin" ? { ok: true, value: identity } : { ok: false, code: "FORBIDDEN" },
}));

const { countAccounts, getAccountForAdmin, listAccounts } =
  await import("@/features/admin/account-queries");
const { decideAccountAction } = await import("@/features/admin/account-actions");

beforeEach(async () => {
  await database.reset();
  identity.userId = (await createUser(db, { role: "admin" })).id;
  identity.role = "admin";
});
afterAll(() => database.close());

test("account list searches name, email and phone with status and role filters", async () => {
  const account = await createUser(db, {
    name: "Imported",
    firstName: "Noura",
    lastName: "Sall",
    email: "noura_42@example.test",
    phone: "+22222223333",
    banned: true,
  });
  await createUser(db, { email: "nouraX42@example.test" });
  for (const q of ["Noura Sall", "noura_42", "22223333"]) {
    expect((await listAccounts({ q, status: "suspended", role: "user" })).items).toEqual([
      expect.objectContaining({ id: account.id, name: "Noura Sall", suspended: true }),
    ]);
  }
  expect((await listAccounts({ q: "noura_42" })).items).toHaveLength(1);
  expect((await listAccounts({ q: "Noura Sall", role: "admin" })).items).toHaveLength(0);
  await db
    .update(user)
    .set({ banExpires: new Date("2020-01-01Z") })
    .where(eq(user.id, account.id));
  expect((await listAccounts({ q: "Noura Sall", status: "active" })).items[0]?.suspended).toBe(
    false,
  );
});

test("account cursor is stable and details return aggregate counts to administrators", async () => {
  const actor = await createUser(db, { name: "" });
  const organization = await createOrganizer(db, { ownerUserId: actor.id });
  await createEvent(db, { organizerId: organization.id });
  await createEvent(db, { createdBy: actor.id });
  for (let index = 0; index < ADMIN.pageSize; index++) await createUser(db);
  const first = await listAccounts({});
  expect(first.items).toHaveLength(ADMIN.pageSize);
  expect(first.next).toEqual(expect.any(String));
  const second = await listAccounts({ cursor: first.next ?? undefined });
  expect(first.items.some(({ id }) => second.items.some((item) => item.id === id))).toBe(false);
  // Back to the page that was left, with the position of each page in the whole list.
  expect([first.from, first.previous]).toEqual([1, null]);
  expect(second.from).toBe(ADMIN.pageSize + 1);
  const again = await listAccounts({ cursor: second.previous ?? undefined, back: "1" });
  expect(again.items.map(({ id }) => id)).toEqual(first.items.map(({ id }) => id));
  expect([again.from, again.previous, again.next]).toEqual([1, null, first.next]);
  const detail = await getAccountForAdmin(actor.id);
  expect(detail).toMatchObject({
    name: actor.email,
    registrationCount: 0,
    eventCount: 2,
    organizer: { id: organization.id },
  });
  expect(detail).not.toHaveProperty("registrations");
  identity.role = "user";
  await expect(getAccountForAdmin(actor.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(listAccounts({})).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("suspension revokes cookies and OTP sign-in, queues a notice, and reactivation restores sign-in", async () => {
  const address = "target@example.test";
  let code = "";
  const auth = createAuth(db, {
    secret: "account-mutation-test-secret-of-at-least-32-characters",
    baseURL: "https://example.test",
    sendCode: async (_email, otp) => {
      code = otp;
    },
  });
  async function signIn() {
    await auth.api.sendVerificationOTP({ body: { email: address, type: "sign-in" } });
    return auth.api.signInEmailOTP({ body: { email: address, otp: code }, asResponse: true });
  }
  const original = await signIn();
  const cookie = original.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  const headers = new Headers({ cookie });
  const signedIn = await readSession(auth, db, headers);
  if (!signedIn.ok) throw new Error("Could not sign in");
  const userId = signedIn.value.userId;
  expect(
    await decideAccountAction({ userId, decision: "suspend", reason: " " }, "fr"),
  ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  expect(
    await decideAccountAction({ userId, decision: "suspend", reason: "Règle enfreinte" }, "fr"),
  ).toMatchObject({ ok: true });
  expect(await db.$count(session, eq(session.userId, userId))).toBe(0);
  expect(await readSession(auth, db, headers)).toEqual({ ok: false, code: "ACCOUNT_SUSPENDED" });
  const blocked = await signIn();
  expect(await blocked.json()).toMatchObject({ code: "BANNED_USER" });
  expect((await db.select().from(emailOutbox))[0]).toMatchObject({
    template: "account-suspended",
    toAddress: address,
    payload: {},
  });

  expect(await decideAccountAction({ userId, decision: "reactivate" }, "fr")).toMatchObject({
    ok: false,
    error: { code: "VALIDATION_FAILED" },
  });
  expect(
    await decideAccountAction(
      { userId, decision: "reactivate", reason: "Situation résolue" },
      "fr",
    ),
  ).toMatchObject({ ok: true });
  expect((await signIn()).ok).toBe(true);
  expect(await readSession(auth, db, headers)).toEqual({ ok: false, code: "UNAUTHENTICATED" });
  expect(await db.select().from(auditLog)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: "account.suspended",
        entityId: userId,
        metadata: expect.objectContaining({ reason: "Règle enfreinte" }),
      }),
      expect.objectContaining({
        action: "account.reactivated",
        entityId: userId,
        metadata: expect.objectContaining({ reason: "Situation résolue" }),
      }),
    ]),
  );
});

test("role changes require an active administrator, preserve an administrator, and audit reasons", async () => {
  const original = identity.userId;
  const other = await createUser(db);
  const decide = (userId: string, decision: string) =>
    decideAccountAction({ userId, decision, reason: "Raison de vérification" }, "fr");
  expect(await decide(original, "revoke_admin")).toMatchObject({
    ok: false,
    error: { code: "FORBIDDEN" },
  });
  // An administrator never acts on their own account: a suspension would sign them out.
  expect(await decide(original, "suspend")).toMatchObject({
    ok: false,
    error: { code: "FORBIDDEN" },
  });

  identity.role = "user";
  for (const decision of ["suspend", "reactivate", "grant_admin", "revoke_admin"]) {
    expect(await decide(other.id, decision)).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  }
  identity.role = "admin";
  expect(await decide(other.id, "grant_admin")).toMatchObject({ ok: true });
  expect(await decide(other.id, "revoke_admin")).toMatchObject({ ok: true });
  expect(await db.select().from(auditLog)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: "account.admin_promoted",
        entityId: other.id,
        metadata: expect.objectContaining({ reason: "Raison de vérification" }),
      }),
      expect.objectContaining({
        action: "account.admin_revoked",
        entityId: other.id,
        metadata: expect.objectContaining({ reason: "Raison de vérification" }),
      }),
    ]),
  );
});

test("an administrator cannot suspend their own account, even with another administrator", async () => {
  const second = await createUser(db, { role: "admin" });
  const result = await decideAccountAction(
    { userId: identity.userId, decision: "suspend", reason: "Raison de vérification" },
    "fr",
  );
  expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  const [self] = await db
    .select({ banned: user.banned })
    .from(user)
    .where(eq(user.id, identity.userId));
  expect(self?.banned).not.toBe(true);
  // The other administrator can still be suspended by this one.
  expect(
    await decideAccountAction(
      { userId: second.id, decision: "suspend", reason: "Raison de vérification" },
      "fr",
    ),
  ).toMatchObject({ ok: true });
});

test("account decisions need the same minimum reason as organizer decisions", async () => {
  const other = await createUser(db);
  const short = "x".repeat(ADMIN.reasonMinLength - 1);
  expect(
    await decideAccountAction({ userId: other.id, decision: "suspend", reason: short }, "fr"),
  ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  expect(
    await decideAccountAction(
      { userId: other.id, decision: "suspend", reason: "x".repeat(ADMIN.reasonMinLength) },
      "fr",
    ),
  ).toMatchObject({ ok: true });
});

test("account list shows the organizer behind an account and finds it by organizer name or a spaced phone", async () => {
  const owner = await createUser(db, {
    firstName: "Faisal",
    lastName: "Shehri",
    phone: "+22236000001",
  });
  await createOrganizer(db, { ownerUserId: owner.id, name: "Comedy Pod", status: "approved" });
  const plain = await createUser(db, { name: "", firstName: null, lastName: null });
  const organizers = await listAccounts({ role: "organizer" });
  expect(organizers.items).toEqual([
    expect.objectContaining({
      id: owner.id,
      organizer: { name: "Comedy Pod", status: "approved" },
      createdAt: expect.any(Date),
    }),
  ]);
  expect(organizers.total).toBe(1);
  for (const q of ["Comedy", "36 00 00 01", "00222 36000001"]) {
    expect((await listAccounts({ q })).items.map(({ id }) => id)).toEqual([owner.id]);
  }
  // An account without a name is reported as such, not under its email.
  const nameless = (await listAccounts({ q: plain.email })).items[0];
  expect(nameless).toMatchObject({ id: plain.id, named: null, organizer: null });
  // Oldest first walks the same accounts in the other direction.
  const newest = (await listAccounts({})).items.map(({ id }) => id);
  const oldest = (await listAccounts({ sort: "oldest" })).items.map(({ id }) => id);
  expect(oldest).toEqual([...newest].reverse());
  expect(await countAccounts()).toEqual({
    all: 3,
    admin: 1,
    user: 2,
    organizer: 1,
    active: 3,
    suspended: 0,
  });
});
