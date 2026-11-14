import { describe, expect, it } from "vitest";
import { buildMetadata, languageAlternates } from "./metadata";
import { APP_NAME, LOCALES } from "@/lib/config";

describe("public metadata", () => {
  for (const locale of LOCALES) {
    it(`has reciprocal localized canonical URLs for ${locale}`, () => {
      const metadata = buildMetadata({
        title: "Title",
        description: "Description",
        path: "/events",
        locale,
      });
      expect(metadata.alternates?.canonical).toBe(languageAlternates("/events")[locale]);
      expect(Object.keys(metadata.alternates?.languages ?? {})).toEqual([
        "fr",
        "ar",
        "en",
        "x-default",
      ]);
      expect(languageAlternates("/events").fr).toMatch(/\/fr\/evenements$/);
      expect(metadata.openGraph).toMatchObject({ title: "Title", description: "Description" });
      expect(metadata.twitter).toMatchObject({ card: "summary_large_image" });
    });
  }
  it("keeps the composed document title within the search length budget", () => {
    const result = buildMetadata({
      title: "A".repeat(100),
      description: "D".repeat(200),
      path: "/events",
      locale: "fr",
    });
    expect(`${result.title} · ${APP_NAME}`.length).toBeLessThanOrEqual(60);
    expect(result.description?.length).toBeLessThanOrEqual(155);
  });
  it("keeps excluded pages followable", () => {
    expect(
      buildMetadata({ title: "T", description: "D", path: "/events", locale: "fr", noindex: true })
        .robots,
    ).toEqual({ index: false, follow: true });
  });
});
