import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { PUSH_CATEGORIES } from "@/lib/push/categories";

import { user } from "./auth";
import { createdAt, id, updatedAt } from "./_shared";

/** What a notification is about; the settings switches group them (`PUSH_PREFERENCE`). */
export const notificationCategory = pgEnum("notification_category", PUSH_CATEGORIES);

/**
 * One browser (or installed app) that accepted web push for a user. Revoked, not
 * deleted, when the push service answers 404/410 or the person removes the device.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** Browser and system only ("Chrome · Android"), never the full user agent. */
    userAgentLabel: text("user_agent_label").notNull(),
    locale: text("locale").notNull(),
    timeZone: text("time_zone").notNull(),
    createdAt: createdAt(),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    failureCount: smallint("failure_count").notNull().default(0),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    index("push_subscriptions_user_active_idx")
      .on(table.userId)
      .where(sql`${table.revokedAt} is null`),
    check("push_subscriptions_locale_check", sql`${table.locale} in ('fr', 'ar', 'en')`),
  ],
);

/** Absent row = defaults. One switch per settings group, quiet hours and prompt history. */
export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Event day and the day before. */
    eventDay: boolean("event_day").notNull().default(true),
    /** Changes of date, time or venue, and cancellations. */
    eventUpdates: boolean("event_updates").notNull().default(true),
    cardUpdated: boolean("card_updated").notNull().default(true),
    forYou: boolean("for_you").notNull().default(false),
    orgAccountEvents: boolean("org_account_events").notNull().default(true),
    orgCapacity: boolean("org_capacity").notNull().default(true),
    orgDailyRegistrations: boolean("org_daily_registrations").notNull().default(false),
    orgActions: boolean("org_actions").notNull().default(true),
    eventDayScanner: boolean("event_day_scanner").notNull().default(true),
    scanInvite: boolean("scan_invite").notNull().default(true),
    adminQueue: boolean("admin_queue").notNull().default(true),
    quietStart: time("quiet_start").notNull().default("22:00"),
    quietEnd: time("quiet_end").notNull().default("08:00"),
    pushPromptDismissedAt: timestamp("push_prompt_dismissed_at", { withTimezone: true }),
    pushPromptDismissCount: smallint("push_prompt_dismiss_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "notification_preferences_dismiss_count_check",
      sql`${table.pushPromptDismissCount} >= 0`,
    ),
  ],
);

/**
 * The in-app list behind the bell: every notification, pushed or not. Already in the
 * reader's language. One row per user and purpose (`dedupe_key`); purged after 30 days.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    category: notificationCategory("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** A same-origin path (`/fr/cartes/…`), never an external address. */
    url: text("url").notNull(),
    /** One per event: a newer notification replaces the older one on the device. */
    tag: text("tag").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("notifications_user_dedupe_idx").on(table.userId, table.dedupeKey),
    index("notifications_user_created_idx").on(table.userId, table.createdAt.desc(), table.id),
    index("notifications_unread_idx")
      .on(table.userId)
      .where(sql`${table.readAt} is null`),
    index("notifications_created_idx").on(table.createdAt),
    check("notifications_url_check", sql`${table.url} like '/%' and ${table.url} not like '//%'`),
  ],
);

/** `queued` until sent to the devices; `skipped` by the sending rules; `failed` after retries. */
export const pushStatus = pgEnum("push_status", ["queued", "sent", "skipped", "failed"]);

/**
 * Web push waiting to be sent: one row per user and notification, sent to every active
 * device of the user. A sibling of `email_outbox` (no address, no email budget, a
 * fan-out per device), drained by the same daily job and `kickOutbox()`.
 */
export const pushOutbox = pgTable(
  "push_outbox",
  {
    id: id(),
    notificationId: uuid("notification_id")
      .notNull()
      .unique()
      .references(() => notifications.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    category: notificationCategory("category").notNull(),
    priority: smallint("priority").notNull(),
    /** Up to two buttons: `[{ action, title, url }]`. */
    actions: jsonb("actions").notNull().default([]),
    /** A same-day cancellation is sent even during quiet hours. */
    bypassQuietHours: boolean("bypass_quiet_hours").notNull().default(false),
    status: pushStatus("status").notNull().default("queued"),
    attempts: smallint("attempts").notNull().default(0),
    sendAfter: timestamp("send_after", { withTimezone: true }).notNull().defaultNow(),
    /** Not worth sending after this (the event started); skipped instead. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** A short reason code, never content. */
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("push_outbox_due_idx")
      .on(table.priority, table.sendAfter)
      .where(sql`${table.status} = 'queued'`),
    index("push_outbox_user_sent_idx")
      .on(table.userId, table.sentAt)
      .where(sql`${table.status} = 'sent'`),
    index("push_outbox_finished_idx")
      .on(table.updatedAt)
      .where(sql`${table.status} <> 'queued'`),
    check("push_outbox_priority_check", sql`${table.priority} between 1 and 9`),
    check("push_outbox_attempts_check", sql`${table.attempts} >= 0`),
  ],
);
