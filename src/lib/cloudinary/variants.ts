/**
 * The fixed list of delivery variants. Strict transformations are on in Cloudinary, so
 * these named transformations are the only images it will generate. Changing one means
 * re-running `pnpm cloudinary:setup`. Browser-safe.
 *
 * Format is chosen per browser by `f_auto` in the URL (`t_<name>/f_auto`): inside a
 * named transformation the CDN would not vary on the browser and always sends JPEG.
 */
export const NAMED_TRANSFORMATIONS = {
  cover_card: "c_fill,ar_16:9,g_auto,w_400/q_auto",
  cover_page: "c_fill,ar_16:9,g_auto,w_800/q_auto",
  cover_wide: "c_fill,ar_16:9,g_auto,w_1200/q_auto",
  /** Tiny low-quality placeholder shown under a cover while it loads. */
  cover_lqip: "c_fill,ar_16:9,g_auto,w_24/q_auto:low",
  logo_small: "c_fit,w_96,h_96/q_auto",
  logo_card: "c_fit,w_256,h_256/q_auto",
  /**
   * Organizer card artwork (the documented exception to the browser resize): the
   * screen copy for card pages, My cards and email; the full-size copy for printing.
   * Transparency is flattened on white.
   */
  card_art_screen: "b_white/c_scale,w_840/q_auto",
  card_art_print: "b_white/q_auto:best",
  /** Link previews: WhatsApp and others want a JPEG under 300 kB. */
  og_image: "c_fill,w_1200,h_630,g_auto/f_jpg,q_auto:eco",
} as const;
export type NamedTransformation = keyof typeof NAMED_TRANSFORMATIONS;

/** The exact transformation path of each variant in a delivery URL (allowed under strict mode). */
export function deliveryChain(name: NamedTransformation) {
  return name === "og_image" ? `t_${name}` : `t_${name}/f_auto`;
}

type Variant = { width: number; name: NamedTransformation };

const COVER_VARIANTS = [
  { width: 400, name: "cover_card" },
  { width: 800, name: "cover_page" },
  { width: 1200, name: "cover_wide" },
] as const;

/** Width-selectable variants per family, ascending. */
export const VARIANT_FAMILIES = {
  cover: COVER_VARIANTS,
  artwork: COVER_VARIANTS,
  logo: [
    { width: 96, name: "logo_small" },
    { width: 256, name: "logo_card" },
  ],
  /** One screen width only: a 2× phone or desktop card never needs more than 840 px. */
  plate: [{ width: 840, name: "card_art_screen" }],
} as const satisfies Record<string, readonly Variant[]>;
export type VariantFamily = keyof typeof VARIANT_FAMILIES;

/** Kind of upload each family displays. */
export const FAMILY_KIND = {
  cover: "event_cover",
  logo: "organizer_logo",
  artwork: "card_artwork",
  plate: "card_artwork",
} as const;

/** `next.config.ts` image widths: the only widths next/image will ever request. */
export const IMAGE_WIDTHS = {
  imageSizes: [96, 256, 400],
  deviceSizes: [800, 840, 1200],
} as const;

/** The smallest listed variant at least as wide as requested, else the largest. */
export function variantFor(family: VariantFamily, width: number): NamedTransformation {
  const variants: readonly Variant[] = VARIANT_FAMILIES[family];
  const chosen = variants.find((variant) => variant.width >= width) ?? variants.at(-1);
  if (!chosen) throw new Error(`No variants for ${family}`);
  return chosen.name;
}
