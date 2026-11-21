import { TZDate } from "@date-fns/tz";
import { addDays, startOfDay } from "date-fns";

import { hasOption } from "@/features/options/lib/has-option";

/**
 * What a registration card shows. One layout; only the stub changes with the state:
 * - `valid`: confirmed, the event has the QR option → the signed QR code;
 * - `no_qr`: confirmed, no QR option → the reference in large type for manual checks;
 * - `checked_in`: the entry was validated for the current event day;
 * - `past`: the event's last day is over → no QR, a thank-you; the card stays;
 * - `cancelled`: the registration was cancelled → greyed out, no QR;
 * - `event_cancelled`: the organizer or an administrator cancelled the event → greyed
 *   out, no QR (the registration itself stays confirmed).
 * Precedence: cancelled > event_cancelled > past > checked_in > no_qr / valid.
 */
export type CardState = "valid" | "no_qr" | "checked_in" | "past" | "cancelled" | "event_cancelled";

/**
 * The end of the event's last day: the next midnight after `endsAt` in the event's
 * time zone (or `endsAt` itself when it falls exactly on midnight). The card keeps its
 * QR until then, so a late or long evening never loses its entry.
 */
export function lastDayEnd(endsAt: Date, timeZone: string): Date {
  const dayStart = startOfDay(new TZDate(endsAt.getTime(), timeZone));
  if (dayStart.getTime() === endsAt.getTime()) return endsAt;
  return new Date(addDays(dayStart, 1).getTime());
}

export function cardState(input: {
  status: "confirmed" | "cancelled";
  eventStatus: "draft" | "submitted" | "rejected" | "published" | "cancelled" | "archived";
  qrEnabled: boolean;
  endsAt: Date;
  timeZone: string;
  now: Date;
  /** Live check-in for the day resolved by the check-in feature. */
  checkedInAt?: Date | null;
}): CardState {
  if (input.status === "cancelled") return "cancelled";
  if (input.eventStatus === "cancelled") return "event_cancelled";
  if (input.now.getTime() >= lastDayEnd(input.endsAt, input.timeZone).getTime()) return "past";
  if (input.checkedInAt) return "checked_in";
  return hasOption(input, "qr_scan") ? "valid" : "no_qr";
}

export function showsQr(state: CardState, qrEnabled = false): boolean {
  return state === "valid" || (state === "checked_in" && hasOption({ qrEnabled }, "qr_scan"));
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
