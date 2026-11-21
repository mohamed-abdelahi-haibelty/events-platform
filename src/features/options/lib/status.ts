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

export const OPTION_ACTIONS = [
  "request",
  "quote",
  "accept",
  "decline",
  "record_payment",
  "activate",
  "deactivate",
  "cancel",
] as const;
export type OptionAction = (typeof OPTION_ACTIONS)[number];
export type OptionActor = "organizer" | "admin";

type Rule = {
  /** `null`: no request exists yet for this option. */
  from: readonly (OptionStatus | null)[];
  to: OptionStatus;
  actors: readonly OptionActor[];
};

/**
 * Who may take each step, from which state. Payment is offline: only an administrator
 * quotes, records the payment and activates; the organizer requests, accepts or
 * declines the quote. Either side cancels before activation; an active option can only
 * be deactivated, by an administrator.
 */
const RULES: Record<OptionAction, Rule> = {
  request: { from: [null], to: "requested", actors: ["organizer"] },
  quote: { from: ["requested", "quoted"], to: "quoted", actors: ["admin"] },
  accept: { from: ["quoted"], to: "accepted", actors: ["organizer"] },
  decline: { from: ["quoted"], to: "declined", actors: ["organizer"] },
  cancel: {
    from: ["requested", "quoted", "accepted", "paid"],
    to: "cancelled",
    actors: ["organizer", "admin"],
  },
  record_payment: { from: ["accepted"], to: "paid", actors: ["admin"] },
  activate: { from: ["paid"], to: "active", actors: ["admin"] },
  deactivate: { from: ["active"], to: "deactivated", actors: ["admin"] },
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
