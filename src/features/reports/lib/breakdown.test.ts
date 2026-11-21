import { describe, expect, test } from "vitest";

import type { CustomQuestion } from "@/features/registrations/lib/questions";

import { ageBands, choiceBreakdowns, topCategories } from "./breakdown";

const question = (overrides: Partial<CustomQuestion>): CustomQuestion => ({
  id: "q1",
  kind: "single_choice",
  label: { fr: "Niveau" },
  helpText: {},
  options: [
    { id: "a", label: { fr: "Licence" } },
    { id: "b", label: { fr: "Master" } },
  ],
  isRequired: true,
  archived: false,
  ...overrides,
});
const label = (text: { fr?: string }) => text.fr ?? "";

describe("choiceBreakdowns", () => {
  test("counts each option in the question's order, with its share of respondents", () => {
    const [level] = choiceBreakdowns(
      [question({})],
      [
        { questionId: "q1", optionId: "b", count: 3 },
        { questionId: "q1", optionId: "a", count: 1 },
      ],
      [{ questionId: "q1", count: 4 }],
      label,
    );
    expect(level).toEqual({
      questionId: "q1",
      kind: "single_choice",
      label: "Niveau",
      archived: false,
      respondents: 4,
      options: [
        { id: "a", label: "Licence", count: 1, share: 0.25 },
        { id: "b", label: "Master", count: 3, share: 0.75 },
      ],
    });
  });

  test("counts a multiple-choice answer once per option it picked", () => {
    const [programmes] = choiceBreakdowns(
      [question({ id: "q2", kind: "multiple_choice" })],
      [
        { questionId: "q2", optionId: "a", count: 2 },
        { questionId: "q2", optionId: "b", count: 2 },
      ],
      [{ questionId: "q2", count: 2 }],
      label,
    );
    expect(programmes?.options.map((option) => [option.count, option.share])).toEqual([
      [2, 1],
      [2, 1],
    ]);
  });

  test("keeps an archived question while it has answers, and skips text questions", () => {
    const result = choiceBreakdowns(
      [
        question({ id: "old", archived: true }),
        question({ id: "unused", archived: true }),
        question({ id: "text", kind: "short_text", options: [] }),
      ],
      [{ questionId: "old", optionId: "a", count: 1 }],
      [{ questionId: "old", count: 1 }],
      label,
    );
    expect(result.map((item) => [item.questionId, item.archived])).toEqual([["old", true]]);
  });

  test("a question nobody answered yet shows zero counts and no share", () => {
    const [level] = choiceBreakdowns([question({})], [], [], label);
    expect(level?.respondents).toBe(0);
    expect(level?.options.map((option) => option.share)).toEqual([null, null]);
  });
});

describe("ageBands", () => {
  test("groups ages into bands, in order, with the people who did not share it", () => {
    expect(
      ageBands(
        [
          { age: 16, count: 1 },
          { age: 18, count: 2 },
          { age: 24, count: 1 },
          { age: 25, count: 4 },
          { age: 70, count: 1 },
        ],
        3,
      ),
    ).toEqual({
      bands: [
        { band: "under18", count: 1 },
        { band: "18to24", count: 3 },
        { band: "25to34", count: 4 },
        { band: "35to44", count: 0 },
        { band: "45to54", count: 0 },
        { band: "55to64", count: 0 },
        { band: "65plus", count: 1 },
      ],
      notShared: 3,
    });
  });
});

describe("topCategories", () => {
  test("keeps the largest categories and folds the rest into one count", () => {
    expect(
      topCategories(
        [
          { key: "Rosso", count: 1 },
          { key: "Nouakchott", count: 5 },
          { key: "Atar", count: 1 },
          { key: "Kiffa", count: 2 },
        ],
        2,
      ),
    ).toEqual({
      items: [
        { key: "Nouakchott", count: 5 },
        { key: "Kiffa", count: 2 },
      ],
      other: 2,
    });
  });
});
