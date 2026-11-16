import type { CustomQuestion } from "./questions";

/**
 * Why an edit would invalidate answers already given:
 * - `removed`: a question with answers disappears (archive it instead);
 * - `kind_changed`: stored answers no longer fit the new kind;
 * - `option_removed`: stored answers may hold the removed option;
 * - `required_added`: earlier registrants have no answer to a newly required question
 *   (a new or restored required question, or an optional one made required).
 */
export type QuestionEditRule = "removed" | "kind_changed" | "option_removed" | "required_added";
export type QuestionEditIssue = { questionId: string; rule: QuestionEditRule };

const asksRequired = (question: CustomQuestion) => question.isRequired && !question.archived;

/**
 * The refused changes between the saved questions and an edit. Before any registration
 * every change is allowed; afterwards labels, help text, translations, order, new
 * options, new optional questions, archiving and making a question optional are.
 */
export function questionEditIssues(
  before: readonly CustomQuestion[],
  after: readonly CustomQuestion[],
  hasRegistrations: boolean,
): QuestionEditIssue[] {
  if (!hasRegistrations) return [];
  const issues: QuestionEditIssue[] = [];
  const saved = new Map(before.map((question) => [question.id, question]));
  const kept = new Set(after.map((question) => question.id));
  for (const question of before)
    if (!kept.has(question.id)) issues.push({ questionId: question.id, rule: "removed" });
  for (const question of after) {
    const previous = saved.get(question.id);
    if (previous && previous.kind !== question.kind) {
      issues.push({ questionId: question.id, rule: "kind_changed" });
      continue;
    }
    if (previous) {
      const options = new Set(question.options.map((option) => option.id));
      if (previous.options.some((option) => !options.has(option.id)))
        issues.push({ questionId: question.id, rule: "option_removed" });
    }
    if (asksRequired(question) && !(previous && asksRequired(previous)))
      issues.push({ questionId: question.id, rule: "required_added" });
  }
  return issues;
}
