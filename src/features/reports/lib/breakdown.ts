import type { CustomQuestion, LocalizedText } from "@/features/registrations/lib/questions";

export type OptionCount = { questionId: string; optionId: string; count: number };
export type RespondentCount = { questionId: string; count: number };

export type ChoiceBreakdown = {
  questionId: string;
  kind: "single_choice" | "multiple_choice";
  label: string;
  archived: boolean;
  /** Confirmed registrants who answered the question. */
  respondents: number;
  /** In the question's order. A multiple-choice answer counts once per option picked. */
  options: { id: string; label: string; count: number; share: number | null }[];
};

const isChoice = (
  question: CustomQuestion,
): question is CustomQuestion & { kind: ChoiceBreakdown["kind"] } =>
  question.kind === "single_choice" || question.kind === "multiple_choice";

/**
 * One block per choice question. An archived question stays while someone answered it
 * (as in the registrant list); text answers are not aggregated.
 */
export function choiceBreakdowns(
  questions: readonly CustomQuestion[],
  optionCounts: readonly OptionCount[],
  respondentCounts: readonly RespondentCount[],
  labelOf: (text: LocalizedText) => string,
): ChoiceBreakdown[] {
  const counts = new Map(optionCounts.map((row) => [`${row.questionId}:${row.optionId}`, row]));
  const respondents = new Map(respondentCounts.map((row) => [row.questionId, row.count]));
  return questions.filter(isChoice).flatMap((question) => {
    const answered = respondents.get(question.id) ?? 0;
    if (question.archived && answered === 0) return [];
    return [
      {
        questionId: question.id,
        kind: question.kind,
        label: labelOf(question.label),
        archived: question.archived,
        respondents: answered,
        options: question.options.map((option) => {
          const count = counts.get(`${question.id}:${option.id}`)?.count ?? 0;
          return {
            id: option.id,
            label: labelOf(option.label),
            count,
            share: answered ? count / answered : null,
          };
        }),
      },
    ];
  });
}

export const AGE_BANDS = [
  "under18",
  "18to24",
  "25to34",
  "35to44",
  "45to54",
  "55to64",
  "65plus",
] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

function bandOf(age: number): AgeBand {
  if (age < 18) return "under18";
  if (age < 25) return "18to24";
  if (age < 35) return "25to34";
  if (age < 45) return "35to44";
  if (age < 55) return "45to54";
  if (age < 65) return "55to64";
  return "65plus";
}

export type AgeBreakdown = { bands: { band: AgeBand; count: number }[]; notShared: number };

/** Ages on the event's first day, by band; every band is listed, in order. */
export function ageBands(
  rows: readonly { age: number; count: number }[],
  notShared: number,
): AgeBreakdown {
  const totals = new Map<AgeBand, number>();
  for (const row of rows)
    totals.set(bandOf(row.age), (totals.get(bandOf(row.age)) ?? 0) + row.count);
  return { bands: AGE_BANDS.map((band) => ({ band, count: totals.get(band) ?? 0 })), notShared };
}

export type CategoryCount<K> = { key: K; count: number };

/** The `top` largest categories (ties keep their input order); the rest summed as `other`. */
export function topCategories<K>(
  rows: readonly CategoryCount<K>[],
  top: number,
): { items: CategoryCount<K>[]; other: number } {
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return {
    items: sorted.slice(0, top),
    other: sorted.slice(top).reduce((sum, row) => sum + row.count, 0),
  };
}
