import { encodeKeysetCursor, parseKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";

/**
 * Tabs of the admin list of events added by the platform, by claim state. `pending`
 * holds the claims waiting for an administrator (the claims queue).
 */
export const SEEDED_TABS = ["all", "pending", "unclaimed", "claimed"] as const;
export type SeededTab = (typeof SEEDED_TABS)[number];
export type SeededListParams = { tab: SeededTab; cursor: KeysetCursor | null };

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
  return {
    tab: SEEDED_TABS.find((item) => item === tab) ?? "all",
    cursor: parseKeysetCursor(first(raw.cursor)),
  };
}

/** The URL query for a list link; defaults are left out and a new tab starts on page one. */
export function seededListQuery(
  current: SeededListParams,
  changes: Partial<SeededListParams>,
): Record<string, string> {
  const next = { ...current, cursor: null, ...changes };
  return {
    ...(next.tab === "all" ? {} : { tab: next.tab }),
    ...(next.cursor ? { cursor: encodeKeysetCursor(next.cursor) } : {}),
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
