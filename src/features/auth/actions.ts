"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";

import { user } from "@/db/schema/auth";
import { trackServer } from "@/lib/analytics/server";
import { authFailure } from "@/lib/auth/errors";
import { ok } from "@/lib/errors/result";
import { allowAnyone, createSafeAction } from "@/lib/safe-action";

import { requestCodeSchema, verifyCodeSchema } from "./schemas";

export const requestCodeAction = createSafeAction({
  name: "auth.requestCode",
  schema: requestCodeSchema,
  guard: allowAnyone,
  async handler({ email }, { locale }) {
    const requestHeaders = new Headers(await headers());
    requestHeaders.set("x-auth-locale", locale);
    const { auth } = await import("@/lib/auth/server");
    try {
      await auth.api.sendVerificationOTP({
        body: { email, type: "sign-in" },
        headers: requestHeaders,
      });
      trackServer(requestHeaders.get("dnt"), "sign_in_code_sent", { locale });
      return ok({ email });
    } catch (error) {
      return authFailure(error);
    }
  },
});

export const verifyCodeAction = createSafeAction({
  name: "auth.verifyCode",
  schema: verifyCodeSchema,
  guard: allowAnyone,
  async handler({ email, code }, { locale }) {
    const { auth } = await import("@/lib/auth/server");
    const { db } = await import("@/db");
    const requestHeaders = await headers();
    const [existing] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    try {
      await auth.api.signInEmailOTP({ body: { email, otp: code }, headers: requestHeaders });
      trackServer(requestHeaders.get("dnt"), "sign_in_completed", { locale });
      return ok({ isNewUser: !existing });
    } catch (error) {
      return authFailure(error);
    }
  },
});
