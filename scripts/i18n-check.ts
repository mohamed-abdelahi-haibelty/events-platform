/**
 * `pnpm i18n:check`: the three catalogues have the same keys, no empty value, and no
 * key that the source never reads. Runs in `pnpm check` and in CI.
 */
import { globSync, readFileSync } from "node:fs";

import { LOCALES } from "../src/lib/config";
import { checkTranslations, SHARED_NAMESPACES } from "./i18n-catalogues";

const NOT_APPLICATION_SOURCE = /\.test\.tsx?$|\.d\.ts$|\.d\.json\.ts$/;

const catalogues = Object.fromEntries(
  LOCALES.map((locale) => [
    locale,
    JSON.parse(readFileSync(`src/messages/${locale}.json`, "utf8")) as unknown,
  ]),
);

const sources = globSync("src/**/*.{ts,tsx}")
  .filter((file) => !NOT_APPLICATION_SOURCE.test(file))
  .sort()
  .map((file) => ({ file, text: readFileSync(file, "utf8") }));

const problems = checkTranslations({ catalogues, sources, sharedNamespaces: SHARED_NAMESPACES });

if (problems.length > 0) {
  console.error(`Translation check failed (${problems.length}):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.info(
  `Translation catalogues OK: ${LOCALES.join(", ")} match, ${sources.length} source files scanned.`,
);
