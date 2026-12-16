import { describe, expect, test } from "vitest";

import { EDITOR_STEPS, editorStepOf, stepProgress, stepState } from "./editor-steps";

test("the editor has four steps before the review", () => {
  expect(EDITOR_STEPS).toEqual(["basics", "schedule", "registration", "details", "review"]);
});

describe("editorStepOf", () => {
  test.each([
    ["basics", "basics"],
    ["schedule", "schedule"],
    ["registration", "registration"],
    ["details", "details"],
    ["review", "review"],
    // Addresses of the former eight steps lead to the step that now holds them.
    ["media", "basics"],
    ["questions", "registration"],
    ["programme", "details"],
    ["sponsors", "details"],
    [undefined, "basics"],
    ["unknown", "basics"],
  ])("%s → %s", (param, step) => {
    expect(editorStepOf(param)).toBe(step);
  });
});

describe("stepProgress", () => {
  test("with nothing missing, counts the steps behind and the minutes still ahead", () => {
    expect(stepProgress("basics")).toEqual({ index: 1, total: 4, percent: 0, minutesLeft: 12 });
    expect(stepProgress("schedule")).toEqual({ index: 2, total: 4, percent: 25, minutesLeft: 8 });
    expect(stepProgress("registration")).toEqual({
      index: 3,
      total: 4,
      percent: 50,
      minutesLeft: 6,
    });
    expect(stepProgress("details")).toEqual({ index: 4, total: 4, percent: 75, minutesLeft: 3 });
    expect(stepProgress("review")).toEqual({ index: 4, total: 4, percent: 100, minutesLeft: 0 });
  });

  test("a step behind with missing items does not count as done", () => {
    const missing = { basics: 5, schedule: 2 };
    expect(stepProgress("registration", missing).percent).toBe(0);
    expect(stepProgress("details", missing).percent).toBe(25);
    // The review is never 100 % while something is missing.
    expect(stepProgress("review", missing).percent).toBe(50);
    expect(stepProgress("review", { details: 1 }).percent).toBe(75);
  });
});

describe("a listing judged as a whole (added by the team, or already sent)", () => {
  test("progress is what is complete, wherever the reader is", () => {
    expect(stepProgress("basics", {}, true)).toMatchObject({ percent: 100, minutesLeft: 0 });
    expect(stepProgress("basics", { schedule: 2 }, true).percent).toBe(75);
    expect(stepProgress("review", { schedule: 2 }, true).percent).toBe(75);
  });

  test("every other step is ticked or missing, ahead as well as behind", () => {
    const missing = { details: 1 };
    expect(stepState("registration", "basics", missing, true)).toBe("done");
    expect(stepState("details", "basics", missing, true)).toBe("missing");
    expect(stepState("basics", "basics", missing, true)).toBe("current");
    expect(stepState("review", "basics", missing, true)).toBe("upcoming");
  });
});

describe("stepState", () => {
  test("ticks only the steps behind with nothing missing", () => {
    const missing = { basics: 3 };
    expect(stepState("basics", "schedule", missing)).toBe("missing");
    expect(stepState("schedule", "schedule", missing)).toBe("current");
    expect(stepState("registration", "schedule", missing)).toBe("upcoming");
    expect(stepState("schedule", "review", missing)).toBe("done");
    expect(stepState("basics", "review", missing)).toBe("missing");
    expect(stepState("review", "review", missing)).toBe("current");
  });

  test("a step ahead stays upcoming even with missing items", () => {
    expect(stepState("schedule", "basics", { schedule: 2 })).toBe("upcoming");
  });
});
