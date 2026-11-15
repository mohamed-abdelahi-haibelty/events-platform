import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";
import { cities } from "./taxonomy";

export const organizerStatus = pgEnum("organizer_status", [
  "pending",
  "approved",
  "rejected",
  "suspended",
]);
/** What kind of body the organizer is, as declared in the application. */
export const organizerType = pgEnum("organizer_type", [
  "company",
  "association",
  "public_body",
  "school",
  "individual",
  "other",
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
    // Nullable for organizers created before applications existed (seeded examples).
    organizationType: organizerType("organization_type"),
    cityId: uuid("city_id").references(() => cities.id, { onDelete: "restrict" }),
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
    index("organizers_city_idx").on(t.cityId),
    index("organizers_status_created_idx").on(t.status, t.createdAt, t.id),
    check("organizers_name_check", sql`btrim(${t.name}) <> ''`),
    check("organizers_slug_check", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
  ],
);

export const organizerDocumentKind = pgEnum("organizer_document_kind", ["supporting"]);
/**
 * Supporting documents of an application: authenticated Cloudinary assets, reachable
 * only through a short-lived signed link after an authorization check.
 */
export const organizerDocuments = pgTable(
  "organizer_documents",
  {
    id: id(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
    assetPublicId: text("asset_public_id").notNull().unique(),
    /** Stored format (`pdf`, `jpg`…): a signed link names it. */
    format: text("format").notNull(),
    kind: organizerDocumentKind("kind").notNull().default("supporting"),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("organizer_documents_organizer_idx").on(t.organizerId, t.createdAt),
    index("organizer_documents_uploaded_by_idx").on(t.uploadedBy),
    check(
      "organizer_documents_asset_check",
      sql`${t.assetPublicId} ~ '^(prod|preview|dev)/private_document/[A-Za-z0-9_-]{1,100}$'`,
    ),
    check("organizer_documents_format_check", sql`${t.format} in ('jpg', 'png', 'webp', 'pdf')`),
  ],
);
