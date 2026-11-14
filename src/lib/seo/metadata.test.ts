import { describe, expect, it } from "vitest";
import { buildMetadata, languageAlternates } from "./metadata";
import { LOCALES } from "@/lib/config";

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
  it("keeps excluded pages followable", () => {
    expect(
      buildMetadata({ title: "T", description: "D", path: "/events", locale: "fr", noindex: true })
        .robots,
    ).toEqual({ index: false, follow: true });
  });
});
