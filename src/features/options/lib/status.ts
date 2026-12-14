/** The two paid options sold per event. */
export const PAID_OPTIONS = ["qr_scan", "custom_card"] as const;
export type PaidOption = (typeof PAID_OPTIONS)[number];

export const OPTION_STATUSES = [
  "requested",
  "quoted",
  "accepted",
  "paid",
  "active",
  "declined",
  "cancelled",
  "deactivated",
] as const;
export type OptionStatus = (typeof OPTION_STATUSES)[number];

/** A request in one of these states blocks a second request for the same option. */
export const OPEN_OPTION_STATUSES = ["requested", "quoted", "accepted", "paid", "active"] as const;

/**
 * Waiting for the agency: the organizer asked and the agency calls back, agrees the price
 * and is paid offline. `quoted`, `accepted` and `paid` remain only for requests made
 * before quotes left the platform; an administrator activates from any of them.
 */
export const PENDING_OPTION_STATUSES = ["requested", "quoted", "accepted", "paid"] as const;

export const OPTION_ACTIONS = ["request", "activate", "deactivate", "cancel"] as const;
export type OptionAction = (typeof OPTION_ACTIONS)[number];
export type OptionActor = "organizer" | "admin";

type Rule = {
  /** `null`: no request exists yet for this option. */
  from: readonly (OptionStatus | null)[];
  to: OptionStatus;
  actors: readonly OptionActor[];
};

/**
 * Who may take each step, from which state. The organizer asks in one tap; the agency
 * calls back, agrees the price and is paid outside the platform, then an administrator
 * activates. Either side cancels before activation; an active option can only be
 * deactivated, by an administrator.
 */
const RULES: Record<OptionAction, Rule> = {
  request: { from: [null], to: "requested", actors: ["organizer"] },
  activate: { from: PENDING_OPTION_STATUSES, to: "active", actors: ["admin"] },
  deactivate: { from: ["active"], to: "deactivated", actors: ["admin"] },
  cancel: { from: PENDING_OPTION_STATUSES, to: "cancelled", actors: ["organizer", "admin"] },
};

/** The state after `action`, or `null` when this actor may not take it from `from`. */
export function nextStatus(
  from: OptionStatus | null,
  action: OptionAction,
  actor: OptionActor,
): OptionStatus | null {
  const rule = RULES[action];
  return rule.from.includes(from) && rule.actors.includes(actor) ? rule.to : null;
}

/** What this actor can do next, in the order the screens offer it. */
export function availableActions(from: OptionStatus | null, actor: OptionActor): OptionAction[] {
  return OPTION_ACTIONS.filter((action) => nextStatus(from, action, actor) !== null);
}

export function isOpenStatus(status: OptionStatus): boolean {
  return (OPEN_OPTION_STATUSES as readonly OptionStatus[]).includes(status);
}

export function isPendingStatus(status: OptionStatus): boolean {
  return (PENDING_OPTION_STATUSES as readonly OptionStatus[]).includes(status);
}

/**
 * What the organizer sees for one option of one event: `active` when the event's flag is
 * on (the flag is what makes it work, whatever the request history), `pending` while the
 * agency is on a request, otherwise `available` to ask for.
 */
export type OptionStage = "available" | "pending" | "active";
export function optionStage(flagOn: boolean, latest: OptionStatus | null): OptionStage {
  if (flagOn) return "active";
  if (latest === "active" || (latest !== null && isPendingStatus(latest))) return "pending";
  return "available";
}
