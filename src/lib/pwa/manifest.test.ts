import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PWA } from "../config";
import { buildManifest, MANIFEST_ICONS, MANIFEST_SCREENSHOTS } from "./manifest";

const manifest = buildManifest({
  description: "Description",
  screenshotNarrow: "Phone",
  screenshotWide: "Computer",
  shortcutRegistrations: "My registrations",
  shortcutScan: "Scanner",
});

/** Width and height from a PNG's IHDR chunk. */
function pngSize(publicPath: string): string {
  const file = readFileSync(`public${publicPath}`);
  expect(file.subarray(1, 4).toString()).toBe("PNG");
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
}

describe("buildManifest", () => {
  it("declares every field the install criteria and richer install dialogs read", () => {
    expect(manifest).toMatchObject({
      id: "/",
      name: "Events.mr",
      short_name: "Events.mr",
      description: "Description",
      lang: "fr",
      dir: "ltr",
      start_url: "/launch?source=pwa",
      scope: "/",
      display: "standalone",
    });
    expect(manifest.start_url?.startsWith(manifest.scope ?? "")).toBe(true);
  });

  it("uses the design system canvas colour for the theme and splash screen", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const token = /--background:\s*(#[\da-f]{6})/i.exec(css)?.[1];
    expect(token).toBeDefined();
    expect(manifest.theme_color).toBe(token);
    expect(manifest.background_color).toBe(token);
    expect(PWA.themeColor).toBe(token);
  });

  it("lists 192, 512, maskable and monochrome icons that exist at their declared size", () => {
    expect(MANIFEST_ICONS.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "192x192 maskable",
      "512x512 maskable",
      "512x512 monochrome",
    ]);
    for (const icon of MANIFEST_ICONS) expect(pngSize(icon.src)).toBe(icon.sizes);
  });

  it("offers narrow and wide screenshots that exist at their declared size", () => {
    expect(manifest.screenshots?.map((shot) => [shot.form_factor, shot.label])).toEqual([
      ["narrow", "Phone"],
      ["wide", "Computer"],
    ]);
    for (const shot of MANIFEST_SCREENSHOTS) expect(pngSize(shot.src)).toBe(shot.sizes);
  });

  it("adds the My registrations and Scan shortcuts inside the scope, with their source", () => {
    expect(manifest.shortcuts?.map((shortcut) => [shortcut.name, shortcut.url])).toEqual([
      ["My registrations", "/registrations?source=pwa-shortcut"],
      ["Scanner", "/scan?source=pwa-shortcut"],
    ]);
  });
});
