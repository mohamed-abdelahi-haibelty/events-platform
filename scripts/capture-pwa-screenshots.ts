/**
 * Captures the manifest's install-dialog screenshots from a running site, normally a
 * local production server on the seeded development database:
 * `BASE_URL=http://localhost:3000 pnpm exec tsx scripts/capture-pwa-screenshots.ts`.
 * Sizes must match `MANIFEST_SCREENSHOTS` in `src/lib/pwa/manifest.ts` (a test checks).
 */
import { chromium } from "@playwright/test";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = [
  { file: "home-narrow.png", width: 360, height: 800, scale: 2, mobile: true },
  { file: "home-wide.png", width: 1280, height: 800, scale: 1, mobile: false },
] as const;

async function main() {
  const browser = await chromium.launch();
  try {
    for (const shot of SHOTS) {
      const page = await browser.newPage({
        viewport: { width: shot.width, height: shot.height },
        deviceScaleFactor: shot.scale,
        isMobile: shot.mobile,
        hasTouch: shot.mobile,
        serviceWorkers: "block",
      });
      await page.goto(new URL("/fr", BASE_URL).toString(), { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `public/screenshots/${shot.file}` });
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
