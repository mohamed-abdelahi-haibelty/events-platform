import { describe, expect, test } from "vitest";

import {
  CARD,
  CARD_IMAGE,
  CARD_OVERLAYS,
  CARD_ZONES,
  TITLE_SIZE,
  titleFontSize,
  type Zone,
  zoneStyle,
} from "./geometry";

const entries = Object.entries(CARD_ZONES) as [string, Zone][];

function overlaps(a: Zone, b: Zone): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe("card geometry", () => {
  test("the card is A6 portrait with the perforation at 96 mm", () => {
    expect(CARD).toMatchObject({ width: 105, height: 148, perforationY: 96 });
  });

  test("every zone fits inside the card", () => {
    for (const [name, zone] of [...entries, ...Object.entries(CARD_OVERLAYS)]) {
      expect(zone.x, name).toBeGreaterThanOrEqual(0);
      expect(zone.y, name).toBeGreaterThanOrEqual(0);
      expect(zone.x + zone.w, name).toBeLessThanOrEqual(CARD.width);
      expect(zone.y + zone.h, name).toBeLessThanOrEqual(CARD.height);
    }
  });

  test("no two zones overlap", () => {
    for (const [i, [nameA, a]] of entries.entries())
      for (const [nameB, b] of entries.slice(i + 1))
        expect(overlaps(a, b), `${nameA} / ${nameB}`).toBe(false);
  });

  test("zones stay on their side of the perforation", () => {
    const { perforationY } = CARD;
    for (const name of ["brand", "organizer", "kind", "cover", "title", "tiles"] as const)
      expect(CARD_ZONES[name].y + CARD_ZONES[name].h, name).toBeLessThanOrEqual(perforationY);
    for (const name of ["stub", "person", "personal", "mascot"] as const)
      expect(CARD_ZONES[name].y, name).toBeGreaterThanOrEqual(perforationY);
  });

  test("the date badge only overlaps the event image", () => {
    const badge = CARD_OVERLAYS.dateBadge;
    const touched = entries.filter(([, zone]) => overlaps(zone, badge)).map(([name]) => name);
    expect(touched).toEqual(["cover"]);
  });

  test("the QR box is 42 × 42 mm", () => {
    expect(CARD_ZONES.stub).toMatchObject({ w: 42, h: 42 });
  });

  test("zones are placed in em with logical properties (1 em = 1 mm)", () => {
    expect(zoneStyle(CARD_ZONES.cover)).toEqual({
      insetInlineStart: "6em",
      top: "26em",
      width: "93em",
      height: "37em",
    });
  });

  test("a short title keeps 8.2 mm; a long one shrinks to fit, never under the minimum", () => {
    expect(titleFontSize("English Night")).toBe(TITLE_SIZE.max);
    const long = titleFontSize("Forum national des études supérieures");
    expect(long).toBeLessThan(TITLE_SIZE.max);
    expect(long).toBeGreaterThanOrEqual(TITLE_SIZE.min);
    expect(titleFontSize("x".repeat(200))).toBe(TITLE_SIZE.min);
  });

  test("the image is A6 at 300 dpi", () => {
    const dotsPerMm = 300 / 25.4;
    expect(CARD_IMAGE.width).toBe(Math.round(CARD.width * dotsPerMm));
    expect(CARD_IMAGE.height).toBe(Math.round(CARD.height * dotsPerMm));
  });
});
