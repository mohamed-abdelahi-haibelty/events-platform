import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";

import { z } from "zod";

// Signed-in routes are checked from the build output because their HTML needs a
// session. The count is the polyfill, the root scripts and every segment entry
// chunk recorded for the route (including error and not-found segments), so it
// reads a few kilobytes above the delivered-HTML count used for public pages.
// Each reference is the measured size; growth beyond 10% fails the gate.
// Raising a reference is an explicit budget change recorded in docs/performance.md.
const signedInRoutes = [
  { route: "/[locale]/(registration)/events/[slug]/register", reference: 408_498 },
  { route: "/[locale]/(card)/cards/[cardToken]", reference: 306_207 },
  { route: "/[locale]/(account)/(my-account)/registrations", reference: 348_695 },
  { route: "/[locale]/scan/[eventId]", reference: 418_032 },
  { route: "/[locale]/organizer/(workspace)", reference: 210_465 },
] as const;
const GROWTH_LIMIT = 1.1;

const buildDir = join(process.cwd(), ".next");
const buildManifest = z.object({
  polyfillFiles: z.array(z.string()),
  rootMainFiles: z.array(z.string()),
});
const clientManifest = z.record(
  z.string(),
  z.object({ entryJSFiles: z.record(z.string(), z.array(z.string())) }),
);

async function routeScripts(route: string) {
  const source = await readFile(
    join(buildDir, "server/app", route, "page_client-reference-manifest.js"),
    "utf8",
  );
  const sandbox: Record<string, unknown> = {};
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  runInNewContext(source, sandbox);
  const entry = clientManifest.parse(sandbox.__RSC_MANIFEST)[`${route}/page`];
  if (!entry) throw new Error(`No client manifest entry for ${route}`);
  return Object.values(entry.entryJSFiles).flat();
}

async function main() {
  const root = buildManifest.parse(
    JSON.parse(await readFile(join(buildDir, "build-manifest.json"), "utf8")),
  );
  const sizes = new Map<string, Promise<number>>();
  const gzipped = (file: string) => {
    let size = sizes.get(file);
    if (!size) {
      size = readFile(join(buildDir, file)).then((bytes) => gzipSync(bytes).length);
      sizes.set(file, size);
    }
    return size;
  };
  const errors: string[] = [];
  for (const { route, reference } of signedInRoutes) {
    const files = new Set([
      ...root.polyfillFiles,
      ...root.rootMainFiles,
      ...(await routeScripts(route)),
    ]);
    const total = (await Promise.all([...files].map(gzipped))).reduce((a, b) => a + b, 0);
    const limit = Math.floor(reference * GROWTH_LIMIT);
    console.info(`Route JavaScript: ${route} ${total} gzip bytes (limit ${limit})`);
    if (total > limit) errors.push(`${route}: ${total} > ${limit} gzip bytes`);
  }
  if (errors.length) throw new Error(`Route JavaScript budget exceeded:\n${errors.join("\n")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Route bundle verification failed.");
  process.exitCode = 1;
});
