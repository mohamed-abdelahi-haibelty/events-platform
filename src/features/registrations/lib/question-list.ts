import { REGISTRATION_QUESTIONS as Q, type Locale } from "@/lib/config";
import type { ValidationKey } from "@/lib/errors/validation";

import { hasOptions, type CustomQuestion } from "./questions";

/** A problem in the builder's list, at its path below `questions` (the form's names). */
export type QuestionListIssue = { path: (string | number)[]; key: ValidationKey };

const normalized = (text: string | undefined) => (text ?? "").trim().toLocaleLowerCase();

/**
 * What must hold for an event's custom questions, whatever registrations exist:
 * a label in the content language, 2–30 distinct, labelled options for choices, unique
 * ids, and at most the allowed number of questions in use.
 */
export function questionListIssues(
  questions: readonly CustomQuestion[],
  contentLocale: Locale,
): QuestionListIssue[] {
  const issues: QuestionListIssue[] = [];
  const ids = new Set<string>();
  questions.forEach((question, index) => {
    if (ids.has(question.id)) issues.push({ path: [index], key: "invalid" });
    ids.add(question.id);
    if (!normalized(question.label[contentLocale]))
      issues.push({ path: [index, "label", contentLocale], key: "required" });
    if (!hasOptions(question.kind)) return;
    if (question.options.length < Q.minOptions || question.options.length > Q.maxOptions)
      issues.push({ path: [index, "options"], key: "optionCount" });
    const optionIds = new Set<string>();
    const labels = new Set<string>();
    question.options.forEach((option, position) => {
      const label = normalized(option.label[contentLocale]);
      if (optionIds.has(option.id))
        issues.push({ path: [index, "options", position], key: "invalid" });
      else if (!label)
        issues.push({
          path: [index, "options", position, "label", contentLocale],
          key: "required",
        });
      else if (labels.has(label))
        issues.push({
          path: [index, "options", position, "label", contentLocale],
          key: "duplicateOption",
        });
      optionIds.add(option.id);
      labels.add(label);
    });
  });
  if (questions.filter((question) => !question.archived).length > Q.maxQuestions)
    issues.push({ path: [], key: "tooManyQuestions" });
  return issues;
}
