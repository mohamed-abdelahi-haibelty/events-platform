import { encodeKeysetCursor, parseKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";

/**
 * Tabs of the admin list of events added by the platform, by claim state. `pending`
 * holds the claims waiting for an administrator (the claims queue).
 */
export const SEEDED_TABS = ["all", "pending", "unclaimed", "claimed"] as const;
export type SeededTab = (typeof SEEDED_TABS)[number];
/** Upcoming events (soonest first) or past ones (most recent first). */
export const SEEDED_WHEN = ["upcoming", "past"] as const;
export type SeededWhen = (typeof SEEDED_WHEN)[number];
export const SEEDED_SEARCH_MAX = 120;
export type SeededListParams = {
  tab: SeededTab;
  when: SeededWhen;
  /** Part of a title, in any language. */
  q: string | null;
  cursor: KeysetCursor | null;
  /** The page before `cursor` instead of the one after it. */
  back: boolean;
};

function first(value: unknown): string | null {
  const item = Array.isArray(value) ? value[0] : value;
  return typeof item === "string" ? item : null;
}

/** Reads the list's URL query. Unknown or malformed values fall back to the defaults. */
export function parseSeededListParams(searchParams: unknown): SeededListParams {
  const raw = (
    typeof searchParams === "object" && searchParams !== null ? searchParams : {}
  ) as Record<string, unknown>;
  const tab = first(raw.tab);
  const when = first(raw.when);
  const q = first(raw.q)?.trim() ?? "";
  return {
    tab: SEEDED_TABS.find((item) => item === tab) ?? "all",
    when: SEEDED_WHEN.find((item) => item === when) ?? "upcoming",
    q: q && q.length <= SEEDED_SEARCH_MAX ? q : null,
    cursor: parseKeysetCursor(first(raw.cursor)),
    back: first(raw.back) === "1",
  };
}

/** The URL query for a list link; defaults are left out and a new tab starts on page one. */
export function seededListQuery(
  current: SeededListParams,
  changes: Partial<SeededListParams>,
): Record<string, string> {
  const next = { ...current, cursor: null, back: false, ...changes };
  return {
    ...(next.tab === "all" ? {} : { tab: next.tab }),
    ...(next.when === "upcoming" ? {} : { when: next.when }),
    ...(next.q ? { q: next.q } : {}),
    ...(next.cursor ? { cursor: encodeKeysetCursor(next.cursor) } : {}),
    ...(next.cursor && next.back ? { back: "1" } : {}),
  };
}

export type ClaimState = "unclaimed" | "pending" | "claimed";

/** An added event is claimed once it has an organizer; pending while a claim waits. */
export function claimState(event: { organizerId: string | null; pendingClaimId: string | null }) {
  if (event.organizerId) return "claimed" satisfies ClaimState;
  return event.pendingClaimId
    ? ("pending" satisfies ClaimState)
    : ("unclaimed" satisfies ClaimState);
}

/**
 * Where a row opens: the claim waiting on it, the organizer's event, or the editor, which
 * only shows a cancelled or archived event.
 */
export function seededDestination(event: {
  organizerId: string | null;
  pendingClaimId: string | null;
  status: string;
}): "claim" | "moderation" | "editor" | "closed" {
  if (event.pendingClaimId) return "claim";
  if (event.organizerId) return "moderation";
  return event.status === "cancelled" || event.status === "archived" ? "closed" : "editor";
}
