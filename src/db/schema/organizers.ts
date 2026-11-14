import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";

export const organizerStatus = pgEnum("organizer_status", [
  "pending",
  "approved",
  "rejected",
  "suspended",
]);
export const organizers = pgTable(
  "organizers",
  {
    id: id(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    logoPublicId: text("logo_public_id"),
    websiteUrl: text("website_url"),
    description: text("description"),
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    status: organizerStatus("status").notNull().default("pending"),
    decisionReason: text("decision_reason"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "restrict" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("organizers_reviewed_by_idx").on(t.reviewedBy),
    index("organizers_status_created_idx").on(t.status, t.createdAt, t.id),
    check("organizers_name_check", sql`btrim(${t.name}) <> ''`),
    check("organizers_slug_check", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
  ],
);
