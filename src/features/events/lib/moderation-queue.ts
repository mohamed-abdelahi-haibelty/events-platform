import { ADMIN } from "@/lib/config";
import { encodeKeysetCursor, parseKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";

/**
 * Tabs of the moderation console, in display order. `review` holds what waits for a
 * decision: new submissions and published events whose date or venue changed.
 */
export const MODERATION_TABS = [
  "review",
  "published",
  "rejected",
  "cancelled",
  "archived",
] as const;
export type ModerationTab = (typeof MODERATION_TABS)[number];

/**
 * Orders of the review tab: the longest wait first (default), or the soonest start
 * first, so an event happening tomorrow is not decided after one in March.
 */
export const MODERATION_SORTS = ["waiting", "soonest"] as const;
export type ModerationSort = (typeof MODERATION_SORTS)[number];

export type ModerationQueueParams = {
  tab: ModerationTab;
  /** Title search, trimmed; empty means no search. */
  q: string;
  /** Only the review tab has a choice; the other tabs show the latest change first. */
  sort: ModerationSort;
  cursor: KeysetCursor | null;
};

function first(value: unknown): string | null {
  const item = Array.isArray(value) ? value[0] : value;
  return typeof item === "string" ? item : null;
}

/** Reads the queue's URL query. Unknown or malformed values fall back to the defaults. */
export function parseModerationQueueParams(searchParams: unknown): ModerationQueueParams {
  const raw = (
    typeof searchParams === "object" && searchParams !== null ? searchParams : {}
  ) as Record<string, unknown>;
  const tab = MODERATION_TABS.find((item) => item === first(raw.tab)) ?? "review";
  const sort = MODERATION_SORTS.find((item) => item === first(raw.sort)) ?? "waiting";
  return {
    tab,
    q: (first(raw.q) ?? "").trim().slice(0, ADMIN.searchMaxLength).trim(),
    sort: tab === "review" ? sort : "waiting",
    cursor: parseKeysetCursor(first(raw.cursor)),
  };
}

/** The URL query for a queue link; defaults are left out and a new view starts on page one. */
export function moderationQueueQuery(
  current: ModerationQueueParams,
  changes: Partial<ModerationQueueParams>,
): Record<string, string> {
  const next = { ...current, cursor: null, ...changes };
  return {
    ...(next.tab === "review" ? {} : { tab: next.tab }),
    ...(next.q ? { q: next.q } : {}),
    ...(next.tab === "review" && next.sort !== "waiting" ? { sort: next.sort } : {}),
    ...(next.cursor ? { cursor: encodeKeysetCursor(next.cursor) } : {}),
  };
}

/**
 * How urgent a decision is from the event's start: `started` once it has begun,
 * `soon` within `ADMIN.urgentStartHours`, otherwise no flag.
 */
export function startUrgency(startsAt: Date, now: Date): "started" | "soon" | null {
  const ahead = startsAt.getTime() - now.getTime();
  if (ahead <= 0) return "started";
  return ahead <= ADMIN.urgentStartHours * 3_600_000 ? "soon" : null;
}
