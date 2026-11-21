import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";
import { cardTemplates } from "./card-templates";
import { events } from "./events";
import { organizers } from "./organizers";

export const cardArtworkKind = pgEnum("card_artwork_kind", ["artwork", "brief"]);
export const cardArtworkStatus = pgEnum("card_artwork_status", [
  "submitted",
  "in_progress",
  "template_ready",
  "withdrawn",
]);

/**
 * An organizer's own card design (an artwork file checked against the template) or a
 * brief for the agency to design it. HEC turns it into a custom card template that the
 * organizer then approves. One open (submitted or in progress) submission per event.
 */
export const cardArtworkSubmissions = pgTable(
  "card_artwork_submissions",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "restrict" }),
    kind: cardArtworkKind("kind").notNull(),
    artworkPublicId: text("artwork_public_id"),
    width: integer("width"),
    height: integer("height"),
    bytes: integer("bytes"),
    format: text("format"),
    /** The server's `checkCardArtwork` result: errors (always empty when stored) and warnings. */
    checkResult: jsonb("check_result"),
    /** The three confirmations, all true, with the time they were given. */
    confirmations: jsonb("confirmations"),
    /** A version 2 (`artwork_plate`) card design built from the organizer's choices. */
    proposedConfig: jsonb("proposed_config"),
    /** Brief: logo public ID, two colours and a note. */
    brief: jsonb("brief"),
    status: cardArtworkStatus("status").notNull().default("submitted"),
    templateId: uuid("template_id").references(() => cardTemplates.id, { onDelete: "restrict" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("card_artwork_submissions_open_unique")
      .on(t.eventId)
      .where(sql`${t.status} in ('submitted', 'in_progress')`),
    index("card_artwork_submissions_event_idx").on(t.eventId, t.createdAt),
    index("card_artwork_submissions_status_idx").on(t.status, t.id),
    index("card_artwork_submissions_organizer_idx").on(t.organizerId),
    index("card_artwork_submissions_template_idx").on(t.templateId),
    index("card_artwork_submissions_created_by_idx").on(t.createdBy),
    index("card_artwork_submissions_artwork_idx").on(t.artworkPublicId),
    check(
      "card_artwork_submissions_kind_check",
      sql`(${t.kind} = 'artwork') = (${t.artworkPublicId} is not null and ${t.width} is not null and ${t.height} is not null and ${t.bytes} is not null and ${t.format} is not null and ${t.checkResult} is not null and ${t.confirmations} is not null and ${t.proposedConfig} is not null)
        and (${t.kind} = 'brief') = (${t.brief} is not null)`,
    ),
    check(
      "card_artwork_submissions_template_check",
      sql`${t.status} not in ('in_progress', 'template_ready') or ${t.templateId} is not null`,
    ),
  ],
);
