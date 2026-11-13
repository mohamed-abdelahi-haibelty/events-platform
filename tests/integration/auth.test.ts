import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { verification } from "@/db/schema/auth";
import { createAuth } from "@/lib/auth/create-auth";

vi.mock("server-only", () => ({}));
const database = createTestDatabase(inject("databaseName"));
const delivered = new Map<string, string>();
const auth = createAuth(database.db, {
  secret: "integration-auth-secret-with-at-least-32-characters",
  baseURL: "http://localhost:3000",
  sendCode: async (email, code) => {
    delivered.set(email, code);
  },
});
beforeEach(async () => {
  await database.reset();
  delivered.clear();
});
afterAll(() => database.close());
const email = "participant@example.test";
const send = () => auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
const signIn = (otp = delivered.get(email) ?? "") =>
  auth.api.signInEmailOTP({ body: { email, otp } });

test("new and existing accounts receive the same code-request response", async () => {
  const first = await send();
  const result = await signIn();
  expect(result.user.emailVerified).toBe(true);
  expect(result.user).toMatchObject({ role: "user" });
  expect(await send()).toEqual(first);
  expect((await signIn()).user.id).toBe(result.user.id);
});

test("codes are six digits, hashed, expire in ten minutes and are single use", async () => {
  const start = Date.now();
  await send();
  const code = delivered.get(email);
  expect(code).toMatch(/^\d{6}$/);
  const [stored] = await database.db.select().from(verification);
  expect(stored?.value).not.toContain(code);
  expect(stored?.expiresAt.getTime()).toBeGreaterThanOrEqual(start + 599_000);
  expect(stored?.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 600_000);
  await signIn();
  await expect(signIn()).rejects.toMatchObject({ body: { code: "INVALID_OTP" } });
});

test("an expired code cannot sign in", async () => {
  await send();
  const [stored] = await database.db.select().from(verification);
  if (!stored) throw new Error("No verification row");
  await database.db
    .update(verification)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(verification.id, stored.id));
  await expect(signIn()).rejects.toMatchObject({ body: { code: "OTP_EXPIRED" } });
});

test("three incorrect guesses lock the code even when the next guess is correct", async () => {
  await send();
  const wrong = delivered.get(email) === "000000" ? "111111" : "000000";
  for (let i = 0; i < 3; i++)
    await expect(signIn(wrong)).rejects.toMatchObject({ body: { code: "INVALID_OTP" } });
  await expect(signIn()).rejects.toMatchObject({ body: { code: "TOO_MANY_ATTEMPTS" } });
});

test("concurrent redemption creates only one session", async () => {
  await send();
  const results = await Promise.allSettled([signIn(), signIn(), signIn()]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
});
