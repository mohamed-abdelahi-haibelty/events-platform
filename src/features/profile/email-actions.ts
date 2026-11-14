"use server";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { user } from "@/db/schema/auth";
import { authFailure } from "@/lib/auth/errors";
import { allowCodeRequest, allowCodeVerification } from "@/lib/auth/request-protection";
import { requireUser } from "@/lib/authz";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";
import { requestEmailChangeSchema, verifyEmailChangeSchema } from "./schemas";

export const requestEmailChangeAction = createSafeAction({
  name: "profile.requestEmailChange",
  schema: requestEmailChangeSchema,
  guard: requireUser,
  async handler({ newEmail }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const requestHeaders = new Headers(await headers());
    // The session is the bot protection here; email and IP budgets still apply.
    const protection = await allowCodeRequest(newEmail, requestHeaders, async () => true);
    if (!protection.ok) return protection;
    const [current] = await db
      .select({ email: user.email, locale: user.locale })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    if (!current) return fail("UNAUTHENTICATED");
    if (current.email === newEmail) return fail("CONFLICT");
    requestHeaders.set("x-auth-locale", current.locale);
    const { auth } = await import("@/lib/auth/server");
    try {
      await auth.api.requestEmailChangeEmailOTP({ body: { newEmail }, headers: requestHeaders });
      return ok({ newEmail });
    } catch (error) {
      return emailChangeFailure(error);
    }
  },
});
export const confirmEmailChangeAction = createSafeAction({
  name: "profile.confirmEmailChange",
  schema: verifyEmailChangeSchema,
  guard: requireUser,
  async handler({ newEmail, code }) {
    const requestHeaders = await headers();
    if (!(await allowCodeVerification(requestHeaders))) return fail("RATE_LIMITED");
    const { auth } = await import("@/lib/auth/server");
    try {
      await auth.api.changeEmailEmailOTP({
        body: { newEmail, otp: code },
        headers: requestHeaders,
      });
      refresh();
      return ok(undefined);
    } catch (error) {
      return emailChangeFailure(error);
    }
  },
});

function emailChangeFailure(error: unknown) {
  if (error instanceof APIError) {
    if (error.status === "UNAUTHORIZED") return fail("UNAUTHENTICATED");
    if (
      error.body?.message === "Email already in use" ||
      error.body?.message === "Email is the same"
    )
      return fail("CONFLICT");
  }
  return authFailure(error);
}
