import { describe, expect, test } from "vitest";

import {
  ARTWORK_SIZES,
  artworkPixelSize,
  checkCardArtwork,
  PLATE,
  plateRect,
  plateRectPx,
} from "./artwork";
import { CARD } from "./geometry";

const ok = { format: "png", bytes: 900_000 };

describe("checkCardArtwork", () => {
  test.each([
    ["portrait", 1311, 1819],
    ["landscape", 1819, 1311],
  ])("accepts the %s template size", (_name, width, height) => {
    expect(checkCardArtwork({ ...ok, width, height })).toEqual({
      errors: [],
      warnings: [],
      orientation: width < height ? "portrait" : "landscape",
      bleed: true,
    });
  });

  test("accepts the no-bleed size with a warning", () => {
    const result = checkCardArtwork({ ...ok, width: 1240, height: 1748 });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual(["no_bleed"]);
    expect(result.bleed).toBe(false);
  });

  test("refuses a wrong ratio and size", () => {
    expect(checkCardArtwork({ ...ok, width: 1080, height: 1350 }).errors).toEqual(["wrong_size"]);
  });

  test("refuses a file over 5 MB", () => {
    expect(
      checkCardArtwork({ ...ok, bytes: 6 * 1024 * 1024, width: 1311, height: 1819 }).errors,
    ).toEqual(["too_large"]);
  });

  test("refuses a GIF", () => {
    expect(
      checkCardArtwork({ format: "gif", bytes: 10, width: 1311, height: 1819 }).errors,
    ).toEqual(["wrong_type"]);
  });

  test("reports every error at once", () => {
    expect(
      checkCardArtwork({ format: "gif", bytes: 6 * 1024 * 1024, width: 10, height: 10 }).errors,
    ).toEqual(["wrong_type", "too_large", "wrong_size"]);
  });

  test("accepts jpeg spelled jpg or jpeg", () => {
    expect(
      checkCardArtwork({ format: "jpeg", bytes: 10, width: 1311, height: 1819 }).errors,
    ).toEqual([]);
  });
});

describe("info plate geometry", () => {
  test.each(["portrait", "landscape"] as const)("%s plate stays inside the 5 mm safe zone", (o) => {
    const rect = plateRect(o);
    const safe = PLATE.safeZone;
    expect(rect.x).toBeGreaterThanOrEqual(safe);
    expect(rect.y).toBeGreaterThanOrEqual(safe);
    const [w, h] = o === "portrait" ? [CARD.width, CARD.height] : [CARD.height, CARD.width];
    expect(rect.x + rect.w).toBeLessThanOrEqual(w - safe);
    expect(rect.y + rect.h).toBeLessThanOrEqual(h - safe);
  });

  test("matches the published file pixels", () => {
    expect(plateRectPx("portrait")).toEqual({ x1: 94, x2: 1217, y1: 1169, y2: 1724 });
    expect(plateRectPx("landscape")).toEqual({ x1: 1169, x2: 1724, y1: 94, y2: 1217 });
  });

  test("the QR fits the plate with its margins", () => {
    expect(PLATE.portrait).toMatchObject({ x: 5, y: 96, w: 95, h: 47 });
    expect(PLATE.landscape).toMatchObject({ x: 96, y: 5, w: 47, h: 95 });
    expect(47 - 40).toBeGreaterThanOrEqual(2 * 3);
  });

  test("pixel sizes", () => {
    expect(ARTWORK_SIZES.bleed).toEqual({ portrait: [1311, 1819], landscape: [1819, 1311] });
    expect(artworkPixelSize("portrait", true)).toEqual([1311, 1819]);
  });
});
