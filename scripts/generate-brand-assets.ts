/**
 * Builds every derived brand asset from the SVG sources in `public/brand/`, with the
 * Chromium that Playwright already installs (no image library needed). Re-run after a
 * brand source changes: `pnpm exec tsx scripts/generate-brand-assets.ts`.
 *
 * - `src/components/brand-paths.ts`: the wordmark and E mark path data, rewritten as
 *   compact relative commands (wordmark to one decimal, the small E in whole units) so
 *   the inline logos stay light.
 * - Browser icons: `src/app/icon.svg`, `icon1.png` (32), `icon2.png` (16),
 *   `favicon.ico` (16, 32, 48) and `apple-icon.png` (180, full bleed: iOS rounds it).
 * - Installed-app icons in `public/icons/`: rounded tile 192/512, maskable 192/512 and
 *   the monochrome E (launchers keep only its alpha channel and tint it).
 * - Push: `public/notifications/icon-192.png` and the white E badge `badge-96.png`.
 * - Email images in `public/email/`: the mascots and the wordmark.
 * - `public/og-default.jpg`: the default link preview, from `og-image-1200x630.png`.
 */
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "@playwright/test";

const BRAND = "public/brand";
const FAVICON_48 = join(tmpdir(), "events-favicon-48.png");

/** Rewrites an absolute M/L/C/Z path as relative commands rounded to `digits`. */
function compactPath(d: string, digits = 1): string {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) ?? [];
  const scale = 10 ** digits;
  const round = (value: number) => Math.round(value * scale) / scale;
  const format = (value: number) => String(value).replace(/^(-?)0\./, "$1.");
  const join = (values: number[]) => values.map(format).join(" ").replace(/ -/g, "-");
  let index = 0;
  let command = "";
  // The current point is the rounded one the browser will reach, so rounding errors
  // never accumulate along the path.
  let [x, y, startX, startY] = [0, 0, 0, 0];
  let out = "";
  const next = () => Number(tokens[index++]);
  while (index < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[index] ?? "")) command = tokens[index++] ?? "";
    if (command === "M" || command === "L") {
      const [dx, dy] = [round(next() - x), round(next() - y)];
      out += (command === "M" ? "m" : "l") + join([dx, dy]);
      [x, y] = [round(x + dx), round(y + dy)];
      if (command === "M") [startX, startY, command] = [x, y, "L"];
    } else if (command === "C") {
      const deltas = Array.from({ length: 6 }, (_, i) => round(next() - (i % 2 ? y : x)));
      out += "c" + join(deltas);
      [x, y] = [round(x + (deltas[4] ?? 0)), round(y + (deltas[5] ?? 0))];
    } else if (command === "Z" || command === "z") {
      out += "z";
      [x, y, command] = [startX, startY, ""];
    } else {
      throw new Error(`Unsupported path command "${command}"`);
    }
  }
  return out;
}

type Point = [number, number];

/** Keeps the points that matter within `tolerance` (Ramer–Douglas–Peucker). */
function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const [ax, ay] = points[0] ?? [0, 0];
  const [bx, by] = points.at(-1) ?? [0, 0];
  const length = Math.hypot(bx - ax, by - ay) || 1;
  let [far, index] = [0, 0];
  points.forEach(([px, py], i) => {
    const distance = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
    if (distance > far) [far, index] = [distance, i];
  });
  if (far <= tolerance) return [points[0] ?? [ax, ay], points.at(-1) ?? [bx, by]];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}

/**
 * Flattens an absolute M/L/C/Z path into polygons simplified within `tolerance`, written
 * as relative whole-unit lines: for marks drawn a few pixels wide in client bundles.
 */
function outlinePath(d: string, tolerance: number): string {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) ?? [];
  const shapes: Point[][] = [];
  let shape: Point[] = [];
  let [index, command] = [0, ""];
  const next = () => Number(tokens[index++]);
  while (index < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[index] ?? "")) command = tokens[index++] ?? "";
    const [x0, y0] = shape.at(-1) ?? [0, 0];
    if (command === "M") {
      shape = [[next(), next()]];
      shapes.push(shape);
      command = "L";
    } else if (command === "L") {
      shape.push([next(), next()]);
    } else if (command === "C") {
      const [x1, y1, x2, y2, x3, y3] = [next(), next(), next(), next(), next(), next()];
      for (let step = 1; step <= 8; step++) {
        const t = step / 8;
        const u = 1 - t;
        shape.push([
          u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3,
          u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3,
        ]);
      }
    } else if (command === "Z" || command === "z") {
      command = "";
    } else {
      throw new Error(`Unsupported path command "${command}"`);
    }
  }
  let [x, y] = [0, 0];
  let out = "";
  for (const points of shapes) {
    // A closed ring has no baseline: split it at the point farthest from its start.
    const [ox, oy] = points[0] ?? [0, 0];
    const split = points.reduce(
      (best, [px, py], i) =>
        Math.hypot(px - ox, py - oy) >
        Math.hypot((points[best]?.[0] ?? ox) - ox, (points[best]?.[1] ?? oy) - oy)
          ? i
          : best,
      0,
    );
    const kept = [
      ...simplify(points.slice(0, split + 1), tolerance).slice(0, -1),
      ...simplify([...points.slice(split), points[0] ?? [ox, oy]], tolerance).slice(0, -1),
    ];
    let start: Point = [x, y];
    kept.forEach(([px, py], i) => {
      const [dx, dy] = [Math.round(px - x), Math.round(py - y)];
      out += `${i ? "l" : "m"}${dx}${dy < 0 ? "" : " "}${dy}`;
      [x, y] = [x + dx, y + dy];
      if (!i) start = [x, y];
    });
    // After z the current point returns to the subpath start.
    out += "z";
    [x, y] = start;
  }
  return out;
}

async function glyph(file: string, compact: (d: string) => string) {
  const svg = await readFile(`${BRAND}/${file}`, "utf8");
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1];
  const d = / d="([^"]+)"/.exec(svg)?.[1];
  if (!viewBox || !d) throw new Error(`Unexpected structure in ${file}`);
  return { viewBox, d: compact(d) };
}

async function writePaths() {
  const wordmark = await glyph("wordmark-encre.svg", (d) => compactPath(d, 1));
  // The E is at most about 18 px wide on the stub and ships in client bundles: an outline
  // within half a unit (of 194) is visually identical there and a fraction of the bytes.
  const eMark = await glyph("e-icon-encre.svg", (d) => outlinePath(d, 0.5));
  const source = `// Generated by scripts/generate-brand-assets.ts from public/brand/. Do not edit.

/** The Events.mr wordmark (\`wordmark-encre.svg\`), filled with the current colour. */
export const WORDMARK = ${JSON.stringify(wordmark)} as const;

/**
 * The E on the mascot's stub, simplified for small sizes (about 24 px at most). Larger
 * marks use the \`e-icon-*.svg\` files in \`public/brand/\`.
 */
export const E_MARK = ${JSON.stringify(eMark)} as const;
`;
  await writeFile("src/components/brand-paths.ts", source);
}

type Render = { source: string; out: string; width: number; height?: number; jpeg?: boolean };

async function render(browser: Browser, { source, out, width, height = width, jpeg }: Render) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    const file = await readFile(`${BRAND}/${source}`);
    const isSvg = source.endsWith(".svg");
    const content = isSvg
      ? file
          .toString("utf8")
          .replace("<svg ", `<svg width="${width}" height="${height}" preserveAspectRatio="none" `)
      : `<img src="data:image/png;base64,${file.toString("base64")}" width="${width}" height="${height}">`;
    await page.setContent(
      `<html><body style="margin:0;background:transparent;line-height:0">${content}</body></html>`,
    );
    await page
      .locator(isSvg ? "svg" : "img")
      .screenshot(
        jpeg ? { path: out, type: "jpeg", quality: 88 } : { path: out, omitBackground: true },
      );
  } finally {
    await page.close();
  }
}

/** An ICO file that embeds PNG images (supported by every current browser). */
async function writeIco(out: string, files: { path: string; size: number }[]) {
  const images = await Promise.all(files.map((file) => readFile(file.path)));
  const header = Buffer.alloc(6 + 16 * files.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(files.length, 4);
  let offset = header.length;
  files.forEach((file, i) => {
    const entry = 6 + 16 * i;
    const image = images[i] ?? Buffer.alloc(0);
    header.writeUInt8(file.size % 256, entry);
    header.writeUInt8(file.size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  await writeFile(out, Buffer.concat([header, ...images]));
}

const MASCOT_RATIO = 139 / 124;
const WORDMARK_RATIO = 1520.9 / 167.7;

async function main() {
  await writePaths();
  await copyFile(`${BRAND}/favicon.svg`, "src/app/icon.svg");
  const browser = await chromium.launch();
  try {
    const renders: Render[] = [
      { source: "favicon.svg", out: "src/app/icon1.png", width: 32 },
      { source: "favicon.svg", out: "src/app/icon2.png", width: 16 },
      { source: "favicon.svg", out: FAVICON_48, width: 48 },
      { source: "app-icon-maskable.svg", out: "src/app/apple-icon.png", width: 180 },
      { source: "favicon.svg", out: "public/icons/icon-192.png", width: 192 },
      { source: "favicon.svg", out: "public/icons/icon-512.png", width: 512 },
      { source: "app-icon-maskable.svg", out: "public/icons/icon-maskable-192.png", width: 192 },
      { source: "app-icon-maskable.svg", out: "public/icons/icon-maskable-512.png", width: 512 },
      { source: "notification-badge.svg", out: "public/icons/icon-monochrome-512.png", width: 512 },
      { source: "favicon.svg", out: "public/notifications/icon-192.png", width: 192 },
      { source: "notification-badge.svg", out: "public/notifications/badge-96.png", width: 96 },
      {
        source: "ticket-mascot.svg",
        out: "public/email/logo.png",
        width: 90,
        height: Math.round(90 * MASCOT_RATIO),
      },
      {
        source: "ticket-mascot-celebrate.svg",
        out: "public/email/logo-celebrate.png",
        width: 192,
        height: Math.round(192 * MASCOT_RATIO),
      },
      {
        source: "wordmark-encre.svg",
        out: "public/email/wordmark.png",
        width: Math.round(57 * WORDMARK_RATIO),
        height: 57,
      },
      {
        source: "og-image-1200x630.png",
        out: "public/og-default.jpg",
        width: 1200,
        height: 630,
        jpeg: true,
      },
    ];
    for (const job of renders) await render(browser, job);
  } finally {
    await browser.close();
  }
  await writeIco("src/app/favicon.ico", [
    { path: "src/app/icon2.png", size: 16 },
    { path: "src/app/icon1.png", size: 32 },
    { path: FAVICON_48, size: 48 },
  ]);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
