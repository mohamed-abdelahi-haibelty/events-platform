import { z } from "zod";

import { ADMIN } from "@/lib/config";

import {
  OPEN_SUPPORT_STATUSES,
  SUPPORT_KINDS,
  SUPPORT_STATUSES,
  type SupportStatus,
} from "./status";

/** The administrator's tabs: what to do first, then what is done. */
export const SUPPORT_TABS = ["todo", "new", "due", "finished", "all"] as const;
export type SupportTab = (typeof SUPPORT_TABS)[number];

/** A tab, or one exact stage (a link from the board). */
export const SUPPORT_VIEWS = [
  ...SUPPORT_TABS,
  ...SUPPORT_STATUSES.filter((status) => status !== "new"),
] as const;
export type SupportView = SupportTab | Exclude<SupportStatus, "new">;

export const FINISHED_SUPPORT_STATUSES = ["won", "lost", "closed"] as const;

export const SUPPORT_SORTS = ["priority", "newest", "oldest"] as const;
export type SupportSort = (typeof SUPPORT_SORTS)[number];

/** The statuses a view shows ("due" also needs a follow-up date that has come). */
export function statusesOf(view: SupportView): readonly SupportStatus[] {
  switch (view) {
    case "todo":
    case "due":
      return OPEN_SUPPORT_STATUSES;
    case "finished":
      return FINISHED_SUPPORT_STATUSES;
    case "all":
      return SUPPORT_STATUSES;
    default:
      return [view];
  }
}

/** Open work reads by urgency, anything else by date. */
export function defaultSort(view: SupportView): SupportSort {
  return view === "todo" || view === "new" || view === "due" ? "priority" : "newest";
}

/**
 * Where the administrator is in the support list. A request's page carries it along, so
 * "back" returns to the same filters and page.
 */
export const supportParamsSchema = z.object({
  view: z.enum(["list", "board"]).catch("list"),
  status: z.enum(SUPPORT_VIEWS).catch("todo"),
  kind: z.enum(SUPPORT_KINDS).optional().catch(undefined),
  owner: z
    .union([z.uuid(), z.literal("none")])
    .optional()
    .catch(undefined),
  q: z.string().trim().min(1).max(ADMIN.searchMaxLength).optional().catch(undefined),
  sort: z.enum(SUPPORT_SORTS).optional().catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
  back: z.literal("1").optional().catch(undefined),
});
export type SupportParams = z.infer<typeof supportParamsSchema>;

/** The query of a link, without what is at its default. The board has no status or page. */
export function supportQuery(params: SupportParams): Record<string, string> {
  const { view, status, kind, owner, q, sort, cursor, back } = params;
  const board = view === "board";
  return {
    ...(board ? { view } : {}),
    ...(!board && status !== "todo" ? { status } : {}),
    ...(kind ? { kind } : {}),
    ...(owner ? { owner } : {}),
    ...(!board && q ? { q } : {}),
    ...(!board && sort && sort !== defaultSort(status) ? { sort } : {}),
    ...(!board && cursor ? { cursor } : {}),
    ...(!board && cursor && back ? { back } : {}),
  };
}

/** Organizers are promised a call within a day: a request still `new` after it is late. */
export function isCallLate(
  request: { status: SupportStatus; createdAt: Date },
  now: Date,
): boolean {
  return (
    request.status === "new" &&
    now.getTime() - request.createdAt.getTime() > SUPPORT_CALL_PROMISE_MS
  );
}
export const SUPPORT_CALL_PROMISE_MS = 24 * 60 * 60 * 1000;
