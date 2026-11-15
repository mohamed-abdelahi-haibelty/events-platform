import { ADMIN } from "@/lib/config";
import { encodeKeysetCursor, parseKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";

import type { OrganizerStatus } from "./status";

/** Status tabs of the organizer queue, in display order (pending first). */
export const REVIEW_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "suspended",
] as const satisfies readonly OrganizerStatus[];
export const REVIEW_SORTS = ["oldest", "newest"] as const;

export type ReviewQueueParams = {
  status: OrganizerStatus;
  /** Name search, trimmed; empty means no search. */
  q: string;
  /** By application date. Oldest first by default: the longest wait is handled first. */
  sort: (typeof REVIEW_SORTS)[number];
  cursor: KeysetCursor | null;
};

function first(value: unknown): string | null {
  const item = Array.isArray(value) ? value[0] : value;
  return typeof item === "string" ? item : null;
}

function oneOf<T extends string>(values: readonly T[], value: string | null, fallback: T): T {
  return values.find((item) => item === value) ?? fallback;
}

/** Reads the queue's URL query. Unknown or malformed values fall back to the defaults. */
export function parseReviewQueueParams(searchParams: unknown): ReviewQueueParams {
  const raw = (
    typeof searchParams === "object" && searchParams !== null ? searchParams : {}
  ) as Record<string, unknown>;
  return {
    status: oneOf(REVIEW_STATUSES, first(raw.status), "pending"),
    q: (first(raw.q) ?? "").trim().slice(0, ADMIN.searchMaxLength).trim(),
    sort: oneOf(REVIEW_SORTS, first(raw.sort), "oldest"),
    cursor: parseKeysetCursor(first(raw.cursor)),
  };
}

/**
 * The URL query for a queue link: the current view with `changes` applied. Default
 * values are left out, and changing anything but the cursor returns to the first page.
 */
export function reviewQueueQuery(
  current: ReviewQueueParams,
  changes: Partial<ReviewQueueParams>,
): Record<string, string> {
  const next = { ...current, cursor: null, ...changes };
  return {
    ...(next.status === "pending" ? {} : { status: next.status }),
    ...(next.q ? { q: next.q } : {}),
    ...(next.sort === "oldest" ? {} : { sort: next.sort }),
    ...(next.cursor ? { cursor: encodeKeysetCursor(next.cursor) } : {}),
  };
}
