import { spawnSync } from "node:child_process";
import { readFile, readdir, rm } from "node:fs/promises";
import { z } from "zod";
import { readLighthouseServerResponse } from "../src/lib/seo/lighthouse-metrics";

import { parseShard, takeShard } from "./gate/shard";
import { checkInitialScripts, getPublicTargets, performanceBaseUrl } from "./performance-targets";

async function main() {
  // CI measures the pages in parallel jobs (LIGHTHOUSE_SHARD=index/total); locally, all.
  const targets = takeShard(
    await getPublicTargets(performanceBaseUrl()),
    parseShard(process.env.LIGHTHOUSE_SHARD),
  );
  await checkInitialScripts(targets);
  const urls = targets.map(({ url }) => url.toString());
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
  if (!assertionsPassed || !timingPassed || !uploaded) process.exit(1);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Lighthouse run failed");
  process.exitCode = 1;
});
