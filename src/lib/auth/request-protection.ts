import "server-only";
import { fail, ok } from "@/lib/errors/result";
import { AUTH } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

/** Vercel owns this header; an absent address shares a restrictive fallback bucket. */
export function clientAddress(headers: Headers) {
  return (
    headers
      .get(process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : "x-forwarded-for")
      ?.split(",")[0]
      ?.trim() || "unknown"
  );
}
export async function allowCodeRequest(
  email: string,
  headers: Headers,
  checkBot: () => Promise<boolean>,
) {
  const { db } = await import("@/db");
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Authentication secret is required");
  // IP first: random email addresses cannot create unbounded per-email rows.
  const ip = await consumeRateLimit(
    db,
    rateLimitKey("otp-ip", clientAddress(headers), secret),
    AUTH.ipRequestsPerHour,
    3600,
  );
  if (!ip.allowed) return fail("RATE_LIMITED");
  if (!(await checkBot())) return fail("BOT_CHECK_FAILED");
  const cooldown = await consumeRateLimit(
    db,
    rateLimitKey("otp-cooldown", email, secret),
    1,
    AUTH.resendSeconds,
  );
  if (!cooldown.allowed) return fail("RATE_LIMITED");
  const emailBudget = await consumeRateLimit(
    db,
    rateLimitKey("otp-email", email, secret),
    AUTH.emailRequestsPerHour,
    3600,
  );
  return emailBudget.allowed ? ok(undefined) : fail("RATE_LIMITED");
}

/** Internal Better Auth API calls do not run its HTTP middleware limiter. */
export async function allowCodeVerification(headers: Headers) {
  const { db } = await import("@/db");
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Authentication secret is required");
  return (
    await consumeRateLimit(
      db,
      rateLimitKey("otp-verify-ip", clientAddress(headers), secret),
      AUTH.verificationsPerMinute,
      60,
    )
  ).allowed;
}
