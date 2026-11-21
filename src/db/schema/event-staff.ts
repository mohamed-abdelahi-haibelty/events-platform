import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAt, id } from "./_shared";
import { user } from "./auth";
import { events } from "./events";

export const eventStaff = pgTable(
  "event_staff",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["scan_agent"] })
      .notNull()
      .default("scan_agent"),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("event_staff_active_email_unique")
      .on(t.eventId, t.email)
      .where(sql`${t.revokedAt} is null`),
    uniqueIndex("event_staff_active_user_unique")
      .on(t.eventId, t.userId)
      .where(sql`${t.revokedAt} is null`),
    index("event_staff_user_idx").on(t.userId),
  ],
);
