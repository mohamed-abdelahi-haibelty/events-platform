/**
 * SQL tables, columns, constraints and enums use snake_case; TypeScript uses camelCase.
 * Use id() for UUID v7 primary keys, createdAt() on every table and updatedAt() on
 * mutable tables. Define domain enums with pgEnum("<domain>_<state>", [values]) in
 * their owning schema file; share an enum only when its meaning is identical.
 */
import { timestamp, uuid } from "drizzle-orm/pg-core";
import { v7 } from "uuid";

// Application default: direct SQL inserts must supply their own UUID v7.
export const id = () =>
  uuid("id")
    .primaryKey()
    .$defaultFn(() => v7());
export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
// Drizzle updates this automatically; raw SQL updates must set updated_at explicitly.
export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
