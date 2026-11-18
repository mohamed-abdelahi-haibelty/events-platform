import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";

/** `queued` until sent; `failed` after a refusal or the last retry; `suppressed` in preview. */
export const emailStatus = pgEnum("email_status", ["queued", "sent", "failed", "suppressed"]);

/**
 * Every email except verification codes. Rows are claimed by moving `send_after` into
 * the future (a lease), so concurrent drains never send the same row twice.
 */
export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: id(),
    toAddress: text("to_address").notNull(),
    template: text("template").notNull(),
    payload: jsonb("payload").notNull(),
    locale: text("locale").notNull(),
    priority: smallint("priority").notNull(),
    status: emailStatus("status").notNull().default("queued"),
    attempts: smallint("attempts").notNull().default(0),
    sendAfter: timestamp("send_after", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** One email per purpose: a second enqueue with the same key is ignored. */
    dedupeKey: text("dedupe_key").notNull().unique(),
    /** A short reason code (`timeout`, `http_503_service_unavailable`), never content. */
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("email_outbox_due_idx")
      .on(table.priority, table.sendAfter)
      .where(sql`${table.status} = 'queued'`),
    index("email_outbox_queued_created_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'queued'`),
    index("email_outbox_finished_idx")
      .on(table.updatedAt)
      .where(sql`${table.status} <> 'queued'`),
    check("email_outbox_locale_check", sql`${table.locale} in ('fr', 'ar', 'en')`),
    check("email_outbox_priority_check", sql`${table.priority} between 1 and 9`),
    check("email_outbox_attempts_check", sql`${table.attempts} >= 0`),
  ],
);

/** Emails accepted by the provider per UTC day (Resend's quota resets at midnight UTC). */
export const emailDailyUsage = pgTable(
  "email_daily_usage",
  {
    day: date("day", { mode: "string" }).primaryKey(),
    sentCount: integer("sent_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [check("email_daily_usage_sent_count_check", sql`${table.sentCount} >= 0`)],
);

/**
 * Signed one-click links in emails (the reminder "turn off" link) that were used: a link
 * works once. Kept until the link expires, then purged by the daily job.
 */
export const emailLinkUses = pgTable(
  "email_link_uses",
  {
    nonce: text("nonce").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("email_link_uses_expires_idx").on(table.expiresAt)],
);
