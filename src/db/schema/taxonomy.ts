import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";

/**
 * The three reference lists (domains, event types, cities) share one shape: a stable
 * URL slug, a name in each locale, an active flag, a display position, and
 * `merged_into_id` pointing at the entry that replaced this one (its slug keeps
 * resolving there, so public URLs never break).
 */
function taxonomyTable<TName extends string>(name: TName) {
  return pgTable(
    name,
    {
      id: id(),
      slug: text("slug").notNull().unique(),
      nameFr: text("name_fr").notNull(),
      nameAr: text("name_ar").notNull(),
      nameEn: text("name_en").notNull(),
      isActive: boolean("is_active").notNull().default(true),
      wasUsed: boolean("was_used").notNull().default(false),
      isDeleted: boolean("is_deleted").notNull().default(false),
      position: integer("position").notNull().default(0),
      mergedIntoId: uuid("merged_into_id"),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (table) => [
      foreignKey({
        name: `${name}_merged_into_id_fk`,
        columns: [table.mergedIntoId],
        foreignColumns: [table.id],
      }).onDelete("restrict"),
      index(`${name}_merged_into_idx`).on(table.mergedIntoId),
      check(`${name}_slug_check`, sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
      check(
        `${name}_names_check`,
        sql`btrim(${table.nameFr}) <> '' and btrim(${table.nameAr}) <> '' and btrim(${table.nameEn}) <> ''`,
      ),
      check(`${name}_not_self_merged_check`, sql`${table.mergedIntoId} <> ${table.id}`),
    ],
  );
}

export const domains = taxonomyTable("domains");
export const eventTypes = taxonomyTable("event_types");
export const cities = taxonomyTable("cities");

export type TaxonomyTable = typeof domains | typeof eventTypes | typeof cities;
