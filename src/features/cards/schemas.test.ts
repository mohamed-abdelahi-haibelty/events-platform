import { describe, expect, test } from "vitest";

import { DEFAULT_CARD_DESIGN } from "./lib/template";
import { saveCardTemplateSchema } from "./schemas";

describe("saveCardTemplateSchema", () => {
  test("a custom design without organizer and name reports both fields at once", () => {
    const parsed = saveCardTemplateSchema.safeParse({
      id: null,
      organizerId: null,
      name: " ",
      config: DEFAULT_CARD_DESIGN,
    });
    expect(parsed.success).toBe(false);
    const paths = parsed.error?.issues.map((issue) => issue.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["name", "organizerId"]));
  });

  test("the standard design has no organizer", () => {
    expect(
      saveCardTemplateSchema.safeParse({
        id: null,
        organizerId: null,
        name: "Standard",
        config: { ...DEFAULT_CARD_DESIGN, kind: "standard", showAgencyLogo: true },
      }).success,
    ).toBe(true);
  });
});
