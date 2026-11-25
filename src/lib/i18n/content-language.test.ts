import { describe, expect, it } from "vitest";
import { contentProps } from "./content-language";

describe("contentProps", () => {
  it("marks content with its language and that language's direction", () => {
    expect(contentProps("fr", "font-bold")).toMatchObject({ lang: "fr", dir: "ltr" });
    expect(contentProps("ar")).toMatchObject({ lang: "ar", dir: "rtl" });
  });

  it("adds the Arabic font only to Arabic content", () => {
    expect(contentProps("ar").className).toContain("font-arabic-test");
    expect(contentProps("fr").className).not.toContain("font-arabic-test");
  });

  it("leaves content of unknown language unmarked but keeps its classes", () => {
    const props = contentProps(undefined, "truncate");
    expect(props).not.toHaveProperty("lang");
    expect(props.className).toBe("content-text truncate");
  });
});
