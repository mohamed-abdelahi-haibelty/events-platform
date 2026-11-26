import { describe, expect, it } from "vitest";

import {
  countTests,
  emptyStore,
  findPass,
  formatSummary,
  recordFailure,
  recordPass,
  verdict,
  type Outcome,
} from "./results";

const at = new Date("2026-11-25T20:00:00Z");

describe("result store", () => {
  it("reuses a pass only for the identical key", () => {
    const store = emptyStore();
    recordPass(store, "unit", "k1", at);
    expect(findPass(store, "unit", "k1")).toBeDefined();
    expect(findPass(store, "unit", "k2")).toBeUndefined();
    expect(findPass(store, "lint", "k1")).toBeUndefined();
  });

  it("keeps a few earlier states, so a revert is reused", () => {
    const store = emptyStore();
    for (const key of ["a", "b", "c"]) recordPass(store, "build", key, at);
    expect(findPass(store, "build", "a")).toBeDefined();
    for (const key of ["d", "e"]) recordPass(store, "build", key, at);
    expect(findPass(store, "build", "a")).toBeUndefined();
  });

  it("never keeps a pass for inputs that then failed", () => {
    const store = emptyStore();
    recordPass(store, "browser x", "k", at);
    recordFailure(store, "browser x", "k");
    expect(findPass(store, "browser x", "k")).toBeUndefined();
  });

  it("reports a pass after a failure with identical inputs as possibly flaky, once", () => {
    const store = emptyStore();
    recordFailure(store, "browser x", "k");
    expect(recordPass(store, "browser x", "k", at)).toBe(true);
    expect(recordPass(store, "browser x", "k", at)).toBe(false);
    recordFailure(store, "browser x", "other");
    expect(recordPass(store, "browser x", "k2", at)).toBe(false);
  });
});

describe("verdict", () => {
  const pass: Outcome = { status: "pass", seconds: 1 };
  const reused: Outcome = { status: "reused", seconds: 0 };
  const clean = { interrupted: false, treeChanged: false };

  it("passes only when every planned check passed now or has a valid reused pass", () => {
    expect(verdict([pass, reused], clean)).toBe("PASSED");
    expect(verdict([pass, { status: "not run", seconds: 0 }], clean)).toBe("FAILED");
    expect(verdict([pass, { status: "FAIL", seconds: 1 }], clean)).toBe("FAILED");
    expect(verdict([], clean)).toBe("FAILED");
  });

  it("never passes an interrupted run or one whose sources changed meanwhile", () => {
    expect(verdict([pass], { interrupted: true, treeChanged: false })).toBe("INTERRUPTED");
    expect(verdict([pass], { interrupted: false, treeChanged: true })).toBe("FAILED");
  });
});

describe("countTests", () => {
  it("reads Vitest and Playwright totals", () => {
    expect(countTests(" Test Files  183 passed (183)\n      Tests  1951 passed (1951)\n")).toBe(
      1951,
    );
    expect(countTests("      Tests  2 failed | 1949 passed (1951)\n")).toBe(1951);
    expect(countTests("  1 failed\n  9 passed (1.7m)\n")).toBe(10);
    expect(countTests("Found 0 errors.")).toBeUndefined();
  });
});

describe("formatSummary", () => {
  const run = {
    at: at.toISOString(),
    level: "verify, resume",
    verdict: "PASSED" as const,
    seconds: 42,
    revision: "abc1234+uncommitted",
    treeChanged: false,
  };

  it("separates checks run now from results reused from earlier runs", () => {
    const text = formatSummary({
      ...run,
      steps: [
        { name: "unit", status: "pass", seconds: 40, tests: 1951 },
        { name: "build", status: "reused", seconds: 0, note: "reused: passed earlier" },
        {
          name: "browser",
          status: "pass",
          seconds: 9,
          tests: 4,
          reusedSpecs: { reused: 42, total: 43 },
        },
      ],
    });
    const [head, ...lines] = text.split("\n");
    expect(head).toBe(
      "PASSED in 42s (verify, resume) · fresh: 2 checks, 1955 tests · reused: 1 checks, 42 of 43 browser spec files · rev abc1234+uncommitted · 2026-11-25 20:00 UTC",
    );
    expect(lines[0]).toMatch(/unit\s+pass\s+40s\s+1951 tests/);
    expect(lines[1]).toMatch(/build\s+reused\s+0s\s+reused: passed earlier/);
    expect(lines.at(-1)).toMatch(/^ {2}Reused: passed in an earlier run with identical inputs/);
  });

  it("says when nothing was reused", () => {
    const text = formatSummary({ ...run, steps: [{ name: "unit", status: "pass", seconds: 1 }] });
    expect(text.split("\n")[0]).toContain("· reused: none ·");
    expect(text).not.toContain("Reused: passed");
  });
});
