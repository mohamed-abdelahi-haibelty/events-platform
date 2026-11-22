"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";

import { trackServer } from "@/lib/analytics/server";
import { REGISTRATION_FAILURE_CODES, type RegistrationFailureCode } from "@/lib/analytics/events";
import { requireUser } from "@/lib/authz";
import { eventCountTag } from "@/lib/cache/tags";
import { REGISTRATION } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import type { ErrorCode } from "@/lib/errors/codes";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { refreshReport } from "@/lib/cache/report-refresh";
import { createSafeAction } from "@/lib/safe-action";

import { cancelRegistrationSchema, registerSchema } from "./schemas";

function isFailureCode(code: ErrorCode): code is RegistrationFailureCode {
  return (REGISTRATION_FAILURE_CODES as readonly string[]).includes(code);
}

// Lazy: the service queues email, and the outbox opens the database pool on import
// (builds have no database).
const load = () =>
  Promise.all([
    import("@/db"),
    import("./service"),
    import("./count-cache"),
    import("@/lib/email/kick"),
    import("@/lib/email/usage"),
  ]);

/**
 * Registers the signed-in participant (see `registerForEvent`). Repeating it returns the
 * same registration. Rate limited per user; a new registration sends its email right
 * after the response and refreshes the public count (throttled). `emailDelayed` says
 * that today's email budget is spent, so the card email waits (the card is in the account).
 */
export const registerAction = createSafeAction({
  name: "registrations.register",
  schema: registerSchema,
  guard: requireUser,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const [{ db }, { registerForEvent }, { refreshRegisteredCount }, { kickOutbox }, usage] =
      await load();
    const doNotTrack = (await headers()).get("dnt");
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const key = rateLimitKey("registration", userId, secret);
    if (!(await consumeRateLimit(db, key, REGISTRATION.attemptsPerHour, 3600)).allowed) {
      trackServer(doNotTrack, "registration_failed", { code: "RATE_LIMITED" });
      return fail("RATE_LIMITED");
    }

    let registered;
    try {
      registered = await registerForEvent(db, { userId, input });
    } catch (error) {
      if (error instanceof AppError && isFailureCode(error.code))
        trackServer(doNotTrack, "registration_failed", { code: error.code });
      throw error;
    }
    let emailDelayed = false;
    if (registered.created) {
      kickOutbox();
      await refreshRegisteredCount(db, input.eventId);
      await refreshReport(db, input.eventId);
      trackServer(doNotTrack, "registration_completed", {});
      emailDelayed = await usage.isQueuedEmailDelayed(db);
    }
    return ok({ ...registered, emailDelayed });
  },
});

/**
 * Cancels the participant's own registration (by id or card token); repeating it
 * changes nothing. The public count is expired at once (not throttled like
 * registrations), so the released place shows to others and to "Register again".
 */
export const cancelRegistrationAction = createSafeAction({
  name: "registrations.cancel",
  schema: cancelRegistrationSchema,
  guard: requireUser,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const [{ db }, { cancelRegistration }, , { kickOutbox }] = await load();
    const result = await cancelRegistration(db, { userId, ...input });
    if (result.cancelled) {
      kickOutbox();
      updateTag(eventCountTag(result.eventId));
      await refreshReport(db, result.eventId);
      trackServer((await headers()).get("dnt"), "registration_cancelled", {});
    }
    return ok({ cancelled: result.cancelled, registerAgain: result.registerAgain });
  },
});
