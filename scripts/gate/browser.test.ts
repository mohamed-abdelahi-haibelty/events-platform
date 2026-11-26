import { describe, expect, it } from "vitest";

import { browserInputs, specFiles, specOutcomes, type JsonReport } from "./browser";
import { inputKey, type Snapshot } from "./inputs";

function state(files: Record<string, string>): Snapshot {
  const entries = Object.entries(files).sort();
  return { files: new Map(entries), mtimes: new Map(entries.map(([f]) => [f, 0])), text: "" };
}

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

describe("browser result keys", () => {
  const base: Record<string, string> = {
    "tests/e2e/cards.spec.ts": "reads the seeded card template",
    "tests/e2e/registration.spec.ts": "registers a participant",
    "tests/e2e/helpers/auth.ts": "signs in",
    "tests/e2e/fixtures/card.png": "png",
    "tests/helpers/calendar-fixtures.ts": "seeds calendar events",
    "src/db/seed-data.ts": "reference data",
    "src/db/migrations/0001_init.sql": "create table",
    "src/features/cards/lib/template.ts": "template",
    "src/features/cards/lib/template.test.ts": "unit test",
    "playwright.config.ts": "config",
    "docs/cards.md": "docs",
  };
  const key = (files: Record<string, string>) => inputKey(state(files), browserInputs, ["env"]);

  // Journeys share one seeded database in a run, so a pass of one spec is only valid
  // together with the exact content of every other spec and everything that shapes the data.
  it.each([
    ["another spec (it may now change shared rows)", "tests/e2e/registration.spec.ts"],
    ["the seed data", "src/db/seed-data.ts"],
    ["a migration", "src/db/migrations/0001_init.sql"],
    ["a shared browser helper", "tests/e2e/helpers/auth.ts"],
    ["a browser fixture", "tests/e2e/fixtures/card.png"],
    ["a database seeding helper", "tests/helpers/calendar-fixtures.ts"],
    ["the Playwright configuration", "playwright.config.ts"],
    ["application code", "src/features/cards/lib/template.ts"],
  ])("a change to %s invalidates every spec's result", (_label, file) => {
    expect(key({ ...base, [file]: "changed" })).not.toBe(key(base));
  });

  it("a new spec file or a new migration invalidates every spec's result", () => {
    expect(key({ ...base, "tests/e2e/new.spec.ts": "x" })).not.toBe(key(base));
    expect(key({ ...base, "src/db/migrations/0002_x.sql": "x" })).not.toBe(key(base));
  });

  it("unit tests and documentation do not affect browser results", () => {
    expect(key({ ...base, "src/features/cards/lib/template.test.ts": "changed" })).toBe(key(base));
    expect(key({ ...base, "docs/cards.md": "changed" })).toBe(key(base));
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
