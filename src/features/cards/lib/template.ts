import { z } from "zod";

import {
  artworkPlateSchema,
  cardDesignSchema,
  customDesignSchema,
  type CardDesign,
} from "@/lib/cards/design";

export {
  artworkPlateSchema,
  cardDesignSchema,
  cardFieldPositions,
  customDesignSchema,
  type ArtworkPlateDesign,
  type CardDesign,
  type CustomDesign,
} from "@/lib/cards/design";

const legacyConfigSchema = z.strictObject({
  layout: z.literal("standard"),
  palette: z.literal("citron"),
  logoSlots: z.object({ platform: z.boolean(), organizer: z.boolean() }),
});

export const cardTemplateConfigSchema = z.union([
  legacyConfigSchema,
  cardDesignSchema,
  artworkPlateSchema,
]);
export type CardTemplateConfig = z.infer<typeof cardTemplateConfigSchema>;

/** The default design for a new custom draft or for editing the original standard card. */
export const DEFAULT_CARD_DESIGN = {
  version: 1,
  kind: "custom",
  showAgencyLogo: false,
  orientation: "portrait",
  colors: { background: "FFFFFF", text: "18181B", name: "18181B", accent: "0F766E" },
  artworkPublicId: null,
  logo: { position: "start", size: 48 },
  fields: {
    name: "top",
    title: "top",
    dates: "details",
    venue: "details",
    reference: "bottom",
    customLine: "hidden",
  },
  customLine: "",
  qr: { position: "end", frame: "accent", size: 144, quietZone: 4 },
} as const satisfies CardDesign;

/** Kept for existing seed rows and cards without a valid stored standard design. */
export const STANDARD_CARD_TEMPLATE = {
  name: "Standard",
  config: {
    layout: "standard",
    palette: "citron",
    logoSlots: { platform: true, organizer: true },
  },
} as const satisfies { name: string; config: CardTemplateConfig };

type CustomCandidate = {
  customCardEnabled: boolean;
  assigned: boolean;
  sameOrganizer: boolean;
  status: string | null;
  config: unknown;
};

export function resolveCardTemplate(
  standard: unknown,
  custom: CustomCandidate | null,
): CardTemplateConfig {
  if (
    custom?.customCardEnabled &&
    custom.assigned &&
    custom.sameOrganizer &&
    custom.status === "approved"
  ) {
    const parsed = customDesignSchema.safeParse(custom.config);
    if (parsed.success) return parsed.data;
  }

  const parsed = cardDesignSchema.safeParse(standard);
  if (parsed.success && parsed.data.kind === "standard") return parsed.data;
  // The original standard card always shows both logos. The legacy decoder is
  // kept for rows authored before versioned designs.
  return STANDARD_CARD_TEMPLATE.config;
}
