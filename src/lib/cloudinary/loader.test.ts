import { beforeEach, describe, expect, test, vi } from "vitest";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "demo");
});

import cloudinaryLoader from "./loader";
import { deliveryChain, NAMED_TRANSFORMATIONS, VARIANT_FAMILIES, IMAGE_WIDTHS } from "./variants";

const cover = "cover:prod/event_cover/abc123";
const allowedUrl =
  /^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/t_([a-z_]+)\/f_auto\/prod\/event_cover\/abc123$/;

describe("cloudinary loader", () => {
  test("maps every requested width to a listed variant, never an arbitrary one", () => {
    for (let width = 1; width <= 4000; width += 7) {
      const match = allowedUrl.exec(cloudinaryLoader({ src: cover, width }));
      expect(match?.[1]).toBeDefined();
      expect(VARIANT_FAMILIES.cover.map((v) => v.name)).toContain(match?.[1]);
    }
  });

  test.each([
    [96, "cover_card"],
    [400, "cover_card"],
    [401, "cover_page"],
    [800, "cover_page"],
    [1200, "cover_wide"],
    [3840, "cover_wide"],
  ])("cover width %i → %s", (width, name) => {
    expect(cloudinaryLoader({ src: cover, width })).toContain(`/t_${name}/f_auto/`);
  });

  test.each([
    [96, "logo_small"],
    [256, "logo_card"],
    [1200, "logo_card"],
  ])("logo width %i → %s", (width, name) => {
    expect(cloudinaryLoader({ src: "logo:dev/organizer_logo/x-1", width })).toBe(
      `https://res.cloudinary.com/demo/image/upload/t_${name}/f_auto/dev/organizer_logo/x-1`,
    );
  });

  test("ignores the requested quality: quality is automatic in the named transformation", () => {
    expect(cloudinaryLoader({ src: cover, width: 400, quality: 10 })).toBe(
      cloudinaryLoader({ src: cover, width: 400 }),
    );
  });

  test.each([
    "prod/event_cover/abc",
    "/og-default.jpg",
    "https://example.com/x.jpg",
    "cover:prod/event_cover/abc/w_2000",
    "cover:prod/event_cover/a,b",
    "cover:prod/organizer_logo/abc",
    "logo:prod/event_cover/abc",
    "cover:staging/event_cover/abc",
    "cover:prod/private_document/abc",
    "poster:prod/event_cover/abc",
  ])("refuses %s", (src) => {
    expect(() => cloudinaryLoader({ src, width: 400 })).toThrow();
  });

  test("next/image widths are exactly the variant widths", () => {
    const familyWidths = Object.values(VARIANT_FAMILIES).flatMap((f) => f.map((v) => v.width));
    expect(
      [...IMAGE_WIDTHS.imageSizes, ...IMAGE_WIDTHS.deviceSizes].toSorted((a, b) => a - b),
    ).toEqual([...new Set(familyWidths)].toSorted((a, b) => a - b));
    expect(Math.max(...IMAGE_WIDTHS.imageSizes)).toBeLessThan(
      Math.min(...IMAGE_WIDTHS.deviceSizes),
    );
  });

  test("every variant has automatic quality and a per-browser format, or a fixed JPEG for sharing", () => {
    for (const [name, definition] of Object.entries(NAMED_TRANSFORMATIONS)) {
      const chain = deliveryChain(name as keyof typeof NAMED_TRANSFORMATIONS);
      if (name === "og_image") {
        expect(definition).toMatch(/\/f_jpg,q_auto/);
        expect(chain).toBe("t_og_image");
      } else {
        expect(definition).toMatch(/\/q_auto/);
        expect(definition).not.toMatch(/f_/);
        expect(chain).toBe(`t_${name}/f_auto`);
      }
    }
  });
});
