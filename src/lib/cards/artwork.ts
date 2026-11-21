import { CARD_ARTWORK } from "../config";
import { CARD } from "./geometry";

export type Orientation = "portrait" | "landscape";

/** A6 at 300 dpi: with the 3 mm bleed (the template) and without (accepted with a warning). */
export const ARTWORK_SIZES = {
  bleed: { portrait: [1311, 1819], landscape: [1819, 1311] },
  trim: { portrait: [1240, 1748], landscape: [1748, 1240] },
} as const;

export function artworkPixelSize(orientation: Orientation, bleed: boolean) {
  return ARTWORK_SIZES[bleed ? "bleed" : "trim"][orientation];
}

/** The info plate on the trimmed card, in mm from the trim. */
export const PLATE = {
  safeZone: 5,
  bleed: 3,
  pxPerMm: 300 / 25.4,
  portrait: { x: 5, y: 96, w: 95, h: 47 },
  landscape: { x: 96, y: 5, w: 47, h: 95 },
} as const;

export function plateRect(orientation: Orientation) {
  return PLATE[orientation];
}

/** The plate in the bleed artwork file, in pixels (the published template guides). */
export function plateRectPx(orientation: Orientation) {
  const { x, y, w, h } = PLATE[orientation];
  const px = (mm: number) => Math.round((mm + PLATE.bleed) * PLATE.pxPerMm);
  return { x1: px(x), x2: px(x + w), y1: px(y), y2: px(y + h) };
}

/** The A6 card's size in mm for an orientation. */
export function cardSizeMm(orientation: Orientation) {
  return orientation === "portrait"
    ? { w: CARD.width, h: CARD.height }
    : { w: CARD.height, h: CARD.width };
}

export type ArtworkError = "wrong_type" | "too_large" | "wrong_size";
export type ArtworkWarning = "no_bleed";

/**
 * Pure check of an artwork file against the template. Runs in the browser before the
 * upload and again on the server from Cloudinary's metadata.
 */
export function checkCardArtwork(file: {
  format: string;
  bytes: number;
  width: number;
  height: number;
}) {
  const errors: ArtworkError[] = [];
  const warnings: ArtworkWarning[] = [];
  const format = file.format.toLowerCase() === "jpeg" ? "jpg" : file.format.toLowerCase();
  if (!(CARD_ARTWORK.formats as readonly string[]).includes(format)) errors.push("wrong_type");
  if (file.bytes > CARD_ARTWORK.maxBytes) errors.push("too_large");
  const orientation: Orientation = file.width <= file.height ? "portrait" : "landscape";
  let bleed = true;
  const matches = (kind: "bleed" | "trim") =>
    ARTWORK_SIZES[kind][orientation][0] === file.width &&
    ARTWORK_SIZES[kind][orientation][1] === file.height;
  if (matches("bleed")) bleed = true;
  else if (matches("trim")) {
    bleed = false;
    warnings.push("no_bleed");
  } else errors.push("wrong_size");
  return { errors, warnings, orientation, bleed };
}
