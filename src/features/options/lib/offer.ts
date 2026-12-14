import type { OptionStage, PaidOption } from "./status";

/** The screens that offer a paid option on their own, without the organizer asking. */
export const OFFER_CONTEXTS = [
  "overview",
  "draft",
  "checkin",
  "registrants",
  "report",
  "dashboard",
] as const;
export type OfferContext = (typeof OFFER_CONTEXTS)[number];

/** Screens about the entry and attendance offer only the QR option. */
const CARD_CONTEXTS: ReadonlySet<OfferContext> = new Set(["overview", "draft", "registrants"]);
/** Screens where a request in progress is worth a line ("the agency is calling you"). */
const PENDING_CONTEXTS: ReadonlySet<OfferContext> = new Set(["overview", "draft"]);

export type Offer = { option: PaidOption; stage: "available" | "pending" };

/**
 * What a screen offers: the first option it may offer that is still available (the QR
 * option first: the entry and attendance; the custom card where the card is the
 * subject), else, on the event's own pages, the request in progress, else nothing.
 * An event that can no longer use an option (cancelled, archived or over) offers nothing.
 */
export function pickOffer(
  context: OfferContext,
  stages: Record<PaidOption, OptionStage>,
  open: boolean,
): Offer | null {
  if (!open) return null;
  const candidates: PaidOption[] = CARD_CONTEXTS.has(context)
    ? ["qr_scan", "custom_card"]
    : ["qr_scan"];
  const available = candidates.find((option) => stages[option] === "available");
  if (available) return { option: available, stage: "available" };
  if (!PENDING_CONTEXTS.has(context)) return null;
  const pending = candidates.find((option) => stages[option] === "pending");
  return pending ? { option: pending, stage: "pending" } : null;
}

/** The option reminders: a first one some days ahead, a last one just before, and one at a crowd. */
export const REMINDER_KINDS = ["early", "late", "crowd"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

/**
 * Which QR option reminders an upcoming event without it is due, given the calendar days
 * left (event time zone) and its confirmed registrations. Each kind is sent once per event
 * (the caller's dedupe key), so a run missed or a late publication loses nothing but
 * the reminders whose window has passed.
 */
export function dueReminders(
  daysLeft: number,
  registered: number,
  rules: { early: readonly [number, number]; late: readonly [number, number]; crowd: number },
): ReminderKind[] {
  const due: ReminderKind[] = [];
  if (daysLeft < 1) return due;
  if (daysLeft >= rules.early[0] && daysLeft <= rules.early[1]) due.push("early");
  if (daysLeft >= rules.late[0] && daysLeft <= rules.late[1]) due.push("late");
  if (registered >= rules.crowd) due.push("crowd");
  return due;
}
