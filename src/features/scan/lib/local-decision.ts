import { decideCheckIn, DECISION_CODES } from "@/features/checkin/lib/decide";
import type { ManifestRegistration, ManifestUse, SyncRejection } from "@/lib/pwa/scanner-types";
import type { VerifyResult } from "@/lib/qr/token";

export type LocalScanDecision =
  | { outcome: "valid"; provisional: boolean; name: string | null }
  | { outcome: "invalid"; code: SyncRejection }
  | ({ outcome: "already_used"; name: string | null } & Pick<ManifestUse, "at" | "method">);

export function decideLocalScan(
  facts: {
    eventId: string;
    dayId: string;
    dayIsValid: boolean;
    registration: ManifestRegistration | undefined;
    local?: Pick<ManifestUse, "at" | "method"> | undefined;
  },
  { verified }: { verified: VerifyResult | null },
): LocalScanDecision {
  const { eventId, dayId, dayIsValid, registration, local } = facts;
  if (verified && !verified.ok) return { outcome: "invalid", code: "QR_INVALID" };
  if (verified && verified.payload.eventId !== eventId)
    return { outcome: "invalid", code: "QR_WRONG_EVENT" };
  if (verified && registration && verified.payload.nonce !== registration.nonce)
    return { outcome: "invalid", code: "QR_INVALID" };
  if (!registration && !verified) return { outcome: "invalid", code: "QR_INVALID" };

  const used = registration?.used.find((entry) => entry.dayId === dayId) ?? local;
  const decision = decideCheckIn({
    registration: { eventId, status: registration?.status ?? "confirmed" },
    eventId,
    dayIsValid,
    existing: used
      ? { id: registration?.id ?? "", at: new Date(used.at), method: used.method }
      : null,
  });
  if (decision.outcome === "valid")
    return { outcome: "valid", provisional: !registration, name: registration?.name ?? null };
  if (decision.outcome === "already_used")
    return {
      outcome: "already_used",
      at: used?.at ?? decision.original.at.toISOString(),
      method: decision.original.method,
      name: registration?.name ?? null,
    };
  return { outcome: "invalid", code: DECISION_CODES[decision.outcome] };
}
