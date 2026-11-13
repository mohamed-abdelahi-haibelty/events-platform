import { describe, expect, test } from "vitest";

import { planMerge, resolveMerged } from "./merge";

const entry = (id: string, mergedIntoId: string | null = null) => ({
  id,
  slug: `slug-${id}`,
  mergedIntoId,
});

describe("resolveMerged", () => {
  test("an entry that was not merged resolves to itself without a redirect", () => {
    const entries = [entry("a"), entry("b")];
    expect(resolveMerged("slug-a", entries)).toEqual({
      status: "found",
      entry: entries[0],
      isRedirect: false,
    });
  });

  test("a merged slug resolves to its target with a redirect", () => {
    const entries = [entry("old", "new"), entry("new")];
    expect(resolveMerged("slug-old", entries)).toEqual({
      status: "found",
      entry: entries[1],
      isRedirect: true,
    });
  });

  test("follows a chain of merges to the final entry", () => {
    const entries = [entry("a", "b"), entry("b", "c"), entry("c")];
    const result = resolveMerged("slug-a", entries);
    expect(result).toMatchObject({ status: "found", entry: { id: "c" }, isRedirect: true });
  });

  test("an unknown slug or a missing target is not found", () => {
    expect(resolveMerged("nope", [entry("a")])).toEqual({ status: "not_found" });
    expect(resolveMerged("slug-a", [entry("a", "gone")])).toEqual({ status: "not_found" });
  });

  test("a merge cycle in the data is reported instead of looping", () => {
    const entries = [entry("a", "b"), entry("b", "a")];
    expect(() => resolveMerged("slug-a", entries)).toThrow(/cycle/);
  });
});

describe("planMerge", () => {
  const candidate = (id: string, kind: "domain" | "city", mergedIntoId: string | null = null) => ({
    id,
    kind,
    mergedIntoId,
  });

  test("accepts two unmerged entries of the same kind", () => {
    const entries = [candidate("a", "domain"), candidate("b", "domain")];
    expect(planMerge("a", "b", entries)).toEqual({
      ok: true,
      kind: "domain",
      sourceId: "a",
      targetId: "b",
    });
  });

  test("accepts a source that other merged entries already point at", () => {
    const entries = [candidate("x", "city", "a"), candidate("a", "city"), candidate("b", "city")];
    expect(planMerge("a", "b", entries)).toMatchObject({ ok: true });
  });

  test("refuses to merge an entry into itself", () => {
    expect(planMerge("a", "a", [candidate("a", "domain")])).toEqual({
      ok: false,
      reason: "same_entry",
    });
  });

  test("refuses an unknown source or target", () => {
    const entries = [candidate("a", "domain")];
    expect(planMerge("a", "zzz", entries)).toEqual({ ok: false, reason: "not_found" });
    expect(planMerge("zzz", "a", entries)).toEqual({ ok: false, reason: "not_found" });
  });

  test("refuses to merge a domain into a city", () => {
    const entries = [candidate("a", "domain"), candidate("b", "city")];
    expect(planMerge("a", "b", entries)).toEqual({ ok: false, reason: "different_kind" });
  });

  test("refuses a source that was already merged", () => {
    const entries = [
      candidate("a", "domain", "c"),
      candidate("b", "domain"),
      candidate("c", "domain"),
    ];
    expect(planMerge("a", "b", entries)).toEqual({ ok: false, reason: "source_merged" });
  });

  test("refuses a target that was merged elsewhere", () => {
    const entries = [
      candidate("a", "domain"),
      candidate("b", "domain", "c"),
      candidate("c", "domain"),
    ];
    expect(planMerge("a", "b", entries)).toEqual({ ok: false, reason: "target_merged" });
  });

  test("refuses a target whose merge points at a missing entry", () => {
    const entries = [candidate("a", "domain"), candidate("b", "domain", "gone")];
    expect(planMerge("a", "b", entries)).toEqual({ ok: false, reason: "target_merged" });
  });

  test("refuses a merge that would create a cycle", () => {
    const entries = [candidate("a", "domain"), candidate("b", "domain", "a")];
    expect(planMerge("a", "b", entries)).toEqual({ ok: false, reason: "cycle" });
  });
});
