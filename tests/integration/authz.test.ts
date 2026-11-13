import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { user, session } from "@/db/schema/auth";
import { auditLog } from "@/db/schema/audit";
import { createAuth } from "@/lib/auth/create-auth";
import { readSession, adminAccess } from "@/lib/authz/session";
import { suspendUser } from "@/lib/authz/suspension";

vi.mock("server-only", () => ({}));
const database = createTestDatabase(inject("databaseName"));
const codes = new Map<string, string>();
const auth = createAuth(database.db, {
  secret: "integration-authz-secret-of-at-least-32-characters",
  baseURL: "https://example.test",
  sendCode: async (email, code) => {
    codes.set(email, code);
  },
});
beforeEach(() => database.reset());
afterAll(() => database.close());
async function login(email: string) {
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  const response = await auth.api.signInEmailOTP({
    body: { email, otp: codes.get(email) ?? "" },
    asResponse: true,
  });
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const headers = new Headers({ cookie });
  const identity = await readSession(auth, database.db, headers);
  if (!identity.ok) throw new Error("Fixture sign-in failed");
  return { headers, identity: identity.value };
}

test("ordinary users cannot administer; authorized suspension audits and revokes sessions", async () => {
  const actor = await login("admin@example.test");
  const target = await login("participant@example.test");
  expect(adminAccess(target.identity)).toEqual({ ok: false, code: "FORBIDDEN" });
  await expect(
    suspendUser(database.db, target.identity.userId, actor.identity.userId, "Policy breach"),
  ).rejects.toThrow();
  expect(await database.db.select().from(auditLog)).toHaveLength(0);
  await database.db.update(user).set({ role: "admin" }).where(eq(user.id, actor.identity.userId));
  await suspendUser(database.db, actor.identity.userId, target.identity.userId, "Policy breach");
  expect(
    await database.db.select().from(session).where(eq(session.userId, target.identity.userId)),
  ).toHaveLength(0);
  expect(await readSession(auth, database.db, target.headers)).toEqual({
    ok: false,
    code: "ACCOUNT_SUSPENDED",
  });
  expect(await database.db.select().from(auditLog)).toMatchObject([
    {
      action: "account.suspended",
      actorId: actor.identity.userId,
      entityId: target.identity.userId,
    },
  ]);
  await auth.api.sendVerificationOTP({
    body: { email: "participant@example.test", type: "sign-in" },
  });
  await expect(
    auth.api.signInEmailOTP({
      body: { email: "participant@example.test", otp: codes.get("participant@example.test") ?? "" },
    }),
  ).rejects.toMatchObject({ body: { code: "BANNED_USER" } });
});

test("cookie-cached requests avoid the session table; revocation and role changes are immediate", async () => {
  const signedIn = await login("cached@example.test");
  const spy = vi.spyOn(database.db.$client, "query");
  expect((await readSession(auth, database.db, signedIn.headers)).ok).toBe(true);
  const queries = spy.mock.calls.map((args) =>
    typeof args[0] === "string" ? args[0] : String((args[0] as unknown as { text: string }).text),
  );
  expect(queries.some((query) => /\bfrom\s+"session"/i.test(query))).toBe(false);
  expect(queries.some((query) => /\bfrom\s+"user"/i.test(query))).toBe(true);
  spy.mockRestore();
  await database.db
    .update(user)
    .set({ role: "admin" })
    .where(eq(user.id, signedIn.identity.userId));
  const promoted = await readSession(auth, database.db, signedIn.headers);
  expect(promoted).toMatchObject({ ok: true, value: { role: "admin" } });
  await database.db
    .update(user)
    .set({ sessionsRevokedAt: new Date(Date.now() + 1) })
    .where(eq(user.id, signedIn.identity.userId));
  expect(await readSession(auth, database.db, signedIn.headers)).toEqual({
    ok: false,
    code: "UNAUTHENTICATED",
  });
});

test("HTTPS session cookies are host-prefixed, secure, HttpOnly and SameSite=Lax", async () => {
  await auth.api.sendVerificationOTP({ body: { email: "cookie@example.test", type: "sign-in" } });
  const response = await auth.api.signInEmailOTP({
    body: { email: "cookie@example.test", otp: codes.get("cookie@example.test") ?? "" },
    asResponse: true,
  });
  const cookies = response.headers.getSetCookie();
  const sessionCookie = cookies.find((cookie) => cookie.startsWith("__Host-hec.session_token="));
  expect(sessionCookie).toBeDefined();
  expect(sessionCookie).toMatch(/; Secure/i);
  expect(sessionCookie).toMatch(/; HttpOnly/i);
  expect(sessionCookie).toMatch(/; SameSite=Lax/i);
  expect(sessionCookie).not.toMatch(/; Domain=/i);
});

test("audit entries roll back with the mutation; metadata rejects personal data", async () => {
  const { writeAudit } = await import("@/lib/audit");
  const target = await login("rollback@example.test");
  await expect(
    database.db.transaction(async (tx) => {
      await tx.update(user).set({ role: "admin" }).where(eq(user.id, target.identity.userId));
      await writeAudit(tx, {
        actorId: null,
        actorRole: "system",
        action: "account.admin_promoted",
        entityType: "user",
        entityId: target.identity.userId,
      });
      throw new Error("abort mutation");
    }),
  ).rejects.toThrow("abort mutation");
  expect(await database.db.select().from(auditLog)).toHaveLength(0);
  expect(await readSession(auth, database.db, target.headers)).toMatchObject({
    ok: true,
    value: { role: "user" },
  });
  await expect(
    database.db.transaction((tx) =>
      writeAudit(tx, {
        actorId: null,
        actorRole: "system",
        action: "account.admin_promoted",
        entityType: "user",
        entityId: target.identity.userId,
        metadata: { email: "private@example.test" } as never,
      }),
    ),
  ).rejects.toThrow();
});

test("administrator seed promotes only verified accounts and is idempotent", async () => {
  const { seedAdmin } = await import("@/db/seed-admin-data");
  await expect(seedAdmin(database.db, "missing@example.test")).rejects.toThrow();
  await login("seed@example.test");
  expect(await seedAdmin(database.db, "seed@example.test")).toBe(true);
  expect(await seedAdmin(database.db, "seed@example.test")).toBe(false);
  expect(await database.db.select().from(auditLog)).toHaveLength(1);
});

let requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/lib/auth/server", () => ({ auth }));
test("requireAdmin rejects a normal authenticated user and accepts an administrator", async () => {
  const { requireAdmin } = await import("@/lib/authz");
  const signedIn = await login("guard@example.test");
  requestHeaders = signedIn.headers;
  expect(await requireAdmin()).toEqual({ ok: false, code: "FORBIDDEN" });
  await database.db
    .update(user)
    .set({ role: "admin" })
    .where(eq(user.id, signedIn.identity.userId));
  expect(await requireAdmin()).toMatchObject({ ok: true, value: { role: "admin" } });
});
