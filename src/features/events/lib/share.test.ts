import { describe, expect, test } from "vitest";

import { shareTargets, withShareSource } from "./share";

const URL_FR = "https://hec.example/fr/evenements/english-night";

describe("share links", () => {
  test("the shared URL is the canonical URL plus utm_source only", () => {
    expect(withShareSource(URL_FR, "whatsapp")).toBe(`${URL_FR}?utm_source=whatsapp`);
    expect(withShareSource(`${URL_FR}?utm_source=old`, "copy")).toBe(`${URL_FR}?utm_source=copy`);
  });

  test("WhatsApp: title and URL in one encoded text, Arabic and special characters kept", () => {
    const title = "ليلة الكوميديا & ضحك؟ #1";
    const arabicUrl = "https://hec.example/ar/events/ليلة-الكوميديا";
    const { whatsapp } = shareTargets(title, arabicUrl);
    const parsed = new URL(whatsapp);
    expect(parsed.origin + parsed.pathname).toBe("https://wa.me/");
    const text = parsed.searchParams.get("text") ?? "";
    expect(text).toBe(`${title}\n${withShareSource(arabicUrl, "whatsapp")}`);
    // Nothing that would end the query early stays raw.
    expect(whatsapp.split("?")[1]).not.toMatch(/[#& ]/);
    expect(whatsapp).not.toContain("ل");
  });

  test("other targets carry their own source", () => {
    const targets = shareTargets("Forum", URL_FR);
    expect(new URL(targets.telegram).searchParams.get("url")).toBe(
      withShareSource(URL_FR, "telegram"),
    );
    expect(new URL(targets.facebook).searchParams.get("u")).toBe(
      withShareSource(URL_FR, "facebook"),
    );
    expect(new URL(targets.x).searchParams.get("url")).toBe(withShareSource(URL_FR, "x"));
    expect(targets.email.startsWith("mailto:?subject=Forum&body=")).toBe(true);
    expect(decodeURIComponent(targets.email)).toContain(withShareSource(URL_FR, "email"));
  });
});
