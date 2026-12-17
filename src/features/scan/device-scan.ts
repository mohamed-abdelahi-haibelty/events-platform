import { chooseCheckInDay } from "@/features/checkin/lib/current-day";
import type { ManifestDay } from "@/lib/pwa/scanner-types";
import { type Ed25519Fallback, parsePublicKeys, verifyToken } from "@/lib/qr/token";

import { queueScan, readScanFacts, type DeviceScope } from "./device-store";
import { decideLocalScan, type LocalScanDecision } from "./lib/local-decision";

export function hydrateScanDays(days: readonly ManifestDay[]) {
  return days.map((day) => ({
    ...day,
    startsAt: new Date(day.startsAt),
    endsAt: new Date(day.endsAt),
  }));
}

export async function scanOnDevice({
  scope,
  eventId,
  dayId,
  publicKeys,
  verifier,
  proof,
}: {
  scope: DeviceScope;
  eventId: string;
  dayId: string;
  publicKeys: string;
  verifier?: Ed25519Fallback | undefined;
  proof: { method: "qr"; token: string } | { method: "manual"; registrationId: string };
}): Promise<{ decision: LocalScanDecision; clientUuid?: string }> {
  const scannedAt = new Date();
  const verified =
    proof.method === "qr"
      ? await verifyToken(proof.token, parsePublicKeys(publicKeys), verifier)
      : null;
  if (verified && !verified.ok) return { decision: { outcome: "invalid", code: "QR_INVALID" } };
  if (verified && verified.payload.eventId !== eventId)
    return { decision: { outcome: "invalid", code: "QR_WRONG_EVENT" } };
  const registrationId =
    verified?.payload.registrationId ?? (proof.method === "manual" ? proof.registrationId : "");
  const { manifest, registration, local } = await readScanFacts(scope, registrationId, dayId);
  const dayIsValid =
    !!manifest &&
    chooseCheckInDay({
      days: hydrateScanDays(manifest.days),
      timeZone: manifest.timeZone,
      now: scannedAt,
      requestedDayId: dayId,
      override: false,
    }).kind === "day";
  const decision = decideLocalScan(
    { eventId, dayId, dayIsValid, registration, local },
    { verified },
  );
  if (decision.outcome !== "valid") return { decision };

  const clientUuid = crypto.randomUUID();
  const saved = await queueScan(scope, eventId, {
    ...proof,
    registrationId,
    clientUuid,
    eventDayId: dayId,
    scannedAt: scannedAt.toISOString(),
  });
  if (saved.outcome === "cancelled")
    return { decision: { outcome: "invalid", code: "REGISTRATION_CANCELLED" } };
  if (saved.outcome === "already_used" && saved.used)
    return {
      decision: {
        outcome: "already_used",
        at: saved.used.at,
        method: saved.used.method,
        name: registration?.name ?? null,
      },
    };
  return { decision, clientUuid };
}
