import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type ScreenReport = {
  screen: string;
  variant: string;
  url: string;
  width: number;
  heights: { mockup: number; result: number };
  diffPercent: number;
  texts: { mockup: number; matched: number; withinTwoPx: number; missing: string[]; extra: number };
  boxes: { mockup: number; matched: number; withinTwoPx: number; missing: string[] };
  largestGeometry: { text: string; dx: number; dy: number; dw: number; dh: number }[];
  styles: { element: string; differences: string[] }[];
  note?: string;
};

const escape = (value: string) =>
  value.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );

/** Rebuilds `index.html`: mockup, result and diff side by side for every compared screen. */
export function writeIndex(outDir: string) {
  const reports: ScreenReport[] = readdirSync(outDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(outDir, entry.name, "report.json")))
    .map(
      (entry) =>
        JSON.parse(readFileSync(join(outDir, entry.name, "report.json"), "utf8")) as ScreenReport,
    )
    .sort((a, b) => a.variant.localeCompare(b.variant));
  const rows = reports
    .map((r) => {
      const dir = encodeURIComponent(r.variant);
      return `<section>
  <h2>${escape(r.variant)} <small>${escape(r.url)} · ${r.width}px</small></h2>
  <p>Pixel diff <b>${r.diffPercent.toFixed(2)} %</b> · texts ${r.texts.matched}/${r.texts.mockup} matched, ${r.texts.withinTwoPx} within 2 px · boxes ${r.boxes.matched}/${r.boxes.mockup} matched, ${r.boxes.withinTwoPx} within 2 px · heights ${r.heights.mockup} → ${r.heights.result}${r.note ? ` · <i>${escape(r.note)}</i>` : ""}</p>
  <details><summary>Missing texts (${r.texts.missing.length}) and largest deltas</summary>
    <p>${r.texts.missing.map(escape).join(" · ")}</p>
    <pre>${escape(JSON.stringify(r.largestGeometry.slice(0, 12), null, 1))}</pre>
  </details>
  <div class="row">
    <figure><figcaption>Mockup</figcaption><img loading="lazy" src="${dir}/mockup.png"></figure>
    <figure><figcaption>Result</figcaption><img loading="lazy" src="${dir}/result.png"></figure>
    <figure><figcaption>Diff</figcaption><img loading="lazy" src="${dir}/diff.png"></figure>
  </div>
</section>`;
    })
    .join("\n");
  writeFileSync(
    join(outDir, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Visual comparison</title>
<style>body{font:14px system-ui;margin:16px;background:#f4f4f5}section{background:#fff;border-radius:12px;padding:12px;margin-bottom:16px}
h2{font-size:16px;margin:0 0 4px}small{color:#71717a;font-weight:400}.row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
figure{margin:0}img{width:100%;border:1px solid #e4e4e7}figcaption{font-weight:600}pre{white-space:pre-wrap;font-size:12px}</style>
<h1>Mockup ↔ page comparison (${reports.length} screens)</h1>
${rows}`,
  );
}
