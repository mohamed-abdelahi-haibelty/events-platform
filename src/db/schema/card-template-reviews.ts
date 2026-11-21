import { sql } from "drizzle-orm";
import { check, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";
import { cardTemplates } from "./card-templates";
import { events } from "./events";

export const cardTemplateReviewStatus = pgEnum("card_template_review_status", [
  "pending",
  "changes_requested",
  "approved",
]);

/** The current review for an event. A new submission receives a fresh id. */
export const cardTemplateReviews = pgTable(
  "card_template_reviews",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    templateId: uuid("template_id")
      .notNull()
      .references(() => cardTemplates.id, { onDelete: "restrict" }),
    status: cardTemplateReviewStatus("status").notNull().default("pending"),
    comment: text("comment"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("card_template_reviews_event_unique").on(t.eventId),
    uniqueIndex("card_template_reviews_template_unique").on(t.templateId),
    check(
      "card_template_reviews_comment_check",
      sql`(${t.status} = 'changes_requested') = (${t.comment} is not null)`,
    ),
  ],
);
