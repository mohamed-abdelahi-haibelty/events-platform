/**
 * What a registration card shows. One layout; only the stub changes with the state:
 * - `valid`: confirmed, the event has the QR option → the signed QR code;
 * - `manual`: confirmed, no QR option → the reference in large type for manual checks;
 * - `ended`: the event is over → no QR, a thank-you; the card stays in the history;
 * - `cancelled`: the registration was cancelled → greyed out, no QR.
 * The QR option is read on every view, so turning it on shows codes on existing cards.
 */
export type CardState = "valid" | "manual" | "ended" | "cancelled";

export function cardState(input: {
  status: "confirmed" | "cancelled";
  qrEnabled: boolean;
  endsAt: Date;
  now: Date;
}): CardState {
  if (input.status === "cancelled") return "cancelled";
  if (input.now.getTime() > input.endsAt.getTime()) return "ended";
  return input.qrEnabled ? "valid" : "manual";
}

export function showsQr(state: CardState): boolean {
  return state === "valid";
}

/**
 * The reference printed on the card and read out at the door: the last eight hex
 * digits of the registration id (its random part; the start of a UUID v7 is a
 * timestamp), as `XXXX-XXXX`.
 */
export function registrationReference(registrationId: string): string {
  const tail = registrationId.replaceAll("-", "").slice(-8).toUpperCase();
  return `${tail.slice(0, 4)}-${tail.slice(4)}`;
}
