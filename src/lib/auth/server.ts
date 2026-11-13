import "server-only";

import { APIError } from "better-auth/api";

import { db } from "@/db";
import { AUTH } from "@/lib/config";
import { serverEnv } from "@/lib/env";

import { getAuthBaseURL } from "./base-url";
import { createAuth } from "./create-auth";

if (!serverEnv.BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET and BETTER_AUTH_URL are required for authentication.");
}

export const auth = createAuth(db, {
  secret: serverEnv.BETTER_AUTH_SECRET,
  baseURL: getAuthBaseURL(),
  async sendCode(email, code, locale) {
    const { sendNow } = await import("@/lib/email/send-now");
    const result = await sendNow(
      "verification-code",
      email,
      {
        code,
        expiresInMinutes: AUTH.codeSeconds / 60,
      },
      locale,
    );
    if (result.status === "budget_exhausted" || result.status === "failed") {
      throw new APIError("SERVICE_UNAVAILABLE", {
        code: "EMAIL_DELAYED",
        message: "EMAIL_DELAYED",
      });
    }
  },
});
