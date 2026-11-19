import type { PaidOption } from "./status";

/** The event flags that activation sets and deactivation clears. */
export type EventOptionFlags = { qrEnabled: boolean; customCardEnabled: boolean };

/**
 * Whether a paid option works for this event: the single check used by cards, the
 * scanner, scan agents and reports. The flags change only together with an option
 * request becoming active (or deactivated), in the same transaction.
 */
export function hasOption(event: EventOptionFlags, option: PaidOption): boolean {
  switch (option) {
    case "qr_scan":
      return event.qrEnabled;
    case "custom_card":
      return event.customCardEnabled;
    default: {
      const unknown: never = option;
      throw new Error(`Unknown option ${String(unknown)}`);
    }
  }
}
