import { addDays } from "date-fns";

import { DATA_REQUEST_DUE_DAYS, PRIVACY } from "@/lib/config";

export const DATA_REQUEST_KINDS = ["access", "rectification", "deletion"] as const;
export const DATA_REQUEST_STATUSES = ["open", "in_progress", "closed"] as const;
export type DataRequestKind = (typeof DATA_REQUEST_KINDS)[number];
export type DataRequestStatus = (typeof DATA_REQUEST_STATUSES)[number];

/** A request is due the legal time limit after it was made. */
export function dueAtFrom(createdAt: Date): Date {
  return addDays(createdAt, DATA_REQUEST_DUE_DAYS);
}

export type DueState = "overdue" | "due_soon" | "on_time" | "closed";

/** Late, due within the reminder window, or on time (a closed request is done). */
export function dueState(request: { status: DataRequestStatus; dueAt: Date }, now: Date): DueState {
  if (request.status === "closed") return "closed";
  const due = request.dueAt.getTime();
  if (due < now.getTime()) return "overdue";
  if (due <= addDays(now, PRIVACY.dueSoonDays).getTime()) return "due_soon";
  return "on_time";
}

export const canStart = (status: DataRequestStatus) => status === "open";
export const canClose = (status: DataRequestStatus) => status !== "closed";
