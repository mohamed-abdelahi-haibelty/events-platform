import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";

export const dataRequestKind = pgEnum("data_request_kind", ["access", "rectification", "deletion"]);
export const dataRequestStatus = pgEnum("data_request_status", ["open", "in_progress", "closed"]);
/** How the request reached the platform: from the account, or entered by an administrator. */
export const dataRequestChannel = pgEnum("data_request_channel", ["account", "email", "phone"]);

/**
 * A person's request about their own data (access, correction, deletion), tracked to
 * closure before `due_at`. A deletion request that is not flagged for manual handling
 * deactivates the account while it is open; closing it erases the account.
 */
export const dataRequests = pgTable(
  "data_requests",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    kind: dataRequestKind("kind").notNull(),
    status: dataRequestStatus("status").notNull().default("open"),
    channel: dataRequestChannel("channel").notNull().default("account"),
    /** What the person asked (a correction to make); cleared by the erasure. */
    details: text("details"),
    /** Set when the account owns an organizer with upcoming events: an administrator decides. */
    manualReview: boolean("manual_review").notNull().default(false),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /** The administrator who closed it; null for the person's own download and the cron. */
    handledBy: text("handled_by").references(() => user.id, { onDelete: "restrict" }),
    resolutionNote: text("resolution_note"),
    /** The person, or the administrator who entered the request on their behalf. */
    createdBy: text("created_by").references(() => user.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The administrators' queue: by due date within a status.
    index("data_requests_status_due_idx").on(t.status, t.dueAt, t.id),
    index("data_requests_user_created_idx").on(t.userId, t.createdAt),
    // One deletion in progress per account.
    uniqueIndex("data_requests_open_deletion_unique")
      .on(t.userId)
      .where(sql`${t.kind} = 'deletion' and ${t.status} <> 'closed'`),
    check(
      "data_requests_closed_check",
      sql`(${t.status} = 'closed') = (${t.closedAt} is not null)`,
    ),
    check(
      "data_requests_details_check",
      sql`${t.details} is null or char_length(${t.details}) between 1 and 2000`,
    ),
    check(
      "data_requests_note_check",
      sql`${t.resolutionNote} is null or char_length(${t.resolutionNote}) between 1 and 2000`,
    ),
  ],
);
