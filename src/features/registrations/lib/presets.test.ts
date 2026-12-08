import { describe, expect, it } from "vitest";

import { questionEditIssues } from "./question-edits";
import { questionListIssues } from "./question-list";
import {
  presetOrder,
  presetQuestions,
  QUESTION_PRESETS,
  suggestedPreset,
  type QuestionPresetName,
} from "./presets";

let n = 0;
const newId = () => `id-${(n += 1)}`;

describe("student forum preset", () => {
  const preset = QUESTION_PRESETS.studentForum;

  it("reproduces the MauriSup example: level, field of study, programmes of interest", () => {
    const questions = presetQuestions(preset, newId, false);
    expect(questions.map((question) => [question.kind, question.label.en])).toEqual([
      ["single_choice", "Level of study"],
      ["single_choice", "Field of study"],
      ["multiple_choice", "Programmes you are interested in"],
    ]);
    expect(preset.profileFields).toEqual(["phone", "city"]);
  });

  it("is a valid list in each content language", () => {
    for (const locale of ["fr", "ar", "en"] as const)
      expect(questionListIssues(presetQuestions(preset, newId, false), locale)).toEqual([]);
  });

  it("gives every question and option a new id", () => {
    const questions = presetQuestions(preset, newId, false);
    const ids = questions.flatMap((question) => [
      question.id,
      ...question.options.map((option) => option.id),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("adds only optional questions once people registered", () => {
    const added = presetQuestions(preset, newId, true);
    expect(added.every((question) => !question.isRequired)).toBe(true);
    expect(questionEditIssues([], added, true)).toEqual([]);
  });
});

describe("templates by event type", () => {
  it.each([
    ["forum", "studentForum"],
    ["salon-exposition", "general"],
    ["conference", "conference"],
    ["seminaire", "conference"],
    ["atelier-formation", "workshop"],
    ["concours-hackathon", "hackathon"],
    ["festival", "general"],
    ["networking", "general"],
    ["ceremonie", "general"],
    [null, "general"],
    ["a-new-type", "general"],
  ])("suggests a template for %s", (slug, name) => {
    expect(suggestedPreset(slug)).toBe(name);
  });

  it("lists the suggested template first, each template once", () => {
    const order = presetOrder("atelier-formation");
    expect(order[0]).toBe("workshop");
    expect([...order].sort()).toEqual(Object.keys(QUESTION_PRESETS).sort());
  });

  it.each(Object.keys(QUESTION_PRESETS) as QuestionPresetName[])(
    "%s is a valid list in each content language",
    (name) => {
      for (const locale of ["fr", "ar", "en"] as const)
        expect(
          questionListIssues(presetQuestions(QUESTION_PRESETS[name], newId, false), locale),
        ).toEqual([]);
    },
  );
});
