import { and, eq, inArray } from "drizzle-orm";
import { user } from "@/db/schema/auth";
import { dataRequests } from "@/db/schema/data-requests";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins/admin";
import { emailOTP } from "better-auth/plugins/email-otp";
import { v7 as uuidv7 } from "uuid";

import type { Database } from "@/db";
import { APP_NAME, AUTH, DEFAULT_LOCALE, LOCALES, type Locale } from "@/lib/config";

export type AuthOptions = {
  secret: string;
  baseURL: string;
  sendCode: (email: string, code: string, locale: Locale) => Promise<void>;
};

/** Shared by runtime, schema generation and integration tests. */
export function createAuth(db: Database, options: AuthOptions) {
  const secure = new URL(options.baseURL).protocol === "https:";
  return betterAuth({
    appName: APP_NAME,
    secret: options.secret,
    baseURL: options.baseURL,
    trustedOrigins: [new URL(options.baseURL).origin],
    database: drizzleAdapter(db, { provider: "pg", transaction: true }),
    // Library diagnostics can contain credentials or request data; use the app boundary.
    logger: { disabled: true },
    emailAndPassword: { enabled: false },
    user: {
      additionalFields: {
        sessionsRevokedAt: { type: "date", required: false, input: false },
        firstName: { type: "string", required: false, input: false },
        lastName: { type: "string", required: false, input: false },
        birthDate: { type: "string", required: false, input: false },
        phone: { type: "string", required: false, input: false },
        cityId: { type: "string", required: false, input: false, index: true },
        locale: {
          type: ["fr", "ar", "en"],
          required: true,
          defaultValue: DEFAULT_LOCALE,
          input: false,
        },
        remindersEnabled: { type: "boolean", required: true, defaultValue: true, input: false },
        profileCompletedAt: { type: "date", required: false, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // An account with an open deletion request is deactivated: no new session.
          async before(session) {
            const [deactivated] = await db
              .select({ id: dataRequests.id })
              .from(dataRequests)
              .where(
                and(
                  eq(dataRequests.userId, session.userId),
                  eq(dataRequests.kind, "deletion"),
                  inArray(dataRequests.status, ["open", "in_progress"]),
                  eq(dataRequests.manualReview, false),
                ),
              )
              .limit(1);
            if (deactivated)
              throw new APIError("FORBIDDEN", {
                message: "ACCOUNT_DEACTIVATED",
                code: "ACCOUNT_DEACTIVATED",
              });
          },
        },
      },
      user: {
        create: {
          async before(data, context) {
            const requested = context?.headers?.get("x-auth-locale");
            return {
              data: {
                ...data,
                locale: LOCALES.find((value) => value === requested) ?? DEFAULT_LOCALE,
              },
            };
          },
        },
      },
    },
    session: {
      expiresIn: AUTH.sessionSeconds,
      updateAge: AUTH.sessionUpdateSeconds,
      cookieCache: { enabled: true, maxAge: AUTH.cacheSeconds, strategy: "jwe" },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/email-otp/send-verification-otp": { window: 3600, max: AUTH.ipRequestsPerHour },
      },
    },
    advanced: {
      database: { generateId: () => uuidv7() },
      // Custom __Host names below; the library otherwise prepends __Secure- again.
      useSecureCookies: false,
      cookies: {
        session_token: { name: secure ? "__Host-hec.session_token" : "hec.session_token" },
        session_data: { name: secure ? "__Host-hec.session_data" : "hec.session_data" },
      },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/", secure },
    },
    plugins: [
      emailOTP({
        changeEmail: { enabled: true },
        otpLength: AUTH.codeLength,
        expiresIn: AUTH.codeSeconds,
        allowedAttempts: AUTH.codeAttempts,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp }, ctx) {
          const requested = ctx?.headers?.get("x-auth-locale");
          const [recipient] = await db
            .select({ locale: user.locale })
            .from(user)
            .where(eq(user.email, email))
            .limit(1);
          const locale =
            recipient?.locale ?? LOCALES.find((value) => value === requested) ?? DEFAULT_LOCALE;
          await options.sendCode(email, otp, locale);
        },
      }),
      admin({ defaultRole: "user", adminRoles: ["admin"], bannedUserMessage: "ACCOUNT_SUSPENDED" }),
      nextCookies(),
    ],
  });
}
export type Auth = ReturnType<typeof createAuth>;
