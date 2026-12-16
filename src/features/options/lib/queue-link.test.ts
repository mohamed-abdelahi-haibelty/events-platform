import { describe, expect, test } from "vitest";

import { OPTION_OUTCOMES, outcomeHolds, queueParamsSchema, queueQuery } from "./queue-link";
import { OPTION_STATUSES } from "./status";

describe("the way back to the options queue", () => {
  test("keeps the tab, search and page, and leaves out the defaults", () => {
    expect(queueQuery(queueParamsSchema.parse({}))).toEqual({});
    expect(queueQuery(queueParamsSchema.parse({ tab: "todo", back: "1" }))).toEqual({});
    expect(
      queueQuery(queueParamsSchema.parse({ tab: "closed", q: " pod ", cursor: "abc", back: "1" })),
    ).toEqual({ tab: "closed", q: "pod", cursor: "abc", back: "1" });
  });

  test("anything else in the address is ignored", () => {
    expect(
      queueQuery(queueParamsSchema.parse({ tab: "x", q: "a".repeat(200), back: "yes" })),
    ).toEqual({});
  });

  test("an outcome is announced only in the state it leaves", () => {
    const holds = OPTION_OUTCOMES.map((outcome) => [
      outcome,
      OPTION_STATUSES.filter((status) => outcomeHolds(outcome, status)),
    ]);
    expect(Object.fromEntries(holds)).toEqual({
      activated: ["active"],
      deal: ["active"],
      called: ["requested", "quoted", "accepted", "paid"],
      closed: ["cancelled"],
      deactivated: ["deactivated"],
    });
  });
});
