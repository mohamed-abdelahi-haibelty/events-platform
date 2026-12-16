import { describe, expect, test } from "vitest";

import { optionCallOutcome } from "@/db/schema/options";

import { CALL_OUTCOMES, callState, type CallFacts } from "./calls";

const NOW = new Date("2026-12-16T10:00:00Z");
const TODAY = "2026-12-16";
const facts = (change: Partial<CallFacts>): CallFacts => ({
  requestedAt: new Date("2026-12-16T08:00:00Z"),
  lastCallAt: null,
  followUpOn: null,
  ...change,
});

describe("where a waiting request stands", () => {
  test.each([
    ["asked this morning", {}, "waiting"],
    ["asked exactly a day ago", { requestedAt: new Date("2026-12-15T10:00:00Z") }, "waiting"],
    ["asked more than a day ago", { requestedAt: new Date("2026-12-15T09:59:59Z") }, "late"],
    [
      "called, however old the request",
      {
        requestedAt: new Date("2026-12-01T10:00:00Z"),
        lastCallAt: new Date("2026-12-15T10:00:00Z"),
      },
      "called",
    ],
    ["follow-up today", { followUpOn: "2026-12-16" }, "due"],
    ["follow-up passed", { followUpOn: "2026-12-10" }, "due"],
    ["follow-up later", { followUpOn: "2026-12-20", lastCallAt: NOW }, "planned"],
  ] as const)("%s: %s → %s", (_, change, expected) => {
    expect(callState(facts(change), NOW, TODAY)).toBe(expected);
  });

  test("the outcomes are the database's", () => {
    expect(optionCallOutcome.enumValues).toEqual([...CALL_OUTCOMES]);
  });
});
