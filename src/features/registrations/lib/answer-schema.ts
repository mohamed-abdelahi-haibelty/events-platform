import { z } from "zod";

import { REGISTRATION_QUESTIONS as Q } from "@/lib/config";

import { activeQuestions, type CustomQuestion, type EventQuestion } from "./questions";

/** Empty text means "no answer". */
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/** A form posts a multiple choice as option ids joined by commas. */
const splitChoices = (value: unknown) =>
  typeof value === "string" ? value.split(",").filter(Boolean) : value;

function answerSchema(question: CustomQuestion): z.ZodType {
  const ids = question.options.map((option) => option.id);
  switch (question.kind) {
    case "short_text":
    case "long_text": {
      const max = question.kind === "short_text" ? Q.shortAnswerMaxLength : Q.longAnswerMaxLength;
      const text = z.string().trim().min(1).max(max);
      return z.preprocess(blankToUndefined, question.isRequired ? text : text.optional());
    }
    case "single_choice": {
      const choice = z.string().refine((value) => ids.includes(value), { error: "invalid" });
      return z.preprocess(blankToUndefined, question.isRequired ? choice : choice.optional());
    }
    case "multiple_choice": {
      const choices = z
        .array(z.string().refine((value) => ids.includes(value), { error: "invalid" }))
        .max(ids.length)
        .refine((values) => new Set(values).size === values.length, { error: "invalid" });
      return z.preprocess(
        (value) => {
          const list = splitChoices(value);
          return Array.isArray(list) && list.length === 0 ? undefined : list;
        },
        question.isRequired ? choices.min(1) : choices.optional(),
      );
    }
    default: {
      const unknown: never = question.kind;
      throw new Error(`Unknown question kind ${String(unknown)}`);
    }
  }
}

export type Answers = Record<string, string | string[]>;

/**
 * The schema of a registrant's answers: one entry per question in use, keyed by its id.
 * Profile fields are never answers (they come from the profile), archived questions
 * are no longer asked, and any other key is refused. Choices are option ids.
 */
export function buildAnswerSchema(questions: readonly EventQuestion[]): z.ZodType<Answers> {
  const shape = Object.fromEntries(
    activeQuestions(questions).map((question) => [question.id, answerSchema(question)]),
  );
  return z
    .strictObject(shape)
    .transform(
      (answers) =>
        Object.fromEntries(
          Object.entries(answers).filter(([, value]) => value !== undefined),
        ) as Answers,
    );
}
