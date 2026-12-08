import { describe, expect, test } from "vitest";

import { EDITOR_STEPS, editorStepOf, stepProgress } from "./editor-steps";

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
  test("counts finished steps and the minutes still ahead", () => {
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
});
