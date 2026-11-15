/**
 * Renders the installed-app icons from the brand source, `public/brand/icon.svg`, with
 * the Chromium that Playwright already installs (no image library needed). Re-run
 * after the brand icon changes: `pnpm exec tsx scripts/generate-pwa-icons.ts`.
 *
 * - `icon-192.png`, `icon-512.png`: the icon as designed (the lime square fills it).
 * - `icon-maskable-512.png`: the ticket scaled into the central safe zone (a circle of
 *   80 % of the width), on the lime background, so any launcher mask keeps it whole.
 * - `icon-monochrome-512.png`: the ticket outline and face in one opaque colour on a
 *   transparent background; launchers keep only its alpha channel and tint it.
 */
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const SOURCE = "public/brand/icon.svg";
const OUTPUT = "public/icons";

/** The source draws its tile as the first `<rect>`; everything after it is the ticket. */
function splitIcon(svg: string) {
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1];
  const tile = /<rect[^>]*fill="([^"]+)"[^>]*\/>/.exec(svg);
  if (!viewBox || !tile?.[1]) throw new Error("Unexpected brand icon structure");
  const body = svg.slice(svg.indexOf(tile[0]) + tile[0].length, svg.lastIndexOf("</svg>"));
  return { viewBox, background: tile[1], body };
}

function maskable({ viewBox, background, body }: ReturnType<typeof splitIcon>) {
  const [x = 0, y = 0, width = 0, height = 0] = viewBox.split(/\s+/).map(Number);
  const scale = 0.62;
  const cx = x + width / 2;
  const cy = y + height / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${background}"/><g transform="translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})">${body}</g></svg>`;
}

function monochrome({ viewBox, body }: ReturnType<typeof splitIcon>) {
  // Every visible shape becomes the same opaque ink, fills and strokes alike; the cheek
  // and eye highlights disappear because they would merge with the face.
  const ink = body
    .replace(/<circle[^>]*fill="#FFFFFF"[^>]*\/>/gi, "")
    .replace(/<ellipse[^>]*fill="#FFC2A1"[^>]*\/>/gi, "")
    .replace(/fill="#C8F169"/gi, 'fill="none"')
    .replace(/#18181B/gi, "#000000");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${ink}</svg>`;
}

async function main() {
  const source = await readFile(SOURCE, "utf8");
  const parts = splitIcon(source);
  const icons = [
    { file: "icon-192.png", size: 192, svg: source },
    { file: "icon-512.png", size: 512, svg: source },
    { file: "icon-maskable-512.png", size: 512, svg: maskable(parts) },
    { file: "icon-monochrome-512.png", size: 512, svg: monochrome(parts) },
  ];
  const browser = await chromium.launch();
  try {
    for (const icon of icons) {
      const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
      const sized = icon.svg.replace("<svg ", `<svg width="${icon.size}" height="${icon.size}" `);
      await page.setContent(
        `<html><body style="margin:0;background:transparent">${sized}</body></html>`,
      );
      await page
        .locator("svg")
        .screenshot({ path: `${OUTPUT}/${icon.file}`, omitBackground: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
