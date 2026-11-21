import { sql } from "drizzle-orm";
import { index, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

import { events } from "./events";

/** One durable resend request per event. The cursor survives outbox retention. */
export const cardTemplateResends = pgTable(
  "card_template_resends",
  {
    eventId: uuid("event_id")
      .primaryKey()
      .references(() => events.id, { onDelete: "restrict" }),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    cursor: uuid("cursor"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("card_template_resends_pending_idx")
      .on(t.requestedAt, t.eventId)
      .where(sql`${t.completedAt} is null`),
  ],
);
