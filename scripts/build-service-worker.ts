/**
 * Builds `public/sw.js` after `next build` (part of `pnpm build`).
 *
 * Serwist's Turbopack integration serves the worker from a `force-static` route
 * handler, which Cache Components does not allow, so the worker is bundled here with
 * esbuild instead. The precache list is injected as `self.__SW_MANIFEST`:
 *
 * - the offline page of each locale, revisioned by the build ID;
 * - the stylesheets, so that page renders styled. Other build assets (scripts, fonts)
 *   are cached on first use rather than precached: precaching every chunk would
 *   download ~1 MB on a visitor's first page, on mobile data.
 *
 * Only `src/lib/env.ts`-validated public values and the commit are inlined.
 */
import { existsSync } from "node:fs";
import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

import { LOCALES } from "../src/lib/config";
import { routing } from "../src/lib/i18n/routing";
import { resolveCommitSha } from "../src/lib/observability/commit-sha";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const OUTPUT = "public/sw.js";

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

async function main() {
  const { serverEnv, publicEnv } = await import("../src/lib/env");
  const buildId = (await readFile(".next/BUILD_ID", "utf8")).trim();
  const offlinePages = Object.fromEntries(
    LOCALES.map((locale) => [locale, `/${locale}${routing.pathnames["/offline"][locale]}`]),
  );
  const stylesheets = (await listFiles(".next/static"))
    .filter((file) => file.endsWith(".css"))
    .map(
      (file) => `/_next/static/${path.relative(".next/static", file).split(path.sep).join("/")}`,
    );
  // Everything the offline pages load (scripts, client-component chunks named in their
  // inline router data, fonts), so they hydrate offline instead of failing on a chunk.
  const offlineAssets = new Set<string>();
  for (const locale of LOCALES) {
    const html = await readFile(`.next/server/app/${locale}/offline.html`, "utf8");
    for (const match of html.replaceAll("\\/", "/").matchAll(/\/_next\/static\/[\w./-]+/g))
      offlineAssets.add(match[0]);
  }
  const assets = [...new Set([...stylesheets, ...offlineAssets])].sort();
  const manifest = [
    ...Object.values(offlinePages).map((url) => ({ url, revision: buildId })),
    // Hashed file names: the URL is the revision.
    ...assets.map((url) => ({ url, revision: null })),
  ];

  let bytes = 0;
  for (const url of assets)
    bytes += gzipSync(
      await readFile(path.join(".next/static", url.slice("/_next/static/".length))),
    ).byteLength;

  await rm(OUTPUT, { force: true });
  await build({
    entryPoints: ["src/sw/index.ts"],
    outfile: OUTPUT,
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "none",
    define: {
      // Serwist's development logging paths read NODE_ENV; the worker has no `process`.
      "process.env.NODE_ENV": JSON.stringify("production"),
      "self.__SW_MANIFEST": JSON.stringify(manifest),
      "self.__SW_OFFLINE_PAGES": JSON.stringify(offlinePages),
      "process.env.NEXT_PUBLIC_SENTRY_DSN": JSON.stringify(publicEnv.NEXT_PUBLIC_SENTRY_DSN ?? ""),
      "process.env.NEXT_PUBLIC_APP_ENV": JSON.stringify(serverEnv.APP_ENV),
      "process.env.APP_COMMIT_SHA": JSON.stringify(resolveCommitSha()),
    },
  });
  const size = (await readFile(OUTPUT)).byteLength;
  console.log(
    `Service worker: ${OUTPUT}, ${(size / 1024).toFixed(1)} KiB; ${manifest.length} precache entries, assets ${(bytes / 1024).toFixed(0)} KiB gzip`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
