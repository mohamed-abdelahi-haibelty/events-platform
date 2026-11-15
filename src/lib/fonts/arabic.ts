import localFont from "next/font/local";

/**
 * Thmanyah Sans, the Arabic font. The files are subset to Latin-1, the Arabic block
 * and punctuation with the default OpenType features (~31% smaller, rendering
 * pixel-identical); `scripts/subset-arabic-font.sh` rebuilds them from the originals.
 *
 * Apply `arabic.variable` only on an Arabic subtree (`lang="ar"`): the browser downloads
 * a face only when text uses it, and `--font-arabic` exists nowhere else, so French and
 * English pages never request these files. Not preloaded for the same reason.
 */
export const arabic = localFont({
  src: [
    { path: "../../fonts/thmanyah/thmanyahsans-Light.woff2", weight: "300", style: "normal" },
    { path: "../../fonts/thmanyah/thmanyahsans-Regular.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/thmanyah/thmanyahsans-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/thmanyah/thmanyahsans-Bold.woff2", weight: "700", style: "normal" },
    { path: "../../fonts/thmanyah/thmanyahsans-Black.woff2", weight: "900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-arabic",
  fallback: ["Alexandria", "system-ui", "sans-serif"],
});
