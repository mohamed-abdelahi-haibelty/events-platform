import { pgTable, text } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";

export const appMeta = pgTable("app_meta", {
  id: id(),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
