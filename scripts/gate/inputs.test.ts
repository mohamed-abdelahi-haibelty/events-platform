import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  environmentFacts,
  inputKey,
  isBrowserOnly,
  isBuildInput,
  isDoc,
  isGateInfrastructure,
  repositoryFiles,
  sameTree,
  type Snapshot,
} from "./inputs";

function state(files: Record<string, string>, text = "", mtime = 0): Snapshot {
  const entries = Object.entries(files).sort();
  return {
    files: new Map(entries),
    mtimes: new Map(entries.map(([file]) => [file, mtime])),
    text,
  };
}
const srcOnly = (file: string) => file.startsWith("src/");

describe("inputKey", () => {
  const base = { "src/a.ts": "1", "src/b.ts": "2", "docs/x.md": "3" };

  it("changes when an input's content, an input's path or a fact changes", () => {
    const key = inputKey(state(base), srcOnly, ["node 24"]);
    expect(inputKey(state({ ...base, "src/a.ts": "9" }), srcOnly, ["node 24"])).not.toBe(key);
    const renamed = { "src/c.ts": "1", "src/b.ts": "2", "docs/x.md": "3" };
    expect(inputKey(state(renamed), srcOnly, ["node 24"])).not.toBe(key);
    expect(inputKey(state({ ...base, "src/new.ts": "0" }), srcOnly, ["node 24"])).not.toBe(key);
    expect(inputKey(state(base), srcOnly, ["node 25"])).not.toBe(key);
  });

  it("ignores files outside the step's inputs", () => {
    const key = inputKey(state(base), srcOnly, []);
    expect(inputKey(state({ ...base, "docs/x.md": "changed" }), srcOnly, [])).toBe(key);
  });

  it("always includes the lockfile, manifests and the gate's own code", () => {
    const none = () => false;
    for (const file of [
      "pnpm-lock.yaml",
      "package.json",
      "scripts/verify.ts",
      "scripts/gate/inputs.ts",
    ]) {
      expect(inputKey(state({ [file]: "a" }), none, [])).not.toBe(
        inputKey(state({ [file]: "b" }), none, []),
      );
    }
    // The gate's tests are not part of other checks' keys.
    expect(inputKey(state({ "scripts/gate/inputs.test.ts": "a" }), none, [])).toBe(
      inputKey(state({ "scripts/gate/inputs.test.ts": "b" }), none, []),
    );
  });
});

describe("file classes", () => {
  it("treats tests, test tooling and docs as outside the build", () => {
    for (const file of [
      "src/features/events/lib/visibility.test.ts",
      "tests/e2e/smoke.spec.ts",
      "tests/helpers/db.ts",
      "vitest.config.mts",
      "playwright.config.ts",
      "playwright.observability.config.ts",
      "lighthouserc.cjs",
      "eslint.config.mjs",
      "docs/development.md",
      "README.md",
    ]) {
      expect(isBuildInput(file), file).toBe(false);
    }
    for (const file of [
      "src/app/[locale]/page.tsx",
      "src/messages/fr.json",
      "public/icon.png",
      "next.config.ts",
      "tsconfig.json",
      "scripts/build-service-worker.ts",
      "scripts/start-e2e.ts",
      "pnpm-lock.yaml",
    ]) {
      expect(isBuildInput(file), file).toBe(true);
    }
  });

  it("separates browser-only files and documentation", () => {
    expect(isBrowserOnly("tests/e2e/helpers/auth.ts")).toBe(true);
    expect(isBrowserOnly("tests/observability/telemetry.spec.ts")).toBe(true);
    expect(isBrowserOnly("tests/helpers/db.ts")).toBe(false);
    expect(isBrowserOnly("tests/integration/auth.test.ts")).toBe(false);
    expect(isDoc("docs/a.png")).toBe(true);
    expect(isDoc("src/a.ts")).toBe(false);
  });

  // Unit and integration results are reused across browser-only changes. That is only
  // safe while no Vitest-run file imports browser-only code.
  it("no unit or integration code imports browser-only files", () => {
    const vitestFiles = repositoryFiles().filter(
      (file) =>
        /\.[cm]?[jt]sx?$/.test(file) &&
        !isBrowserOnly(file) &&
        (file.startsWith("src/") || file.startsWith("tests/") || file.startsWith("scripts/")),
    );
    const offenders = vitestFiles.filter((file) =>
      /from\s+["'][^"']*tests\/(e2e|observability|load|deployment)\//.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });

  // Build and browser results are reused across test-file changes. That is only safe while
  // the code the build compiles imports no test file and nothing under tests/. (Scripts
  // that seed test data, such as prepare-test-db.ts, may: the checks that run them have
  // tests/helpers in their keys.)
  it("the built application imports no test file", () => {
    const built = repositoryFiles().filter(
      (file) =>
        /\.[cm]?[jt]sx?$/.test(file) &&
        isBuildInput(file) &&
        (file.startsWith("src/") ||
          ["next.config.ts", "scripts/build-service-worker.ts"].includes(file)),
    );
    const offenders = built.filter((file) =>
      /from\s+["'][^"']*(\.(test|spec)(\.[cm]?[jt]sx?)?["']|tests\/)/.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });
});

describe("isGateInfrastructure", () => {
  it("covers the gate, its selection logic, dependencies and test infrastructure", () => {
    for (const file of [
      "scripts/verify.ts",
      "scripts/gate/inputs.ts",
      "scripts/related.ts",
      "package.json",
      "pnpm-lock.yaml",
      "vitest.config.mts",
      "playwright.config.ts",
      "tests/setup-integration.ts",
      "tests/helpers/db.ts",
      "scripts/prepare-test-db.ts",
    ]) {
      expect(isGateInfrastructure(file), file).toBe(true);
    }
    for (const file of [
      "src/app/page.tsx",
      "tests/e2e/cards.spec.ts",
      "scripts/gate/inputs.test.ts",
    ]) {
      expect(isGateInfrastructure(file), file).toBe(false);
    }
  });
});

describe("environmentFacts", () => {
  const tree = state({}, "reads process.env.TEST_DATABASE_URL and APP_ENV");

  it("covers variables the repository refers to, by value hash only", () => {
    const facts = environmentFacts(tree, { TEST_DATABASE_URL: "a", APP_ENV: "test" });
    expect(environmentFacts(tree, { TEST_DATABASE_URL: "b", APP_ENV: "test" })).not.toEqual(facts);
    expect(facts.join("\n")).not.toContain("TEST_DATABASE_URL=a");
  });

  it("holds only for the UTC day it was recorded", () => {
    const day = (iso: string) => environmentFacts(tree, {}, new Date(iso));
    expect(day("2026-11-25T08:00:00Z")).toEqual(day("2026-11-25T23:59:00Z"));
    expect(day("2026-11-25T23:59:00Z")).not.toEqual(day("2026-11-26T00:00:00Z"));
  });

  it("ignores variables the repository never names", () => {
    expect(environmentFacts(tree, { APP_ENV: "test", TERM_SESSION_ID: "1" })).toEqual(
      environmentFacts(tree, { APP_ENV: "test", TERM_SESSION_ID: "2" }),
    );
  });
});

describe("sameTree", () => {
  it("detects added, removed and changed files", () => {
    const before = state({ a: "1", b: "2" });
    expect(sameTree(before, state({ a: "1", b: "2" }))).toBe(true);
    expect(sameTree(before, state({ a: "1", b: "3" }))).toBe(false);
    expect(sameTree(before, state({ a: "1" }))).toBe(false);
    expect(sameTree(before, state({ a: "1", b: "2", c: "3" }))).toBe(false);
  });

  it("detects a file rewritten with its original content (an edit then a revert)", () => {
    expect(sameTree(state({ a: "1" }), state({ a: "1" }, "", 5))).toBe(false);
  });
});
