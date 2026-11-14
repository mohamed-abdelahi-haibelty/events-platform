import type { Locale } from "../../../src/lib/config";
import type { Page } from "@playwright/test";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import { getTestDatabaseUrl } from "../../helpers/db";
import { testMailbox } from "../../../src/db/test-support/test-mailbox";

/** Direct test-runner access only. No browser/server endpoint ever exposes codes. */
export async function readSignInCode(email: string) {
  if (
    !["1", "true"].includes(process.env.E2E_TEST_MODE ?? "") ||
    process.env.APP_ENV === "production"
  ) {
    throw new Error("The mailbox helper requires non-production E2E_TEST_MODE=1");
  }
  if (process.env.BASE_URL && !process.env.DATABASE_URL)
    throw new Error("Set the isolated test deployment DATABASE_URL");
  const pool = new Pool({
    connectionString: process.env.BASE_URL ? process.env.DATABASE_URL : getTestDatabaseUrl(),
    max: 1,
  });
  try {
    const [message] = await drizzle(pool)
      .select({ payload: testMailbox.payload })
      .from(testMailbox)
      .where(and(eq(testMailbox.toAddress, email), eq(testMailbox.template, "verification-code")))
      .orderBy(desc(testMailbox.createdAt))
      .limit(1);
    return z.object({ code: z.string().regex(/^\d{6}$/) }).parse(message?.payload).code;
  } finally {
    await pool.end();
  }
}

/** Shell-test precondition. The dedicated browser journeys exercise the actual form. */
export async function authenticate(
  page: Page,
  role: "user" | "admin" = "user",
  locale: Locale = "fr",
) {
  if (
    !["1", "true"].includes(process.env.E2E_TEST_MODE ?? "") ||
    process.env.APP_ENV === "production"
  )
    throw new Error("Authentication fixtures require non-production E2E mode");
  const secret = process.env.BASE_URL
    ? process.env.BETTER_AUTH_SECRET
    : process.env.E2E_AUTH_SECRET;
  if (!secret) throw new Error("The test runner needs the test server's authentication secret");
  const [{ randomUUID }, { createAuth }, { schema }, { user }] = await Promise.all([
    import("node:crypto"),
    import("../../../src/lib/auth/create-auth"),
    import("../../../src/db/schema"),
    import("../../../src/db/schema/auth"),
  ]);
  const email = `shell-${randomUUID()}@example.test`;
  const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
  const pool = new Pool({
    connectionString: process.env.BASE_URL ? process.env.DATABASE_URL : getTestDatabaseUrl(),
    max: 1,
  });
  try {
    const db = drizzle({ client: pool, schema });
    const auth = createAuth(db, {
      secret,
      baseURL,
      sendCode: async (to, code) => {
        await db.insert(testMailbox).values({
          id: randomUUID(),
          toAddress: to,
          template: "verification-code",
          subject: "Fixture",
          textBody: "",
          payload: { code },
        });
      },
    });
    await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    const response = await auth.api.signInEmailOTP({
      body: { email, otp: await readSignInCode(email) },
      headers: new Headers({ "x-auth-locale": locale }),
      asResponse: true,
    });
    if (!response.ok) throw new Error("Fixture sign-in failed");
    if (role === "admin") await db.update(user).set({ role }).where(eq(user.email, email));
    const cookies = response.headers.getSetCookie().map((header) => {
      const pair = header.split(";")[0] ?? "";
      const at = pair.indexOf("=");
      return {
        name: pair.slice(0, at),
        value: pair.slice(at + 1),
        url: baseURL,
        httpOnly: true,
        secure: baseURL.startsWith("https:"),
        sameSite: "Lax" as const,
      };
    });
    await page.context().addCookies(cookies);
    return email;
  } finally {
    await pool.end();
  }
}

/** Advance only this fixture's resend window; hourly limits remain untouched. */
export async function expireResendCooldown(email: string) {
  if (
    !["1", "true"].includes(process.env.E2E_TEST_MODE ?? "") ||
    process.env.APP_ENV === "production"
  )
    throw new Error("Only test fixtures can advance a resend window");
  const secret = process.env.BASE_URL
    ? process.env.BETTER_AUTH_SECRET
    : process.env.E2E_AUTH_SECRET;
  if (!secret) throw new Error("Test authentication secret is required");
  const [{ rateLimitKey }, { rateLimits }] = await Promise.all([
    import("../../../src/lib/rate-limit"),
    import("../../../src/db/schema/rate-limits"),
  ]);
  const pool = new Pool({
    connectionString: process.env.BASE_URL ? process.env.DATABASE_URL : getTestDatabaseUrl(),
    max: 1,
  });
  try {
    await drizzle(pool)
      .update(rateLimits)
      .set({ windowStart: new Date(Date.now() - 120_000) })
      .where(eq(rateLimits.key, rateLimitKey("otp-cooldown", email, secret)));
  } finally {
    await pool.end();
  }
}
