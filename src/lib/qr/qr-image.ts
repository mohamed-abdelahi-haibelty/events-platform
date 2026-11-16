import { crc32, deflateSync } from "node:zlib";

import { encode } from "uqr";

/**
 * Raster QR codes for email clients, which do not render inline SVG. Same geometry as
 * the on-screen SVG (`matrix.ts`): error correction M (survives a scratched screen or
 * a smudge) and a four-module quiet zone. Server-only (Node `zlib`).
 */

/** Pixels per module: about 450 px for a token, crisp when shown at 180 px on a 2× screen. */
export const QR_PNG_MODULE_PIXELS = 8;
const QUIET_ZONE = 4;

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

/** A black-on-white PNG (1-bit greyscale, a few kilobytes) of the text's QR code. */
export function qrPng(text: string): Buffer {
  const { data, size } = encode(text, { ecc: "M", border: 0 });
  const modules = size + QUIET_ZONE * 2;
  const pixels = modules * QR_PNG_MODULE_PIXELS;
  const stride = 1 + Math.ceil(pixels / 8);
  // Every byte starts white (1 bits); each row begins with filter type 0.
  const raw = Buffer.alloc(stride * pixels, 0xff);
  for (let y = 0; y < pixels; y += 1) {
    raw[y * stride] = 0;
    const row = data[Math.floor(y / QR_PNG_MODULE_PIXELS) - QUIET_ZONE];
    if (!row) continue;
    for (let x = 0; x < pixels; x += 1) {
      if (!row[Math.floor(x / QR_PNG_MODULE_PIXELS) - QUIET_ZONE]) continue;
      const index = y * stride + 1 + (x >> 3);
      raw[index] = (raw[index] ?? 0) & ~(0x80 >> (x & 7));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(pixels, 0);
  header.writeUInt32BE(pixels, 4);
  header.set([1, 0, 0, 0, 0], 8); // bit depth 1, greyscale, deflate, no filter, no interlace
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
