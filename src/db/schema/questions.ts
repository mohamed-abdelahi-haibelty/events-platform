import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { Locale } from "@/lib/config";

import { createdAt, id, updatedAt } from "./_shared";
import { events } from "./events";

/** Text per locale (the event's content language and optional translations). */
export type LocalizedText = Partial<Record<Locale, string>>;
/** A choice; answers store its id, so its label may change without touching them. */
export type QuestionOption = { id: string; label: LocalizedText };

/** `profile`: a profile field shared with consent; the others are the organizer's questions. */
export const eventQuestionKind = pgEnum("event_question_kind", [
  "profile",
  "short_text",
  "long_text",
  "single_choice",
  "multiple_choice",
]);
export const eventProfileField = pgEnum("event_profile_field", [
  "email",
  "phone",
  "city",
  "birth_date",
]);

/**
 * What an event asks its registrants, as one ordered list: the profile fields it wants
 * shared (first and last name are always shared and are not stored) and its own
 * questions. Answers reference question and option ids, which never change.
 */
export const eventQuestions = pgTable(
  "event_questions",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    kind: eventQuestionKind("kind").notNull(),
    profileField: eventProfileField("profile_field"),
    /** Per locale; the content language's text is required for a custom question. */
    label: jsonb("label").$type<LocalizedText>(),
    helpText: jsonb("help_text").$type<LocalizedText>(),
    options: jsonb("options").$type<QuestionOption[]>().notNull().default([]),
    isRequired: boolean("is_required").notNull().default(false),
    /** Hidden from new registrants, kept for the answers already given. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("event_questions_event_idx").on(t.eventId, t.position),
    uniqueIndex("event_questions_profile_unique")
      .on(t.eventId, t.profileField)
      .where(sql`${t.profileField} is not null`),
    check(
      "event_questions_profile_check",
      sql`(${t.kind} = 'profile') = (${t.profileField} is not null)`,
    ),
    check("event_questions_label_check", sql`${t.kind} = 'profile' or ${t.label} is not null`),
    check("event_questions_options_check", sql`jsonb_typeof(${t.options}) = 'array'`),
    check(
      "event_questions_profile_archive_check",
      sql`${t.kind} <> 'profile' or ${t.archivedAt} is null`,
    ),
    check("event_questions_position_check", sql`${t.position} >= 0`),
  ],
);
