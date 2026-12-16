"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";

import { user } from "@/db/schema/auth";
import { trackServer } from "@/lib/analytics/server";
import { authFailure } from "@/lib/auth/errors";
import { allowCodeRequest, allowCodeVerification } from "@/lib/auth/request-protection";
import { isRegistrationPath } from "@/lib/auth/protected-path";
import { safeRedirect } from "@/lib/auth/safe-redirect";
import { signInFallback } from "./lib/destination";
import { passesBotCheck } from "@/lib/auth/bot-check";
import { getPathname } from "@/lib/i18n/navigation";
import { fail, ok } from "@/lib/errors/result";
import { allowAnyone, createSafeAction } from "@/lib/safe-action";

import { requestCodeSchema, verifyCodeSchema } from "./schemas";

export const requestCodeAction = createSafeAction({
  name: "auth.requestCode",
  schema: requestCodeSchema,
  guard: allowAnyone,
  async handler({ email, turnstileToken }, { locale }) {
    const requestHeaders = new Headers(await headers());
    requestHeaders.set("x-auth-locale", locale);
    const protection = await allowCodeRequest(email, requestHeaders, () =>
      passesBotCheck(turnstileToken, "sign-in"),
    );
    if (!protection.ok) return protection;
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
  async handler({ email, code, next }, { locale }) {
    const { auth } = await import("@/lib/auth/server");
    const { db } = await import("@/db");
    const requestHeaders = new Headers(await headers());
    requestHeaders.set("x-auth-locale", locale);
    if (!(await allowCodeVerification(requestHeaders))) return fail("RATE_LIMITED");
    const [existing] = await db
      .select({ id: user.id, profileCompletedAt: user.profileCompletedAt, role: user.role })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    try {
      await auth.api.signInEmailOTP({ body: { email, otp: code }, headers: requestHeaders });
      trackServer(requestHeaders.get("dnt"), "sign_in_completed", { locale });
      const destination = safeRedirect(
        next,
        getPathname({
          locale,
          href: signInFallback(existing?.role === "admin" ? "admin" : "user"),
        }),
      );
      // The registration page completes a profile itself, in fewer steps than onboarding.
      return ok({
        destination:
          existing?.profileCompletedAt || isRegistrationPath(destination)
            ? destination
            : `${getPathname({ locale, href: "/welcome" })}?next=${encodeURIComponent(destination)}`,
      });
    } catch (error) {
      return authFailure(error);
    }
  },
});
