"use server";

import { headers } from "next/headers";

import { trackServer } from "@/lib/analytics/server";
import { requireEventAccess, requireUser } from "@/lib/authz";
import { fail, ok, type Result } from "@/lib/errors/result";
import { refreshReport } from "@/lib/cache/report-refresh";
import { createSafeAction } from "@/lib/safe-action";

import { checkInSchema, removeCheckInSchema, walkInSchema } from "./schemas";

/** Corrections and walk-ins require organizer ownership of the event. */
async function requireOrganizerCheckInAccess({ eventId }: { eventId: string }) {
  const access = await requireEventAccess(eventId, "operate");
  if (!access.ok) return access;
  if (access.value.organizerId === null) return fail("FORBIDDEN");
  return ok({ userId: access.value.userId, role: access.value.role });
}

/** The guard's identity again (memoised per request), for the actor's role in the audit. */
async function actorOf(userId: string | null) {
  if (!userId) throw new Error("Guarded action without a user");
  const { getSession } = await import("@/lib/authz");
  const session = await getSession();
  return { userId, role: session.ok ? session.value.role : ("user" as const) };
}

const loadDb = () => import("@/db");

/** What a manual validation answers: done now, or the earlier check-in that counts. */
export type CheckInOutcome = {
  outcome: "valid" | "already_used";
  checkInId: string;
  at: string;
  method: "qr" | "manual" | "walk_in";
};

/**
 * Validates a registrant's attendance by hand for the chosen day. Already present →
 * `already_used` with when and how; a retry with the same `clientUuid` returns the first
 * result. Refusals: `REGISTRATION_CANCELLED`, `QR_WRONG_EVENT`, `NOT_EVENT_DAY`.
 */
export const checkInAction = createSafeAction({
  name: "checkin.manual",
  schema: checkInSchema,
  guard: requireUser,
  async handler(input): Promise<Result<CheckInOutcome>> {
    const access = await requireEventAccess(input.eventId, "check_in");
    if (!access.ok) return access;
    const actor = access.value;
    const [{ db }, { checkIn }] = await Promise.all([loadDb(), import("./service")]);
    const data = { ...input, method: "manual" as const, actor, at: new Date() };
    const result = actor.scanAgent
      ? await db.transaction(async (tx) => {
          const { lockScanEvent } = await import("@/features/scan/lib/check-in-access");
          await lockScanEvent(tx, input.eventId, actor.userId);
          return checkIn(tx, { ...data, override: false });
        })
      : await checkIn(db, data);
    if (!result.ok) {
      if (result.code !== "QR_ALREADY_USED") return fail(result.code);
      return ok({
        outcome: "already_used",
        checkInId: result.original.id,
        at: result.original.at.toISOString(),
        method: result.original.method,
      });
    }
    if (!result.replayed) {
      await refreshReport(db, input.eventId);
      trackServer((await headers()).get("dnt"), "checkin_manual", {});
    }
    return ok({
      outcome: "valid",
      checkInId: result.checkIn.id,
      at: result.checkIn.at.toISOString(),
      method: result.checkIn.method,
    });
  },
});

/** Undoes a validation just made (no reason) or corrects an older one (with a reason). */
export const removeCheckInAction = createSafeAction({
  name: "checkin.remove",
  schema: removeCheckInSchema,
  guard: requireOrganizerCheckInAccess,
  async handler(input, { userId }) {
    const actor = await actorOf(userId);
    const [{ db }, { removeCheckIn }] = await Promise.all([loadDb(), import("./service")]);
    const removed = await removeCheckIn(db, { ...input, actor });
    if (removed.removed) await refreshReport(db, input.eventId);
    return ok({ removed: removed.removed });
  },
});

/**
 * Registers a person at the door and marks them present (one transaction). Full →
 * `EVENT_FULL`, with no way around it. The public count is refreshed (throttled).
 */
export const walkInAction = createSafeAction({
  name: "checkin.walk_in",
  schema: walkInSchema,
  guard: requireOrganizerCheckInAccess,
  async handler(input, { userId }) {
    const actor = await actorOf(userId);
    const [{ db }, { registerWalkIn }, { refreshRegisteredCount }] = await Promise.all([
      loadDb(),
      import("./walk-in"),
      import("@/features/registrations/count-cache"),
    ]);
    const result = await registerWalkIn(db, { input, actor });
    if (!result.ok) return fail(result.code);
    if (!result.replayed) {
      await refreshRegisteredCount(db, input.eventId);
      await refreshReport(db, input.eventId);
      if (result.capacityPushQueued) (await import("@/lib/email/kick")).kickOutbox();
      trackServer((await headers()).get("dnt"), "walkin_registered", {});
    }
    return ok({ registrationId: result.registrationId, checkInId: result.checkIn.id });
  },
});
