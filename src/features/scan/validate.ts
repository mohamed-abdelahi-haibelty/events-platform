import "server-only";

import { eq } from "drizzle-orm";
import type { z } from "zod";

import type { Database } from "@/db";
import { registrations } from "@/db/schema/registrations";
import type { CheckInMethod } from "@/features/checkin/lib/decide";
import { getCheckInCounts } from "@/features/checkin/queries";
import { checkIn } from "@/features/checkin/service";
import { registrantName } from "@/features/registrations/lib/registrants";
import type { Identity } from "@/lib/authz/session";
import { fail, ok, type Result } from "@/lib/errors/result";
import { parsePublicKeys, verifyToken } from "@/lib/qr/token";

import { lockScanEvent } from "./lib/check-in-access";
import type { scanCheckInSchema } from "./schemas";

export type ScanAnswer =
  | { outcome: "valid"; name: string; present: number; registered: number; total: number }
  | { outcome: "already_used"; code: "QR_ALREADY_USED"; at: string; method: CheckInMethod };

export async function validateScan(
  db: Database,
  input: z.infer<typeof scanCheckInSchema>,
  actor: Identity & { scanAgent: boolean },
  publicKeys: string | undefined,
): Promise<Result<ScanAnswer>> {
  const { eventId, eventDayId, token, clientUuid } = input;
  const verified = await verifyToken(token, parsePublicKeys(publicKeys));
  if (!verified.ok) return fail("QR_INVALID");
  const payload = verified.payload;
  if (payload.eventId !== eventId) return fail("QR_WRONG_EVENT");

  return db.transaction(async (tx) => {
    await lockScanEvent(tx, eventId, actor.scanAgent ? actor.userId : null);
    const [registration] = await tx
      .select({
        eventId: registrations.eventId,
        nonce: registrations.qrNonce,
        status: registrations.status,
        profile: registrations.sharedProfile,
      })
      .from(registrations)
      .where(eq(registrations.id, payload.registrationId))
      .limit(1);
    if (!registration || registration.nonce !== payload.nonce) return fail("QR_INVALID");
    if (registration.eventId !== eventId) return fail("QR_WRONG_EVENT");
    if (registration.status !== "confirmed") return fail("REGISTRATION_CANCELLED");

    // An online check-in uses server time for both the event day and the audit trail.
    const now = new Date();
    const result = await checkIn(tx, {
      eventId,
      eventDayId,
      registrationId: payload.registrationId,
      clientUuid,
      actor,
      method: "qr",
      override: false,
      now,
      at: now,
    });
    if (!result.ok) {
      if (result.code !== "QR_ALREADY_USED") return fail(result.code);
      return ok({
        outcome: "already_used",
        code: result.code,
        at: result.original.at.toISOString(),
        method: result.original.method,
      });
    }
    const { present, registered, total } = await getCheckInCounts(tx, eventId, eventDayId);
    return ok({
      outcome: "valid",
      name: registrantName(registration.profile),
      present,
      registered,
      total,
    });
  });
}
