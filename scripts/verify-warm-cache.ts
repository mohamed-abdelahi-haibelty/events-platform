import assert from "node:assert/strict";
import { stat } from "node:fs/promises";

import { getPublicTargets, performanceBaseUrl } from "./performance-targets";

async function main() {
  const path = process.env.TEST_DB_QUERY_COUNT_FILE;
  if (!path) throw new Error("Start the test server with TEST_DB_QUERY_COUNT_FILE.");
  const base = performanceBaseUrl();
  const targets = (await getPublicTargets(base)).map(({ url }) => url);
  async function view(url: URL) {
    const response = await fetch(url, { redirect: "error" });
    if (!response.ok) throw new Error(`Cache target unavailable: ${url.pathname}`);
    await response.arrayBuffer();
  }
  // Health's explicit database probe is the positive control for the counter.
  const beforeProbe = (await stat(path)).size;
  await view(new URL("/api/health?db=1", base));
  assert.ok((await stat(path)).size > beforeProbe, "Database query instrumentation is inactive.");
  for (const url of targets) await view(url);

  for (const url of targets) {
    const before = (await stat(path)).size;
    await view(url);
    await view(url);
    const count: number = (await stat(path)).size - before;
    console.info(`Anonymous cache: ${url.pathname}, ${count} database queries on two repeat views`);
    assert.equal(count, 0, `Warm requests queried PostgreSQL: ${url.pathname}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Warm cache verification failed.");
  process.exitCode = 1;
});
