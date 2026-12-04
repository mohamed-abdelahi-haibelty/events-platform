/**
 * CI runtime checks against the test build in `.next`, as `pnpm verify --lighthouse`
 * runs them locally (see scripts/verify.ts): zero database statements on repeat visits
 * to a warm public route, then the Lighthouse budgets (which include the compressed
 * initial-script budgets of scripts/verify-public-bundles.ts). Stops at the first failure.
 * With LIGHTHOUSE_SHARD=index/total, Lighthouse measures that share of the pages and the
 * warm-cache check runs in the first shard only.
 *
 *   pnpm exec tsx scripts/ci/runtime.ts
 */
import { spawnSync } from "node:child_process";

import { chromium } from "@playwright/test";

import { LOCAL_BASE_URL, startLocalServer } from "../gate/server";
import { parseShard } from "../gate/shard";

const shard = parseShard(process.env.LIGHTHOUSE_SHARD);
const steps = [
  ...(!shard || shard.index === 1
    ? [{ name: "warm-cache", command: "pnpm exec tsx scripts/verify-warm-cache.ts" }]
    : []),
  { name: "lighthouse", command: "pnpm test:lighthouse" },
];

async function main() {
  const local = await startLocalServer();
  try {
    for (const step of steps) {
      console.log(`\n▶ ${step.name}: ${step.command}`);
      const started = performance.now();
      const result = spawnSync(step.command, {
        shell: true,
        stdio: "inherit",
        env: {
          ...process.env,
          BASE_URL: LOCAL_BASE_URL,
          // Lighthouse needs a Chrome; Playwright's Chromium when none is configured.
          CHROME_PATH: process.env.CHROME_PATH ?? chromium.executablePath(),
          TEST_DB_QUERY_COUNT_FILE: local.countFile,
        },
      });
      const seconds = Math.round((performance.now() - started) / 1000);
      if (result.status !== 0) {
        console.error(`✖ ${step.name} failed after ${seconds}s`);
        process.exitCode = 1;
        return;
      }
      console.log(`✔ ${step.name} passed in ${seconds}s`);
    }
  } finally {
    await local.stop();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Runtime checks failed.");
  process.exitCode = 1;
});
