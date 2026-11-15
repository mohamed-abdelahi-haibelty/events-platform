import { gzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { readFile, readdir, rm } from "node:fs/promises";
import { z } from "zod";
import { readLighthouseServerResponse } from "../src/lib/seo/lighthouse-metrics";

async function main() {
  const base = z.url({ protocol: /^https?$/ }).parse(process.env.BASE_URL);
  const sitemap = await fetch(new URL("/sitemap.xml", base)).then((response) => {
    if (!response.ok) throw new Error("Sitemap unavailable for Lighthouse");
    return response.text();
  });
  const event = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .find((url) => url && /\/fr\/evenements\/[^/]+$/.test(url) && !url.endsWith("/ce-mois"));
  if (!event) throw new Error("Preview catalogue needs an event for Lighthouse");
  const eventPath = new URL(event).pathname;
  const urls = [
    "/fr",
    "/ar",
    "/fr/evenements",
    "/ar/events",
    eventPath,
    eventPath.replace("/fr/evenements/", "/ar/events/"),
  ].map((path) => new URL(path, base).toString());
  // Measure initial external scripts only. Lighthouse resource-summary also counts
  // deferred monitoring and speculative route prefetches, which are not first-load JS.
  const scriptBytes = new Map<string, Promise<number>>();
  // Public first-load ceiling (owner decision, 2026-11-15). The framework alone ships
  // ~176 KiB, so the original 130 KiB target was unreachable; this ceiling sits just
  // above today's largest page and fails CI on growth.
  const initialScriptBudget = 220 * 1024;
  let bundlePassed = true;
  // Warm public data once before measurement, as the cached TTFB budget requires.
  for (const url of urls) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Lighthouse target unavailable");
    const html = await response.text();
    const scripts = [
      ...new Set(
        [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map((match) =>
          new URL(match[1] ?? "", url).toString(),
        ),
      ),
    ];
    const sizes = await Promise.all(
      scripts.map((src) => {
        let bytes = scriptBytes.get(src);
        if (!bytes) {
          bytes = fetch(src).then(async (asset) => {
            if (!asset.ok) throw new Error("Initial script unavailable");
            return gzipSync(Buffer.from(await asset.arrayBuffer())).length;
          });
          scriptBytes.set(src, bytes);
        }
        return bytes;
      }),
    );
    const total = sizes.reduce((sum, bytes) => sum + bytes, 0);
    console.log(`Initial JavaScript: ${url} ${total} gzip bytes`);
    if (!scripts.length) throw new Error("No initial script references found");
    if (total > initialScriptBudget) {
      console.error(`Initial JavaScript exceeds 220 KiB: ${url} (${total} gzip bytes)`);
      bundlePassed = false;
    }
  }
  function run(args: string[]) {
    const result = spawnSync("pnpm", ["exec", "lhci", ...args], {
      stdio: "inherit",
      env: process.env,
    });
    return result.status === 0;
  }
  // The first navigation of a fresh runner pays a cold start (Chrome binary, caches,
  // CPU ramp-up): it showed about twice the main-thread time of later runs, so whichever
  // URL came first failed regardless of the page. One discarded warm-up navigation makes
  // the measured runs independent of URL order; thresholds and run counts are unchanged.
  if (!run(["collect", `--url=${urls[0]}`, "--numberOfRuns=1"])) process.exit(1);
  await rm(".lighthouseci", { recursive: true, force: true });
  if (!run(["collect", ...urls.map((url) => `--url=${url}`)])) process.exit(1);
  const assertionsPassed = run(["assert"]);
  // Navigation Lighthouse has no field INP. Report TBT in the artifacts; use the
  // sampled Web Vitals reporting for the field INP target.
  const reportSchema = z.object({
    requestedUrl: z.string(),
    audits: z.record(z.string(), z.unknown()),
  });
  let timingPassed = true;
  const measuredUrls = new Set<string>();
  for (const file of await readdir(".lighthouseci")) {
    if (!file.startsWith("lhr-") || !file.endsWith(".json")) continue;
    const report = reportSchema.parse(JSON.parse(await readFile(`.lighthouseci/${file}`, "utf8")));
    measuredUrls.add(report.requestedUrl);
    // Cached TTFB = observed server response for the document (every run, not a median).
    const ttfb = readLighthouseServerResponse(report.audits["server-response-time"]);
    console.log(`Cached TTFB (server response): ${report.requestedUrl} ${ttfb} ms`);
    if (ttfb > 600) {
      console.error(`Cached TTFB exceeds 600 ms: ${report.requestedUrl} (${ttfb} ms)`);
      timingPassed = false;
    }
  }
  if (urls.some((url) => !measuredUrls.has(url))) {
    console.error("Missing Lighthouse reports for a required URL");
    timingPassed = false;
  }
  const uploaded = run(["upload"]);
  if (!assertionsPassed || !timingPassed || !bundlePassed || !uploaded) process.exit(1);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Lighthouse run failed");
  process.exitCode = 1;
});
