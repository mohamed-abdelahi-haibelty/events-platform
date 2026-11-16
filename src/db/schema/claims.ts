import { sql } from "drizzle-orm";
import {
  check,
  index,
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
import { organizers } from "./organizers";

export const eventClaimStatus = pgEnum("event_claim_status", ["pending", "approved", "rejected"]);

/**
 * An organizer's request to take over an event added by the platform. Optional evidence
 * is an authenticated Cloudinary asset, opened only through an audited signed link.
 */
export const eventClaims = pgTable(
  "event_claims",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    evidencePublicId: text("evidence_public_id").unique(),
    /** Stored format of the evidence (`pdf`, `jpg`…): a signed link names it. */
    evidenceFormat: text("evidence_format"),
    status: eventClaimStatus("status").notNull().default("pending"),
    submittedBy: text("submitted_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "restrict" }),
    decisionReason: text("decision_reason"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // One pending claim per organizer per event; one approved claim per event.
    uniqueIndex("event_claims_pending_unique")
      .on(t.eventId, t.organizerId)
      .where(sql`${t.status} = 'pending'`),
    uniqueIndex("event_claims_approved_unique")
      .on(t.eventId)
      .where(sql`${t.status} = 'approved'`),
    index("event_claims_event_idx").on(t.eventId, t.createdAt),
    index("event_claims_organizer_idx").on(t.organizerId, t.createdAt),
    index("event_claims_status_created_idx").on(t.status, t.createdAt, t.id),
    index("event_claims_submitted_by_idx").on(t.submittedBy),
    index("event_claims_decided_by_idx").on(t.decidedBy),
    check("event_claims_message_check", sql`btrim(${t.message}) <> ''`),
    check(
      "event_claims_evidence_check",
      sql`(${t.evidencePublicId} is null) = (${t.evidenceFormat} is null)`,
    ),
    check("event_claims_decision_check", sql`(${t.status} = 'pending') = (${t.decidedAt} is null)`),
  ],
);
