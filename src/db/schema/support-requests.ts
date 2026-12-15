import { sql } from "drizzle-orm";
import { check, date, index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";
import { events } from "./events";
import { organizers } from "./organizers";

export const supportRequestKind = pgEnum("support_request_kind", [
  "communication",
  "organization",
  "sponsorship",
  "other",
]);

export const supportRequestStatus = pgEnum("support_request_status", [
  "new",
  "contacted",
  "proposal_sent",
  "won",
  "lost",
  "closed",
]);

export const supportContactMethod = pgEnum("support_contact_method", ["email", "phone"]);

/**
 * An organizer's request for the agency's help. It carries only what the organizer
 * typed, the organizer and (optionally) one of their events: never a registration or a
 * participant (no agency canvassing). Internal notes are for administrators only; the
 * public note is the agency's reply the organizer sees.
 */
export const supportRequests = pgTable(
  "support_requests",
  {
    id: id(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    /** The account that sent the request (for the emails). */
    requesterId: text("requester_id").references(() => user.id, { onDelete: "set null" }),
    kind: supportRequestKind("kind").notNull(),
    /** An optional detail; the need itself is talked through on the phone. */
    message: text("message"),
    contactMethod: supportContactMethod("contact_method").notNull(),
    contactValue: text("contact_value").notNull(),
    preferredTime: text("preferred_time"),
    status: supportRequestStatus("status").notNull().default("new"),
    /** The administrator who owns the request. */
    assigneeId: text("assignee_id").references(() => user.id, { onDelete: "set null" }),
    internalNotes: text("internal_notes"),
    publicNote: text("public_note"),
    publicNoteAt: timestamp("public_note_at", { withTimezone: true }),
    followUpOn: date("follow_up_on", { mode: "string" }),
    /** The organizer's language when sending, for the emails. */
    locale: text("locale").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("support_requests_organizer_created_idx").on(t.organizerId, t.createdAt, t.id),
    index("support_requests_status_created_idx").on(t.status, t.createdAt, t.id),
    // The daily summary: open requests whose follow-up date has come.
    index("support_requests_follow_up_idx")
      .on(t.followUpOn)
      .where(sql`${t.status} in ('new', 'contacted', 'proposal_sent')`),
    check(
      "support_requests_message_check",
      sql`${t.message} is null or char_length(${t.message}) between 1 and 2000`,
    ),
    check("support_requests_contact_check", sql`char_length(${t.contactValue}) between 3 and 254`),
    check(
      "support_requests_preferred_time_check",
      sql`${t.preferredTime} is null or char_length(${t.preferredTime}) between 1 and 120`,
    ),
    check(
      "support_requests_internal_notes_check",
      sql`${t.internalNotes} is null or char_length(${t.internalNotes}) <= 4000`,
    ),
    check(
      "support_requests_public_note_check",
      sql`${t.publicNote} is null or char_length(${t.publicNote}) <= 2000`,
    ),
    check("support_requests_locale_check", sql`${t.locale} in ('fr', 'ar', 'en')`),
  ],
);
