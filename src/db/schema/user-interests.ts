import { index, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { domains } from "./taxonomy";
import { createdAt, updatedAt } from "./_shared";

export const userInterests = pgTable(
  "user_interests",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    domainId: uuid("domain_id")
      .notNull()
      .references(() => domains.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.domainId] }),
    index("user_interests_domain_idx").on(table.domainId),
  ],
);
