import { encode } from "uqr";
import { expect, test } from "vitest";

import { qrPath, qrSvgFile } from "./matrix";

const URL_TEXT = "https://events.example/fr/evenements/english-night-a1b2c3d4?utm_source=qr";

test("one square per dark module, offset by a four-module quiet zone", () => {
  const { data, size } = encode(URL_TEXT, { ecc: "M", border: 0 });
  const result = qrPath(URL_TEXT);
  expect(result.size).toBe(size + 8);
  const dark = data.flat().filter(Boolean).length;
  expect(result.path.match(/M\d+ \d+h1v1h-1z/g)).toHaveLength(dark);
  // The top-left finder pattern starts right after the quiet zone.
  expect(result.path.startsWith("M4 4h1v1h-1z")).toBe(true);
});

test("the same text always gives the same code", () => {
  expect(qrPath(URL_TEXT)).toEqual(qrPath(URL_TEXT));
  expect(qrPath(URL_TEXT).path).not.toBe(qrPath(`${URL_TEXT}x`).path);
});

test("the file is a black-on-white SVG of the same path", () => {
  const file = qrSvgFile(URL_TEXT);
  expect(file).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  expect(file).toContain(`d="${qrPath(URL_TEXT).path}" fill="black"`);
  expect(file).toContain('fill="white"');
});
