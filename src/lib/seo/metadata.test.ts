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
  it("brands titles and link previews as Events.mr with the default image", () => {
    expect(APP_NAME).toBe("Events.mr");
    const result = buildMetadata({
      title: "A".repeat(100),
      description: "D",
      path: "/events",
      locale: "ar",
    });
    expect(result.title).toBe("A".repeat(60 - " · Events.mr".length));
    expect(result.openGraph).toMatchObject({ siteName: "Events.mr" });
    const [image] = [result.openGraph?.images].flat();
    expect(image).toMatchObject({ url: expect.stringMatching(/\/og-default\.jpg$/), width: 1200 });
    expect(result.twitter).toMatchObject({ images: [image] });
  });
  it("keeps excluded pages followable", () => {
    expect(
      buildMetadata({ title: "T", description: "D", path: "/events", locale: "fr", noindex: true })
        .robots,
    ).toEqual({ index: false, follow: true });
  });
});
