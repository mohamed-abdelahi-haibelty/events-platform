import { encode } from "uqr";

/** Light modules around the code, as the QR specification requires for reliable scans. */
const QUIET_ZONE = 4;

/**
 * A QR code as one SVG path of dark modules in a `size × size` grid (quiet zone
 * included). Rendered by React or written to a file; never through raw HTML.
 */
export function qrPath(text: string): { size: number; path: string } {
  const { data, size } = encode(text, { ecc: "M", border: 0 });
  const parts: string[] = [];
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`);
    }),
  );
  return { size: size + QUIET_ZONE * 2, path: parts.join("") };
}

/** A standalone SVG file of the code (black on white), for download and printing. */
export function qrSvgFile(text: string): string {
  const { size, path } = qrPath(text);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="1024" height="1024" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="white"/><path d="${path}" fill="black"/></svg>`;
}
