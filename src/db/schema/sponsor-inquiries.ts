import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";
import { events } from "./events";

export const sponsorInquiryStatus = pgEnum("sponsor_inquiry_status", [
  "new",
  "read",
  "replied",
  "archived",
]);

/**
 * A sponsor's message to the organizer of an event seeking sponsors. Sponsor-provided
 * data only: no link to an account, a registration or a participant. Deleted by the
 * daily cron 12 months after the event ends.
 */
export const sponsorInquiries = pgTable(
  "sponsor_inquiries",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    company: text("company").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    message: text("message").notNull(),
    status: sponsorInquiryStatus("status").notNull().default("new"),
    /** The sponsor's language, for the acknowledgement. */
    locale: text("locale").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The inbox (newest first, keyset) and the "new" badge.
    index("sponsor_inquiries_event_created_idx").on(t.eventId, t.createdAt, t.id),
    index("sponsor_inquiries_event_new_idx")
      .on(t.eventId)
      .where(sql`${t.status} = 'new'`),
    check("sponsor_inquiries_name_check", sql`char_length(${t.name}) between 1 and 120`),
    check("sponsor_inquiries_company_check", sql`char_length(${t.company}) between 1 and 160`),
    check("sponsor_inquiries_email_check", sql`char_length(${t.email}) between 3 and 254`),
    check("sponsor_inquiries_message_check", sql`char_length(${t.message}) between 20 and 2000`),
    check("sponsor_inquiries_locale_check", sql`${t.locale} in ('fr', 'ar', 'en')`),
  ],
);
