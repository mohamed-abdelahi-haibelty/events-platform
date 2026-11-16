import { describe, expect, it } from "vitest";

import { questionEditIssues } from "./question-edits";
import type { CustomQuestion } from "./questions";

const level: CustomQuestion = {
  id: "level",
  kind: "single_choice",
  label: { fr: "Niveau" },
  helpText: {},
  options: [
    { id: "l1", label: { fr: "Licence 1" } },
    { id: "l2", label: { fr: "Licence 2" } },
  ],
  isRequired: true,
  archived: false,
};
const field: CustomQuestion = {
  id: "field",
  kind: "short_text",
  label: { fr: "Filière" },
  helpText: {},
  options: [],
  isRequired: false,
  archived: false,
};
const before = [level, field];
const locked = (after: CustomQuestion[]) => questionEditIssues(before, after, true);

describe("questionEditIssues without registrations", () => {
  it("allows any change", () => {
    expect(
      questionEditIssues(before, [{ ...field, kind: "long_text", isRequired: true }], false),
    ).toEqual([]);
  });
});

describe("questionEditIssues once registrations exist", () => {
  it("allows editing labels, help text, translations and option labels", () => {
    const edited: CustomQuestion = {
      ...level,
      label: { fr: "Niveau d’études", ar: "المستوى" },
      helpText: { fr: "Votre année en cours" },
      options: [
        { id: "l1", label: { fr: "L1" } },
        { id: "l2", label: { fr: "L2" } },
      ],
    };
    expect(locked([edited, field])).toEqual([]);
  });

  it("allows reordering questions and options, and adding options", () => {
    const options = [...level.options].reverse();
    const more = [...options, { id: "l3", label: { fr: "Licence 3" } }];
    expect(locked([field, { ...level, options: more }])).toEqual([]);
  });

  it("allows adding an optional question but not a required one", () => {
    const added = { ...field, id: "new" };
    expect(locked([...before, added])).toEqual([]);
    expect(locked([...before, { ...added, isRequired: true }])).toEqual([
      { questionId: "new", rule: "required_added" },
    ]);
  });

  it("allows archiving and making a question optional", () => {
    expect(locked([{ ...level, archived: true }, field])).toEqual([]);
    expect(locked([{ ...level, isRequired: false }, field])).toEqual([]);
  });

  it("refuses making an optional question required, or restoring a required one", () => {
    expect(locked([level, { ...field, isRequired: true }])).toEqual([
      { questionId: "field", rule: "required_added" },
    ]);
    const archived = [{ ...level, archived: true }, field];
    expect(questionEditIssues(archived, before, true)).toEqual([
      { questionId: "level", rule: "required_added" },
    ]);
    expect(questionEditIssues(archived, [{ ...level, isRequired: false }, field], true)).toEqual(
      [],
    );
  });

  it("refuses removing a question (it is archived instead)", () => {
    expect(locked([level])).toEqual([{ questionId: "field", rule: "removed" }]);
  });

  it("refuses changing the kind", () => {
    expect(locked([{ ...level, kind: "multiple_choice" }, field])).toEqual([
      { questionId: "level", rule: "kind_changed" },
    ]);
  });

  it("refuses removing an option that answers may hold", () => {
    expect(
      locked([
        {
          ...level,
          options: [
            { id: "l1", label: { fr: "Licence 1" } },
            { id: "x", label: { fr: "X" } },
          ],
        },
        field,
      ]),
    ).toEqual([{ questionId: "level", rule: "option_removed" }]);
  });
});
