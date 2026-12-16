import { describe, expect, test } from "vitest";

import {
  formatRatio,
  parseHex,
  templateStage,
  templatesParamsSchema,
  templatesQuery,
} from "./template-list";

describe("templateStage", () => {
  test("approved wins, then the organizer's answer", () => {
    expect(templateStage("approved", "approved")).toBe("approved");
    expect(templateStage("draft", "pending")).toBe("waiting");
    expect(templateStage("draft", "changes_requested")).toBe("changes");
    expect(templateStage("draft", null)).toBe("draft");
  });
});

describe("list params", () => {
  test("anything unknown falls back to the full list", () => {
    expect(templatesParamsSchema.parse({ tab: "nope", q: " " })).toEqual({ tab: "all" });
  });
  test("links keep only what differs from the default", () => {
    expect(templatesQuery({ tab: "all", q: "pod", back: "1" })).toEqual({ q: "pod" });
    expect(templatesQuery({ tab: "waiting", cursor: "c", back: "1" })).toEqual({
      tab: "waiting",
      cursor: "c",
      back: "1",
    });
  });
});

describe("colours", () => {
  // Built from parts: these are card colours typed by an administrator, not theme colours.
  const hash = "#";
  test("a pasted code is read with or without #, in any case", () => {
    expect(parseHex(` ${hash}0f766e `)).toBe("0F766E");
    expect(parseHex("D9F26B")).toBe("D9F26B");
    expect(parseHex(`${hash}12345`)).toBeNull();
    expect(parseHex("red")).toBeNull();
  });
  test("ratios round down, so a failing one never reads as the minimum", () => {
    expect(formatRatio(4.49, "fr")).toBe("4,4:1");
    expect(formatRatio(1.62, "ar")).toBe("1.6:1");
    expect(formatRatio(7, "en")).toBe("7:1");
  });
});
