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

test("email change requires a fresh code bound to the caller and new address", async () => {
  await send();
  const response = await auth.api.signInEmailOTP({
    body: { email, otp: delivered.get(email) ?? "" },
    asResponse: true,
  });
  const headers = new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; "),
  });
  const newEmail = "new-address@example.test";
  await auth.api.requestEmailChangeEmailOTP({ body: { newEmail }, headers });
  expect(delivered.get(newEmail)).toMatch(/^\d{6}$/);
  await expect(
    auth.api.changeEmailEmailOTP({ body: { newEmail, otp: "wrong" }, headers }),
  ).rejects.toMatchObject({ body: { code: "INVALID_OTP" } });
  await expect(
    auth.api.changeEmailEmailOTP({
      body: { newEmail: "other-address@example.test", otp: delivered.get(newEmail) ?? "" },
      headers,
    }),
  ).rejects.toMatchObject({ body: { code: "INVALID_OTP" } });
  await auth.api.changeEmailEmailOTP({
    body: { newEmail, otp: delivered.get(newEmail) ?? "" },
    headers,
  });
  const current = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
  expect(current?.user.email).toBe(newEmail);
  await expect(
    auth.api.changeEmailEmailOTP({
      body: { newEmail, otp: delivered.get(newEmail) ?? "" },
      headers,
    }),
  ).rejects.toBeDefined();
});

test("authentication emails use an incomplete account's saved locale", async () => {
  const locales: string[] = [];
  const localized = createAuth(database.db, {
    secret: "integration-auth-secret-with-at-least-32-characters",
    baseURL: "http://localhost:3000",
    sendCode: async (_email, _code, locale) => {
      locales.push(locale);
    },
  });
  await send();
  const signedIn = await signIn();
  const { user } = await import("@/db/schema/auth");
  await database.db.update(user).set({ locale: "ar" }).where(eq(user.id, signedIn.user.id));
  await localized.api.sendVerificationOTP({
    body: { email, type: "sign-in" },
    headers: new Headers({ "x-auth-locale": "en" }),
  });
  expect(locales).toEqual(["ar"]);
});

test("sign-up records the initial language in the account", async () => {
  await send();
  const created = await auth.api.signInEmailOTP({
    body: { email, otp: delivered.get(email) ?? "" },
    headers: new Headers({ "x-auth-locale": "ar" }),
  });
  const { user } = await import("@/db/schema/auth");
  const [stored] = await database.db
    .select({ locale: user.locale })
    .from(user)
    .where(eq(user.id, created.user.id))
    .limit(1);
  expect(stored?.locale).toBe("ar");
});
