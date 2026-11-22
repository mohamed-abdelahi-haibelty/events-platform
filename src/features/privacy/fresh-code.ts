import "server-only";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";

import { user } from "@/db/schema/auth";
import { authFailure } from "@/lib/auth/errors";
import { allowCodeRequest, allowCodeVerification } from "@/lib/auth/request-protection";
import { fail, ok, type Result } from "@/lib/errors/result";

async function accountOf(userId: string) {
  const { db } = await import("@/db");
  const [account] = await db
    .select({ email: user.email, locale: user.locale })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return account ?? null;
}

/**
 * Sends a one-time code to the account's own address, for a sensitive step (download,
 * deletion). Same per-address and per-IP budgets as signing in.
 */
export async function sendFreshCode(userId: string): Promise<Result<undefined>> {
  const account = await accountOf(userId);
  if (!account) return fail("UNAUTHENTICATED");
  const requestHeaders = new Headers(await headers());
  // The session is the bot protection here; email and IP budgets still apply.
  const protection = await allowCodeRequest(account.email, requestHeaders, async () => true);
  if (!protection.ok) return protection;
  requestHeaders.set("x-auth-locale", account.locale);
  const { auth } = await import("@/lib/auth/server");
  try {
    await auth.api.sendVerificationOTP({
      body: { email: account.email, type: "email-verification" },
      headers: requestHeaders,
    });
    return ok(undefined);
  } catch (error) {
    return authFailure(error);
  }
}

/** Checks (and uses up) the code sent by `sendFreshCode`. */
export async function checkFreshCode(userId: string, code: string): Promise<Result<undefined>> {
  const requestHeaders = await headers();
  if (!(await allowCodeVerification(requestHeaders))) return fail("RATE_LIMITED");
  const account = await accountOf(userId);
  if (!account) return fail("UNAUTHENTICATED");
  const { auth } = await import("@/lib/auth/server");
  try {
    await auth.api.verifyEmailOTP({
      body: { email: account.email, otp: code },
      headers: requestHeaders,
    });
    return ok(undefined);
  } catch (error) {
    return authFailure(error);
  }
}
