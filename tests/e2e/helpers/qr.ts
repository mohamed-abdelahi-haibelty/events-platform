import { join } from "node:path";

import type { Locator, Page } from "@playwright/test";

const JSQR = join(process.cwd(), "node_modules/jsqr/dist/jsQR.js");

/**
 * Reads the QR code drawn in `target` from a real screenshot, the way a phone camera
 * would: the PNG is decoded in the page and the code is read by jsQR. Returns the
 * decoded text, or null when no code can be read.
 */
export async function decodeQrScreenshot(page: Page, target: Locator): Promise<string | null> {
  const png = (await target.screenshot({ animations: "disabled" })).toString("base64");
  await page.addScriptTag({ path: JSQR });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const decode = (
      window as unknown as {
        jsQR: (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
      }
    ).jsQR;
    return decode(pixels.data, pixels.width, pixels.height)?.data ?? null;
  }, png);
}

/** Width and height from a PNG's IHDR chunk. */
export function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
