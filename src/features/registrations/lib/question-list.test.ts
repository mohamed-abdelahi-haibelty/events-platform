import { describe, expect, it } from "vitest";

import { REGISTRATION_QUESTIONS as Q } from "@/lib/config";

import { questionListIssues } from "./question-list";
import type { CustomQuestion } from "./questions";

const option = (id: string, fr = id) => ({ id, label: { fr } });
const choice = (id: string, extra: Partial<CustomQuestion> = {}): CustomQuestion => ({
  id,
  kind: "single_choice",
  label: { fr: `Question ${id}` },
  helpText: {},
  options: [option("a"), option("b")],
  isRequired: false,
  archived: false,
  ...extra,
});

describe("questionListIssues", () => {
  it("accepts a valid list", () => {
    expect(
      questionListIssues([choice("1"), choice("2", { kind: "short_text", options: [] })], "fr"),
    ).toEqual([]);
  });

  it("requires the label in the event's content language", () => {
    const arabic = choice("1", { kind: "short_text", options: [], label: { ar: "سؤال" } });
    expect(questionListIssues([arabic], "fr")).toEqual([
      { path: [0, "label", "fr"], key: "required" },
    ]);
    expect(questionListIssues([arabic], "ar")).toEqual([]);
  });

  it("asks choices for 2 to 30 options", () => {
    expect(questionListIssues([choice("1", { options: [option("a")] })], "fr")).toEqual([
      { path: [0, "options"], key: "optionCount" },
    ]);
    const many = Array.from({ length: Q.maxOptions + 1 }, (_, index) => option(`o${index}`));
    expect(
      questionListIssues([choice("1", { kind: "multiple_choice", options: many })], "fr"),
    ).toEqual([{ path: [0, "options"], key: "optionCount" }]);
  });

  it("requires each option's label, once per question", () => {
    expect(
      questionListIssues([choice("1", { options: [option("a"), option("b", " ")] })], "fr"),
    ).toEqual([{ path: [0, "options", 1, "label", "fr"], key: "required" }]);
    expect(
      questionListIssues(
        [choice("1", { options: [option("a", "Oui"), option("b", "oui ")] })],
        "fr",
      ),
    ).toEqual([{ path: [0, "options", 1, "label", "fr"], key: "duplicateOption" }]);
  });

  it("limits the questions in use, not the archived ones", () => {
    const list = Array.from({ length: Q.maxQuestions }, (_, index) => choice(`q${index}`));
    expect(questionListIssues(list, "fr")).toEqual([]);
    expect(questionListIssues([...list, choice("more", { archived: true })], "fr")).toEqual([]);
    expect(questionListIssues([...list, choice("more")], "fr")).toEqual([
      { path: [], key: "tooManyQuestions" },
    ]);
  });

  it("refuses repeated question or option ids", () => {
    expect(questionListIssues([choice("1"), choice("1")], "fr")).toEqual([
      { path: [1], key: "invalid" },
    ]);
    expect(
      questionListIssues([choice("1", { options: [option("a"), option("a", "B")] })], "fr"),
    ).toEqual([{ path: [0, "options", 1], key: "invalid" }]);
  });
});
