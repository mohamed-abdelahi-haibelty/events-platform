import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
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

export const registrationStatus = pgEnum("registration_status", ["confirmed", "cancelled"]);
export const registrationSource = pgEnum("registration_source", ["online", "walk_in"]);

/**
 * What the organizer sees of a registrant, frozen at registration: the names always,
 * then the profile fields the consent screen listed (`city` is the city id). Profile
 * edits never change it.
 */
export type SharedProfile = {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  city?: string;
  birth_date?: string;
};

/** Answers keyed by question id; choices are option ids. */
export type RegistrationAnswers = Record<string, string | string[]>;

/**
 * One person's place at an event. A user has at most one confirmed registration per
 * event (partial unique index); a cancelled one stays as history and a new
 * registration gets new tokens. `card_token` opens the card; it dies with the status.
 */
export const registrations = pgTable(
  "registrations",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    /** Null only for a walk-in without an account. */
    userId: text("user_id").references(() => user.id, { onDelete: "restrict" }),
    status: registrationStatus("status").notNull().default("confirmed"),
    source: registrationSource("source").notNull().default("online"),
    sharedProfile: jsonb("shared_profile").$type<SharedProfile>().notNull(),
    answers: jsonb("answers").$type<RegistrationAnswers>().notNull().default({}),
    consentPolicyVersion: text("consent_policy_version"),
    consentedAt: timestamp("consented_at", { withTimezone: true }),
    cardToken: text("card_token").notNull().unique(),
    qrNonce: text("qr_nonce").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** The registrant online; the staff member for a walk-in. */
    createdBy: text("created_by").references(() => user.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt()
      .default(sql`clock_timestamp()`)
      .$onUpdate(() => sql`clock_timestamp()`),
  },
  (t) => [
    uniqueIndex("registrations_event_user_confirmed_unique")
      .on(t.eventId, t.userId)
      .where(sql`${t.status} = 'confirmed' and ${t.userId} is not null`),
    index("registrations_event_status_idx").on(t.eventId, t.status),
    // The organizer's registrant list and exports: keyset on registration time within an event.
    index("registrations_event_created_idx").on(t.eventId, t.createdAt, t.id),
    index("registrations_user_created_idx").on(t.userId, t.createdAt),
    // Admin overview: registrations made in a period.
    index("registrations_created_idx").on(t.createdAt),
    index("registrations_created_by_idx").on(t.createdBy),
    // Name and phone search within an event's registrant list (trigram, any substring).
    index("registrations_search_idx").using(
      "gin",
      sql`lower(coalesce(${t.sharedProfile} ->> 'first_name', '') || ' ' || coalesce(${t.sharedProfile} ->> 'last_name', '') || ' ' || coalesce(${t.sharedProfile} ->> 'phone', '')) gin_trgm_ops`,
    ),
    check(
      "registrations_online_check",
      sql`${t.source} <> 'online' or (${t.userId} is not null and ${t.consentPolicyVersion} is not null and ${t.consentedAt} is not null)`,
    ),
    check(
      "registrations_cancelled_check",
      sql`(${t.status} = 'cancelled') = (${t.cancelledAt} is not null)`,
    ),
    check(
      "registrations_json_check",
      sql`jsonb_typeof(${t.sharedProfile}) = 'object' and jsonb_typeof(${t.answers}) = 'object'`,
    ),
    check(
      "registrations_token_check",
      sql`btrim(${t.cardToken}) <> '' and btrim(${t.qrNonce}) <> ''`,
    ),
  ],
);
