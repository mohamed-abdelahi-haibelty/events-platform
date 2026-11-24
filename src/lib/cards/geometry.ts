/**
 * The A6 registration card in millimetres (105 × 148, portrait). One source for the
 * standard card, its print sheet and the image export, and for the custom-card info
 * plate. The card is drawn with 1 em = 1 mm, so these numbers are used as em.
 * x is measured from the inline start: the Arabic card mirrors by itself.
 */
export const CARD = {
  width: 105,
  height: 148,
  /** The lime top ends and the stub starts here (dashed line + two notches). */
  perforationY: 96,
  notchDiameter: 9.2,
  radius: 5,
  /** Crop marks on the print sheet: 6 mm long, 3 mm outside the corners. */
  cropMarkLength: 6,
  cropMarkOffset: 3,
} as const;

export type Zone = { x: number; y: number; w: number; h: number };

/** The card's zones (`card-01-anatomie`). They never overlap. */
export const CARD_ZONES = {
  /** Platform mascot (8.6 mm) and product name. */
  brand: { x: 6, y: 5.4, w: 42, h: 10 },
  /** Organizer pill, on the end side. */
  organizer: { x: 50, y: 5.4, w: 49, h: 10 },
  /** "Carte d'inscription" and the price pill. */
  kind: { x: 6, y: 18.2, w: 93, h: 5.4 },
  /** The event image, cropped to 93 × 37 mm. */
  cover: { x: 6, y: 26, w: 93, h: 37 },
  /** Title (8.2 mm, one line) and subtitle. */
  title: { x: 28.5, y: 65, w: 70.5, h: 13.6 },
  /** Date, time and venue mini-tiles (30 / 22 / 38 mm). */
  tiles: { x: 6, y: 80, w: 93, h: 12.5 },
  /** The box that changes with the state: QR (quiet zone included), reference, thanks. */
  stub: { x: 5, y: 101, w: 42, h: 42 },
  /** Participant label, name (two lines), person line and reference pill. */
  person: { x: 51, y: 101, w: 38, h: 34 },
  /** Lock icon and "personal, show at the door". */
  personal: { x: 51, y: 136.5, w: 38, h: 7 },
  /** The mascot, bottom end corner. */
  mascot: { x: 91, y: 128, w: 11.5, h: 14 },
} as const satisfies Record<string, Zone>;

/** Layers drawn on top of a zone on purpose. */
export const CARD_OVERLAYS = {
  /** Ink date badge overlapping the bottom of the event image. */
  dateBadge: { x: 10, y: 49, w: 15.5, h: 17.5 },
} as const satisfies Record<string, Zone>;

/** A zone as absolute-position CSS in em (1 em = 1 mm of the card). */
export function zoneStyle(zone: Zone) {
  return {
    insetInlineStart: `${zone.x}em`,
    top: `${zone.y}em`,
    width: `${zone.w}em`,
    height: `${zone.h}em`,
  };
}

/** Title size on one line: 8.2 mm, smaller for long titles, never under 4.6 mm (then …). */
export const TITLE_SIZE = { max: 8.2, min: 4.6, glyphWidth: 0.52 } as const;

/**
 * The title's font size in mm so that it fits the title zone on one line: the zone
 * width over an average display-font glyph width (0.52 em at weight 800), clamped.
 * Below the minimum the CSS ellipsis takes over.
 */
export function titleFontSize(title: string): number {
  const length = Array.from(title.trim()).length;
  const fit = CARD_ZONES.title.w / (Math.max(length, 1) * TITLE_SIZE.glyphWidth);
  return Math.round(Math.min(TITLE_SIZE.max, Math.max(TITLE_SIZE.min, fit)) * 10) / 10;
}

/** The downloaded image: A6 at 300 dpi. */
export const CARD_IMAGE = { width: 1240, height: 1748 } as const;
