import { inflateSync } from "node:zlib";

import { encode } from "uqr";
import { expect, test } from "vitest";

import { QR_PNG_MODULE_PIXELS, qrPng } from "./qr-image";

const TOKEN = "v1.d2611.AZXzonweHUCai4wtPk9aawGV86IAAHq8je8BI0VniatZt5_C1x7e.signature";

function chunks(png: Buffer) {
  const found: { type: string; data: Buffer }[] = [];
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    found.push({
      type: png.toString("ascii", offset + 4, offset + 8),
      data: png.subarray(offset + 8, offset + 8 + length),
    });
    offset += 12 + length;
  }
  return found;
}

test("a valid 1-bit greyscale PNG of the code with a four-module quiet zone", () => {
  const png = qrPng(TOKEN);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const parts = chunks(png);
  expect(parts.map((part) => part.type)).toEqual(["IHDR", "IDAT", "IEND"]);

  const { data, size } = encode(TOKEN, { ecc: "M", border: 0 });
  const modules = size + 8;
  const pixels = modules * QR_PNG_MODULE_PIXELS;
  const header = parts[0]?.data ?? Buffer.alloc(0);
  expect(header.readUInt32BE(0)).toBe(pixels);
  expect(header.readUInt32BE(4)).toBe(pixels);
  expect([header[8], header[9]]).toEqual([1, 0]); // bit depth 1, greyscale

  const raw = inflateSync(parts[1]?.data ?? Buffer.alloc(0));
  const stride = 1 + Math.ceil(pixels / 8);
  expect(raw.length).toBe(stride * pixels);
  const isDark = (x: number, y: number) => {
    const byte = raw[y * stride + 1 + (x >> 3)] ?? 0;
    return ((byte >> (7 - (x & 7))) & 1) === 0;
  };
  // Sample the centre of every module: quiet zone light, code modules as encoded.
  for (let my = 0; my < modules; my += 1)
    for (let mx = 0; mx < modules; mx += 1) {
      const inside = mx >= 4 && my >= 4 && mx < size + 4 && my < size + 4;
      const expected = inside ? Boolean(data[my - 4]?.[mx - 4]) : false;
      const half = QR_PNG_MODULE_PIXELS >> 1;
      expect(isDark(mx * QR_PNG_MODULE_PIXELS + half, my * QR_PNG_MODULE_PIXELS + half)).toBe(
        expected,
      );
    }
});

test("chunk checksums are correct", async () => {
  const { crc32 } = await import("node:zlib");
  const png = qrPng(TOKEN);
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const body = png.subarray(offset + 4, offset + 8 + length);
    expect(png.readUInt32BE(offset + 8 + length)).toBe(crc32(body));
    offset += 12 + length;
  }
});
