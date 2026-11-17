import { sql } from "drizzle-orm";
import { check, index, jsonb, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_shared";
import { user } from "./auth";
import { organizers } from "./organizers";

export const cardTemplateKind = pgEnum("card_template_kind", ["standard", "custom"]);
export const cardTemplateStatus = pgEnum("card_template_status", ["draft", "approved"]);

/**
 * How a card is drawn. The standard template fixes the layout (citron top, white stub)
 * and declares its logo slots; custom templates extend this with artwork and colours.
 * Validated by `cardTemplateConfigSchema` (`src/features/cards/lib/template.ts`).
 */
export type CardTemplateConfig = {
  layout: "standard";
  palette: "citron";
  logoSlots: { platform: boolean; organizer: boolean };
};

/**
 * Card designs. Exactly one `standard` template (no organizer) serves every event
 * without its own; `custom` templates belong to one organizer and are approved by an
 * administrator before use.
 */
export const cardTemplates = pgTable(
  "card_templates",
  {
    id: id(),
    kind: cardTemplateKind("kind").notNull(),
    organizerId: uuid("organizer_id").references(() => organizers.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    config: jsonb("config").$type<CardTemplateConfig>().notNull(),
    status: cardTemplateStatus("status").notNull().default("draft"),
    approvedBy: text("approved_by").references(() => user.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("card_templates_one_standard_unique")
      .on(t.kind)
      .where(sql`${t.kind} = 'standard'`),
    index("card_templates_organizer_idx").on(t.organizerId),
    index("card_templates_approved_by_idx").on(t.approvedBy),
    check("card_templates_owner_check", sql`(${t.kind} = 'standard') = (${t.organizerId} is null)`),
    // The standard template ships approved; a custom one needs an administrator.
    check(
      "card_templates_approval_check",
      sql`${t.kind} = 'standard' or ${t.status} <> 'approved' or ${t.approvedBy} is not null`,
    ),
    check("card_templates_name_check", sql`btrim(${t.name}) <> ''`),
    check("card_templates_config_check", sql`jsonb_typeof(${t.config}) = 'object'`),
  ],
);
