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

export type ModerationQueueParams = {
  tab: ModerationTab;
  /** Title search, trimmed; empty means no search. */
  q: string;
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
  const tab = first(raw.tab);
  return {
    tab: MODERATION_TABS.find((item) => item === tab) ?? "review",
    q: (first(raw.q) ?? "").trim().slice(0, ADMIN.searchMaxLength).trim(),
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
    ...(next.cursor ? { cursor: encodeKeysetCursor(next.cursor) } : {}),
  };
}
