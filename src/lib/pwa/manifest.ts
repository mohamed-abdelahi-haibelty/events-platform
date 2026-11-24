import type { MetadataRoute } from "next";

import { APP_NAME, DEFAULT_LOCALE, PWA } from "../config";
import { getDirection } from "../i18n/direction";

/** Generated from the SVGs in `public/brand/` by `scripts/generate-brand-assets.ts`. */
export const MANIFEST_ICONS = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
  { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  {
    src: "/icons/icon-monochrome-512.png",
    sizes: "512x512",
    type: "image/png",
    purpose: "monochrome",
  },
] as const satisfies MetadataRoute.Manifest["icons"];

/** Real captures of the home page, taken by `scripts/capture-pwa-screenshots.ts`. */
export const MANIFEST_SCREENSHOTS = [
  { src: "/screenshots/home-narrow.png", sizes: "720x1600", form_factor: "narrow" },
  { src: "/screenshots/home-wide.png", sizes: "1280x800", form_factor: "wide" },
] as const;

export type ManifestText = {
  description: string;
  screenshotNarrow: string;
  screenshotWide: string;
  shortcutRegistrations: string;
  shortcutScan: string;
};

/**
 * The Web App Manifest. Browsers read one manifest per site, so its text is in the
 * default locale; the installed app still opens in the visitor's language, because the
 * start URL uses locale negotiation before routing by session.
 */
export function buildManifest(text: ManifestText): MetadataRoute.Manifest {
  const shortcut = (path: string) => `${path}?source=${PWA.shortcutSource}`;
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: text.description,
    lang: DEFAULT_LOCALE,
    dir: getDirection(DEFAULT_LOCALE),
    start_url: PWA.startUrl,
    scope: "/",
    display: "standalone",
    theme_color: PWA.themeColor,
    background_color: PWA.backgroundColor,
    categories: ["events"],
    icons: [...MANIFEST_ICONS],
    screenshots: MANIFEST_SCREENSHOTS.map((screenshot) => ({
      src: screenshot.src,
      sizes: screenshot.sizes,
      type: "image/png",
      form_factor: screenshot.form_factor,
      label: screenshot.form_factor === "narrow" ? text.screenshotNarrow : text.screenshotWide,
    })),
    shortcuts: [
      {
        name: text.shortcutRegistrations,
        url: shortcut("/registrations"),
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: text.shortcutScan,
        url: shortcut("/scan"),
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
