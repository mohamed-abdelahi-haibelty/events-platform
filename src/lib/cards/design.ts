import { z } from "zod";

import { parsePublicId } from "@/lib/cloudinary/media";
import { CARD_ARTWORK, CARD_DESIGN } from "@/lib/config";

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

export function contrast(a: string, b: string) {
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

export type CardDesign = z.infer<typeof cardDesignSchema>;
export type CardColors = CardDesign["colors"];

/**
 * Version 2: the organizer's own artwork around a fixed info plate (QR, name, date,
 * reference). The plate is always in the same place; only its style changes. The QR is
 * always dark on white and the agency logo never shows.
 */
export const artworkPlateSchema = z
  .strictObject({
    version: z.literal(2),
    layout: z.literal("artwork_plate"),
    kind: z.literal("custom"),
    showAgencyLogo: z.literal(false),
    orientation: z.enum(["portrait", "landscape"]),
    artworkPublicId: z.string().refine((value) => parsePublicId(value)?.kind === "card_artwork"),
    plate: z.strictObject({
      style: z.enum(["white", "ink", "accent"]),
      accent: hexColor.optional(),
    }),
    fields: z.strictObject({
      dateTime: z.boolean(),
      freeLine: z.string().trim().min(1).max(CARD_ARTWORK.freeLineMax).optional(),
    }),
    qrSizeMm: z.number().int().min(CARD_ARTWORK.qrMinMm).max(CARD_ARTWORK.qrMaxMm),
  })
  .superRefine(({ plate }, ctx) => {
    if ((plate.style === "accent") !== (plate.accent !== undefined))
      ctx.addIssue({ code: "custom", path: ["plate", "accent"], message: "accent" });
    if (plate.accent && contrast(plate.accent, CARD_ARTWORK.ink) < CARD_DESIGN.minimumContrast)
      ctx.addIssue({ code: "custom", path: ["plate", "accent"], message: "contrast" });
  });

export type ArtworkPlateDesign = z.infer<typeof artworkPlateSchema>;

/** Any custom design an organizer's event can use. */
export const customDesignSchema = z.union([
  cardDesignSchema.refine((design) => design.kind === "custom"),
  artworkPlateSchema,
]);
export type CustomDesign = z.infer<typeof customDesignSchema>;
