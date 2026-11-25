/**
 * Per-spec-file reuse of browser results.
 *
 * A spec file's result depends on the application build, its own content, every shared
 * browser helper and fixture (anything under tests/e2e that is not another spec file),
 * the shared test helpers that seed the database, the Playwright configuration and the
 * environment facts (browser binaries, database server). Another spec file's content is
 * not an input: specs share only the seeded database, which every run re-creates from
 * inputs above, and run in no fixed order, so a dependency between spec files would
 * already be a flaky test.
 */
import { inside, isBuildInput, type Predicate } from "./inputs";

const SPEC = /\.(spec|test)\.[cm]?[jt]sx?$/;
export const E2E_DIR = "tests/e2e";

export function specFiles(files: Iterable<string>): string[] {
  return [...files].filter((file) => inside(file, E2E_DIR) && SPEC.test(file)).sort();
}

export function specInputs(spec: string): Predicate {
  return (file) =>
    file === spec ||
    (inside(file, E2E_DIR) && !SPEC.test(file)) ||
    inside(file, "tests/helpers") ||
    file === "playwright.config.ts" ||
    isBuildInput(file);
}

type JsonTest = { status: "expected" | "unexpected" | "flaky" | "skipped" };
type JsonSpec = { file: string; tests: JsonTest[] };
type JsonSuite = { file?: string; specs?: JsonSpec[]; suites?: JsonSuite[] };
export type JsonReport = { suites?: JsonSuite[]; errors?: unknown[] };
export type SpecOutcome = { ok: boolean; tests: number; skipped: number };

/**
 * Outcome per spec file (paths relative to the repository). A file passes when none of
 * its tests failed or needed a retry; the caller treats a requested file that reported
 * nothing as failed. Any run-level error (server start, a spec that does not load)
 * leaves every file unproven.
 */
export function specOutcomes(report: JsonReport): Map<string, SpecOutcome> {
  const outcomes = new Map<string, SpecOutcome>();
  if (report.errors?.length) return outcomes;
  const visit = (suite: JsonSuite) => {
    for (const spec of suite.specs ?? []) {
      const file = `${E2E_DIR}/${spec.file}`;
      const outcome = outcomes.get(file) ?? { ok: true, tests: 0, skipped: 0 };
      for (const test of spec.tests) {
        if (test.status === "skipped") outcome.skipped++;
        else outcome.tests++;
        if (test.status === "unexpected" || test.status === "flaky") outcome.ok = false;
      }
      outcomes.set(file, outcome);
    }
    for (const child of suite.suites ?? []) visit(child);
  };
  for (const suite of report.suites ?? []) visit(suite);
  return outcomes;
}
