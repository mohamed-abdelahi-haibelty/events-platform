import { z } from "zod";

import { ADMIN } from "@/lib/config";

import { isPendingStatus, type OptionStatus } from "./status";

/** The administrator's tabs: who to call back now, what is active, and closed. */
export const QUEUE_TABS = ["todo", "active", "closed"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];

/**
 * Where the administrator is in the options queue. The list reads it from its address;
 * a request's page carries it along, so "back" returns to the same tab, search and page.
 */
export const queueParamsSchema = z.object({
  tab: z.enum(QUEUE_TABS).catch("todo"),
  q: z.string().trim().min(1).max(ADMIN.searchMaxLength).optional().catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
  back: z.literal("1").optional().catch(undefined),
});
export type QueueParams = z.infer<typeof queueParamsSchema>;

/** The query of a link, without what is at its default. */
export function queueQuery({ tab, q, cursor, back }: QueueParams): Record<string, string> {
  return {
    ...(tab === "todo" ? {} : { tab }),
    ...(q ? { q } : {}),
    ...(cursor ? { cursor } : {}),
    ...(cursor && back ? { back } : {}),
  };
}

/** What an administrator just did to a request; its page reads it from `?done=`. */
export const OPTION_OUTCOMES = ["activated", "deal", "called", "closed", "deactivated"] as const;
export type OptionOutcome = (typeof OPTION_OUTCOMES)[number];

/** The state each outcome leaves: an old address never announces something untrue. */
export function outcomeHolds(outcome: OptionOutcome, status: OptionStatus): boolean {
  switch (outcome) {
    case "activated":
    case "deal":
      return status === "active";
    case "called":
      return isPendingStatus(status);
    case "closed":
      return status === "cancelled";
    case "deactivated":
      return status === "deactivated";
    default: {
      const unknown: never = outcome;
      return unknown;
    }
  }
}
