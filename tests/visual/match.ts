import type { Measured } from "./measure";

/** Brand names that differ on purpose (the product was renamed after the mockups). */
const BRANDS = [/HEC Événements/g, /فعاليات HEC/g, /Events\.mr/g];

export function normalizeText(text: string) {
  let value = text.replace(/[’‘]/g, "'").replace(/[  ]/g, " ");
  for (const brand of BRANDS) value = value.replace(brand, "BRAND");
  return value.replace(/\s+/g, " ").trim();
}

export type Pair = {
  mockup: Measured;
  result: Measured;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  style: string[];
};
export type Comparison = {
  texts: { matched: Pair[]; missing: Measured[]; extra: Measured[] };
  boxes: { matched: Pair[]; missing: Measured[] };
};

const distance = (a: Measured, b: Measured) => Math.hypot(a.x - b.x, a.y - b.y);

function styleDifferences(a: Measured, b: Measured) {
  const out: string[] = [];
  for (const [key, value] of Object.entries(a.style)) {
    const other = b.style[key] ?? "";
    // The mockups leave most line heights at "normal"; the text box height covers them.
    if (key === "lineHeight" && value === "normal") continue;
    if (value !== other) out.push(`${key}: ${value} → ${other}`);
  }
  return out;
}

function pair(mockup: Measured, result: Measured): Pair {
  return {
    mockup,
    result,
    dx: result.x - mockup.x,
    dy: result.y - mockup.y,
    dw: result.w - mockup.w,
    dh: result.h - mockup.h,
    style: styleDifferences(mockup, result),
  };
}

/** Pairs equal texts; among repeats, the closest positions first. */
function matchTexts(mockup: Measured[], result: Measured[]) {
  const byText = new Map<string, { m: Measured[]; r: Measured[] }>();
  for (const [list, side] of [
    [mockup, "m"],
    [result, "r"],
  ] as const) {
    for (const item of list) {
      if (item.kind !== "text") continue;
      const key = normalizeText(item.text);
      const group = byText.get(key) ?? { m: [], r: [] };
      group[side].push(item);
      byText.set(key, group);
    }
  }
  const matched: Pair[] = [];
  const missing: Measured[] = [];
  const extra: Measured[] = [];
  for (const { m, r } of byText.values()) {
    const candidates = m.flatMap((a) => r.map((b) => ({ a, b, d: distance(a, b) })));
    candidates.sort((x, y) => x.d - y.d);
    const usedM = new Set<Measured>();
    const usedR = new Set<Measured>();
    for (const { a, b } of candidates) {
      if (usedM.has(a) || usedR.has(b)) continue;
      usedM.add(a);
      usedR.add(b);
      matched.push(pair(a, b));
    }
    missing.push(...m.filter((a) => !usedM.has(a)));
    extra.push(...r.filter((b) => !usedR.has(b)));
  }
  return { matched, missing, extra };
}

const overlap = (a: Measured, b: Measured) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const shared = w * h;
  return shared / (a.w * a.h + b.w * b.h - shared);
};

/** Pairs each mockup box with the unused page box that overlaps it most (IoU ≥ 0.5). */
function matchBoxes(mockup: Measured[], result: Measured[]) {
  const boxes = (list: Measured[]) => list.filter((item) => item.kind !== "text");
  const free = new Set(boxes(result));
  const matched: Pair[] = [];
  const missing: Measured[] = [];
  for (const a of boxes(mockup).sort((x, y) => y.w * y.h - x.w * x.h)) {
    let best: Measured | null = null;
    let score = 0.5;
    for (const b of free) {
      if (b.kind !== a.kind) continue;
      const value = overlap(a, b);
      if (value >= score) {
        best = b;
        score = value;
      }
    }
    if (best) {
      free.delete(best);
      matched.push(pair(a, best));
    } else missing.push(a);
  }
  return { matched, missing };
}

export function compareMeasurements(mockup: Measured[], result: Measured[]): Comparison {
  return { texts: matchTexts(mockup, result), boxes: matchBoxes(mockup, result) };
}

/** Mirrors measurements horizontally: an Arabic page against its French reference. */
export function mirror(list: Measured[], width: number) {
  return list.map((item) => ({ ...item, x: width - item.x - item.w }));
}

export const largestDelta = (p: Pair) =>
  Math.max(Math.abs(p.dx), Math.abs(p.dy), Math.abs(p.dw), Math.abs(p.dh));
