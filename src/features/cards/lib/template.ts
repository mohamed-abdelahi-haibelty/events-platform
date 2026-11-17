import { z } from "zod";

import type { CardTemplateConfig } from "@/db/schema/card-templates";

export const cardTemplateConfigSchema = z.object({
  layout: z.literal("standard"),
  palette: z.literal("citron"),
  logoSlots: z.object({ platform: z.boolean(), organizer: z.boolean() }),
}) satisfies z.ZodType<CardTemplateConfig>;

/** The shared card every event uses unless it has an approved custom card. */
export const STANDARD_CARD_TEMPLATE = {
  name: "Standard",
  config: {
    layout: "standard",
    palette: "citron",
    logoSlots: { platform: true, organizer: true },
  },
} as const satisfies { name: string; config: CardTemplateConfig };

/**
 * A stored config, validated. A config this version cannot read falls back to the
 * standard card: a participant's card must always render.
 */
export function templateConfigOf(value: unknown): CardTemplateConfig {
  const parsed = cardTemplateConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : STANDARD_CARD_TEMPLATE.config;
}
