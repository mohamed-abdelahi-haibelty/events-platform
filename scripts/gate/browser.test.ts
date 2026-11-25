import { describe, expect, it } from "vitest";

import { specFiles, specInputs, specOutcomes, type JsonReport } from "./browser";

describe("specFiles", () => {
  it("lists spec files under tests/e2e only", () => {
    expect(
      specFiles([
        "tests/e2e/smoke.spec.ts",
        "tests/e2e/helpers/auth.ts",
        "tests/e2e/fixtures/a.json",
        "tests/observability/telemetry.spec.ts",
        "src/a.test.ts",
      ]),
    ).toEqual(["tests/e2e/smoke.spec.ts"]);
  });
});

describe("specInputs", () => {
  const inputs = specInputs("tests/e2e/cards.spec.ts");

  it("covers the spec, shared browser helpers and fixtures, seeding helpers, config and the build", () => {
    for (const file of [
      "tests/e2e/cards.spec.ts",
      "tests/e2e/helpers/auth.ts",
      "tests/e2e/fixtures/card.png",
      "tests/helpers/calendar-fixtures.ts",
      "playwright.config.ts",
      "src/features/cards/lib/template.ts",
      "src/db/seed-data.ts",
      "scripts/prepare-test-db.ts",
      "public/fonts/x.woff2",
    ]) {
      expect(inputs(file), file).toBe(true);
    }
  });

  it("excludes other spec files, unit tests and docs", () => {
    for (const file of [
      "tests/e2e/auth.spec.ts",
      "src/features/cards/lib/template.test.ts",
      "docs/cards.md",
    ]) {
      expect(inputs(file), file).toBe(false);
    }
  });
});

describe("specOutcomes", () => {
  const report: JsonReport = {
    suites: [
      {
        file: "cards.spec.ts",
        specs: [{ file: "cards.spec.ts", tests: [{ status: "expected" }, { status: "skipped" }] }],
        suites: [{ specs: [{ file: "cards.spec.ts", tests: [{ status: "expected" }] }] }],
      },
      {
        file: "auth.spec.ts",
        specs: [{ file: "auth.spec.ts", tests: [{ status: "unexpected" }] }],
      },
      { file: "pwa.spec.ts", specs: [{ file: "pwa.spec.ts", tests: [{ status: "flaky" }] }] },
      {
        file: "only-skips.spec.ts",
        specs: [{ file: "only-skips.spec.ts", tests: [{ status: "skipped" }] }],
      },
    ],
  };

  it("passes a file only when none of its tests failed or needed a retry", () => {
    const outcomes = specOutcomes(report);
    expect(outcomes.get("tests/e2e/cards.spec.ts")).toEqual({ ok: true, tests: 2, skipped: 1 });
    expect(outcomes.get("tests/e2e/auth.spec.ts")?.ok).toBe(false);
    expect(outcomes.get("tests/e2e/pwa.spec.ts")?.ok).toBe(false);
    expect(outcomes.get("tests/e2e/only-skips.spec.ts")?.ok).toBe(true);
  });

  it("proves nothing when the run itself reported an error", () => {
    expect(specOutcomes({ ...report, errors: [{ message: "webServer failed" }] }).size).toBe(0);
    expect(specOutcomes({}).size).toBe(0);
  });
});
