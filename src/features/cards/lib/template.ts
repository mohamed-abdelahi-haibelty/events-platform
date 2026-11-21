import { z } from "zod";

import { parsePublicId } from "@/lib/cloudinary/media";
import { CARD_DESIGN } from "@/lib/config";

const legacyConfigSchema = z.strictObject({
  layout: z.literal("standard"),
  palette: z.literal("citron"),
  logoSlots: z.object({ platform: z.literal(true), organizer: z.boolean() }),
});

export const cardFieldPositions = ["top", "details", "bottom", "hidden"] as const;
const fieldPosition = z.enum(cardFieldPositions);
const hexColor = z.string().regex(/^[\da-f]{6}$/i);

const designFields = {
  version: z.literal(1),
  orientation: z.enum(["portrait", "landscape"]),
  colors: z.strictObject({
    background: hexColor,
    text: hexColor,
    name: hexColor,
    accent: hexColor,
  }),
  artworkPublicId: z
    .string()
    .refine((value) => parsePublicId(value)?.kind === "card_artwork")
    .nullable(),
  logo: z.strictObject({
    position: z.enum(["start", "center", "end"]),
    size: z.number().int().min(CARD_DESIGN.logoMin).max(CARD_DESIGN.logoMax),
  }),
  fields: z.strictObject({
    name: fieldPosition.exclude(["hidden"]),
    title: fieldPosition,
    dates: fieldPosition,
    venue: fieldPosition,
    reference: fieldPosition,
    customLine: fieldPosition,
  }),
  customLine: z.string().trim().max(CARD_DESIGN.customLineMax),
  qr: z.strictObject({
    position: z.enum(["start", "end", "bottom"]),
    frame: z.enum(["plain", "accent"]),
    size: z.number().int().min(CARD_DESIGN.qrMin).max(CARD_DESIGN.qrMax),
    // The renderer fixes the modules to black on white. The decorative frame sits
    // outside the white square, including the complete four-module quiet zone.
    quietZone: z.literal(4),
  }),
};

function luminance(color: string) {
  const linear = (offset: number) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(0) + 0.7152 * linear(2) + 0.0722 * linear(4);
}

function contrast(a: string, b: string) {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export const cardDesignSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...designFields,
      kind: z.literal("standard"),
      showAgencyLogo: z.literal(true),
    }),
    z.strictObject({
      ...designFields,
      kind: z.literal("custom"),
      showAgencyLogo: z.literal(false),
    }),
  ])
  .superRefine(({ colors }, ctx) => {
    for (const field of ["name", "text"] as const) {
      if (contrast(colors[field], colors.background) < CARD_DESIGN.minimumContrast)
        ctx.addIssue({ code: "custom", path: ["colors", field], message: "contrast" });
    }
  });

export const cardTemplateConfigSchema = z.union([legacyConfigSchema, cardDesignSchema]);
export type CardDesign = z.infer<typeof cardDesignSchema>;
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

export function templateConfigOf(value: unknown) {
  const parsed = legacyConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : STANDARD_CARD_TEMPLATE.config;
}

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
    const parsed = cardDesignSchema.safeParse(custom.config);
    if (parsed.success && parsed.data.kind === "custom") return parsed.data;
  }

  const parsed = cardDesignSchema.safeParse(standard);
  if (parsed.success && parsed.data.kind === "standard") return parsed.data;
  // The original standard card always shows both logos. The legacy decoder is
  // kept for rows authored before versioned designs.
  return STANDARD_CARD_TEMPLATE.config;
}
