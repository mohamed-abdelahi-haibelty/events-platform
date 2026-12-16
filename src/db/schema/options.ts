import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";
import { events } from "./events";

// Same lists as features/options/lib/status.ts (a unit test keeps them equal).
export const paidOption = pgEnum("paid_option", ["qr_scan", "custom_card"]);
export const optionRequestStatus = pgEnum("option_request_status", [
  "requested",
  "quoted",
  "accepted",
  "paid",
  "active",
  "declined",
  "cancelled",
  "deactivated",
]);
export const optionActorRole = pgEnum("option_actor_role", ["organizer", "admin"]);
// Same list as features/options/lib/calls.ts.
export const optionCallOutcome = pgEnum("option_call_outcome", [
  "no_answer",
  "call_back",
  "awaiting_payment",
  "note",
]);

/**
 * An organizer's request for one paid option on one event, from the request to the
 * activation. The organizer asks in one tap; the agency calls back, agrees the price and
 * is paid offline, then an administrator activates, recording the deal (amount, invoice)
 * when there is one. At most one open request per event and option; a closed one
 * (declined, cancelled, deactivated) stays as history and a new request can follow it.
 * `quoted`, `accepted` and `paid` remain for requests made while quotes were sent here.
 */
export const optionRequests = pgTable(
  "option_requests",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    option: paidOption("option").notNull(),
    status: optionRequestStatus("status").notNull().default("requested"),
    /** The organizer's note: expected attendance, dates. */
    requestNote: text("request_note"),
    /** The number the agency calls back, as given with the request (snapshot). */
    callbackPhone: text("callback_phone"),
    /**
     * The agency's latest call and the day to call again, kept here so the queue can be
     * ordered without reading the log (`option_request_calls`). Administrators only.
     */
    lastCallAt: timestamp("last_call_at", { withTimezone: true }),
    lastCallOutcome: optionCallOutcome("last_call_outcome"),
    followUpOn: date("follow_up_on", { mode: "string" }),
    /** Minor units (two decimals), with an ISO 4217 code. */
    quoteAmount: integer("quote_amount"),
    quoteCurrency: text("quote_currency"),
    /** Last day the quote can be accepted (agency time zone); null: no limit. */
    quoteValidUntil: date("quote_valid_until", { mode: "string" }),
    quoteNote: text("quote_note"),
    quotedAt: timestamp("quoted_at", { withTimezone: true }),
    paymentDate: date("payment_date", { mode: "string" }),
    paymentMethod: text("payment_method"),
    invoiceNumber: text("invoice_number"),
    /** Optional invoice file: an authenticated Cloudinary asset (private document). */
    invoicePublicId: text("invoice_public_id").unique(),
    invoiceFormat: text("invoice_format"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    /** When it was declined, cancelled or deactivated, and why. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closingReason: text("closing_reason"),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    /** The administrator who took the latest step. */
    handledBy: text("handled_by").references(() => user.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("option_requests_open_unique")
      .on(t.eventId, t.option)
      .where(sql`${t.status} in ('requested', 'quoted', 'accepted', 'paid', 'active')`),
    index("option_requests_event_idx").on(t.eventId, t.createdAt),
    index("option_requests_status_created_idx").on(t.status, t.createdAt, t.id),
    index("option_requests_requested_by_idx").on(t.requestedBy),
    index("option_requests_handled_by_idx").on(t.handledBy),
    check(
      "option_requests_quote_check",
      sql`(${t.quoteAmount} is null) = (${t.quoteCurrency} is null) and (${t.quoteAmount} is null or ${t.quoteAmount} > 0) and (${t.quoteCurrency} is null or ${t.quoteCurrency} ~ '^[A-Z]{3}$')`,
    ),
    // A recorded invoice number is never blank; the deal itself is optional.
    check(
      "option_requests_invoice_number_check",
      sql`${t.invoiceNumber} is null or btrim(${t.invoiceNumber}) <> ''`,
    ),
    check(
      "option_requests_invoice_file_check",
      sql`(${t.invoicePublicId} is null) = (${t.invoiceFormat} is null)`,
    ),
  ],
);

/** Every status change of a request, kept forever: the history shown to both sides. */
export const optionRequestEvents = pgTable(
  "option_request_events",
  {
    id: id(),
    optionRequestId: uuid("option_request_id")
      .notNull()
      .references(() => optionRequests.id, { onDelete: "restrict" }),
    /** Null for the request itself. */
    fromStatus: optionRequestStatus("from_status"),
    toStatus: optionRequestStatus("to_status").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    actorRole: optionActorRole("actor_role").notNull(),
    /** A reason (cancellation, deactivation) or the organizer's request note. */
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("option_request_events_request_idx").on(t.optionRequestId, t.createdAt),
    index("option_request_events_actor_idx").on(t.actorId),
  ],
);

/**
 * The agency's calls about a waiting request: who called, what came of it, what to
 * remember. Kept apart from `option_request_events`, which organizers read: nothing here
 * is ever shown to them.
 */
export const optionRequestCalls = pgTable(
  "option_request_calls",
  {
    id: id(),
    optionRequestId: uuid("option_request_id")
      .notNull()
      .references(() => optionRequests.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    outcome: optionCallOutcome("outcome").notNull(),
    note: text("note"),
    followUpOn: date("follow_up_on", { mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("option_request_calls_request_idx").on(t.optionRequestId, t.createdAt),
    index("option_request_calls_author_idx").on(t.authorId),
    check(
      "option_request_calls_note_check",
      sql`${t.note} is null or char_length(${t.note}) between 1 and 1000`,
    ),
  ],
);
