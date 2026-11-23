import { DEFAULT_TIME_ZONE } from "@/lib/config";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";
import { cardTemplates } from "./card-templates";
import { organizers } from "./organizers";
import { cities, domains, eventTypes } from "./taxonomy";

export const eventStatus = pgEnum("event_status", [
  "draft",
  "submitted",
  "published",
  "rejected",
  "cancelled",
  "archived",
]);
export const eventEntryType = pgEnum("event_entry_type", ["free", "paid"]);
export const eventCtaMode = pgEnum("event_cta_mode", [
  "register",
  "external_link",
  "contact",
  "none",
]);
export const events = pgTable(
  "events",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    organizerId: uuid("organizer_id").references(() => organizers.id, { onDelete: "restrict" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    sourceLabel: text("source_label"),
    sourceUrl: text("source_url"),
    /** An event added by the platform: its (unregistered) organizer's name and website. */
    organizerName: text("organizer_name"),
    organizerWebsiteUrl: text("organizer_website_url"),
    status: eventStatus("status").notNull().default("draft"),
    moderationReason: text("moderation_reason"),
    /** The language the organizer writes in: its title names the slug and must be complete. */
    contentLocale: text("content_locale", { enum: ["fr", "ar", "en"] })
      .notNull()
      .default("fr"),
    /** Latest submission for moderation (the queue's order and the "sent on" date). */
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    /** A published event's date or venue changed: moderators take another light look. */
    recheckRequestedAt: timestamp("recheck_requested_at", { withTimezone: true }),
    isOnline: boolean("is_online").notNull().default(false),
    domainId: uuid("domain_id").references(() => domains.id, { onDelete: "restrict" }),
    eventTypeId: uuid("event_type_id").references(() => eventTypes.id, { onDelete: "restrict" }),
    cityId: uuid("city_id").references(() => cities.id, { onDelete: "restrict" }),
    venueName: text("venue_name"),
    venueAddress: text("venue_address"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    timezone: text("timezone").notNull().default(DEFAULT_TIME_ZONE),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    coverPublicId: text("cover_public_id"),
    websiteUrl: text("website_url"),
    entryType: eventEntryType("entry_type").notNull().default("free"),
    priceText: text("price_text"),
    capacity: integer("capacity"),
    registeredCount: integer("registered_count").notNull().default(0),
    capacity80Notified: boolean("capacity_80_notified").notNull().default(false),
    capacityFullNotified: boolean("capacity_full_notified").notNull().default(false),
    showRegisteredCount: boolean("show_registered_count").notNull().default(false),
    registrationOpensAt: timestamp("registration_opens_at", { withTimezone: true }),
    registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }),
    ctaMode: eventCtaMode("cta_mode").notNull().default("register"),
    ctaUrl: text("cta_url"),
    /** "Contact the organizer" button set by an administrator (else the organizer's contact). */
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    seekingSponsors: boolean("seeking_sponsors").notNull().default(false),
    sponsorContactName: text("sponsor_contact_name"),
    sponsorContactEmail: text("sponsor_contact_email"),
    /** Paid options, set only by activation (read through `hasOption`). */
    qrEnabled: boolean("qr_enabled").notNull().default(false),
    customCardEnabled: boolean("custom_card_enabled").notNull().default(false),
    /** A custom card for this event; null means the standard card. */
    cardTemplateId: uuid("card_template_id").references(() => cardTemplates.id, {
      onDelete: "restrict",
    }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("events_organizer_status_idx").on(t.organizerId, t.status, t.id),
    index("events_created_by_idx").on(t.createdBy),
    index("events_status_starts_idx").on(t.status, t.startsAt, t.id),
    index("events_domain_starts_idx").on(t.domainId, t.startsAt, t.id),
    index("events_type_starts_idx").on(t.eventTypeId, t.startsAt, t.id),
    index("events_city_starts_idx").on(t.cityId, t.startsAt, t.id),
    // Calendar "seeking sponsors" filter: a small subset of published events.
    index("events_published_sponsors_starts_idx")
      .on(t.startsAt, t.id)
      .where(sql`${t.status} = 'published' and ${t.seekingSponsors}`),
    index("events_card_template_idx").on(t.cardTemplateId),
    check("events_slug_check", sql`${t.slug} ~ '^[[:alnum:]]+(-[[:alnum:]]+)*$'`),
    check("events_content_locale_check", sql`${t.contentLocale} in ('fr', 'ar', 'en')`),
    check("events_paid_capacity_check", sql`${t.entryType} <> 'paid' or ${t.capacity} is not null`),
    check("events_capacity_positive_check", sql`${t.capacity} > 0`),
    check("events_count_nonnegative_check", sql`${t.registeredCount} >= 0`),
    check(
      "events_count_capacity_check",
      sql`${t.capacity} is null or ${t.registeredCount} <= ${t.capacity}`,
    ),
    check("events_date_order_check", sql`${t.endsAt} >= ${t.startsAt}`),
    check("events_registration_end_check", sql`${t.registrationClosesAt} <= ${t.endsAt}`),
    check(
      "events_registration_order_check",
      sql`${t.registrationOpensAt} <= coalesce(${t.registrationClosesAt}, ${t.startsAt})`,
    ),
    check(
      "events_cta_url_check",
      sql`${t.ctaMode} <> 'external_link' or (${t.ctaUrl} is not null and btrim(${t.ctaUrl}) <> '')`,
    ),
    // An organizer's own contact serves events they own; an added event carries its own.
    check(
      "events_contact_check",
      sql`${t.ctaMode} <> 'contact' or ${t.organizerId} is not null or ${t.contactEmail} is not null or ${t.contactPhone} is not null`,
    ),
    check(
      "events_source_check",
      sql`${t.organizerId} is not null or (${t.sourceLabel} is not null and btrim(${t.sourceLabel}) <> '')`,
    ),
  ],
);

export type ProgramItem = { time: string; title: string; speaker?: string; description?: string };
export const eventTranslations = pgTable(
  "event_translations",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    locale: text("locale", { enum: ["fr", "ar", "en"] }).notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    description: text("description"),
    program: jsonb("program").$type<ProgramItem[]>().notNull().default([]),
    targetAudience: text("target_audience"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("event_translations_event_locale_unique").on(t.eventId, t.locale),
    check("event_translations_locale_check", sql`${t.locale} in ('fr', 'ar', 'en')`),
    check("event_translations_title_check", sql`btrim(${t.title}) <> ''`),
    check("event_translations_program_check", sql`jsonb_typeof(${t.program}) = 'array'`),
  ],
);
export const eventDays = pgTable(
  "event_days",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    dayDate: date("day_date").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    label: text("label"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("event_days_event_date_unique").on(t.eventId, t.dayDate),
    check("event_days_date_order_check", sql`${t.endsAt} >= ${t.startsAt}`),
  ],
);
