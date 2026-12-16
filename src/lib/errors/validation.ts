import type { z } from "zod";

/** Keys of the `validation` namespace of the catalogues. */
export const VALIDATION_KEYS = [
  "required",
  "invalid",
  "invalidEmail",
  "invalidPhone",
  "invalidUrl",
  "invalidDate",
  "invalidAmount",
  "futureDate",
  "pastDate",
  "chooseTime",
  "chooseDate",
  "chooseEvent",
  "mustAccept",
  "mustCheck",
  "tooShort",
  "tooLong",
  "tooSmall",
  "tooLarge",
  "dateOrder",
  "tooManyDays",
  "dayHours",
  "mapLocation",
  "paidCapacity",
  "contactRequired",
  "optionCount",
  "duplicateOption",
  "tooManyQuestions",
] as const;

export type ValidationKey = (typeof VALIDATION_KEYS)[number];

/** A field error before translation: `t(key, values)` in the `validation` namespace. */
export type ValidationMessage = { key: ValidationKey; values?: Record<string, number> };

type Issue = z.core.$ZodIssue;

function isValidationKey(value: string): value is ValidationKey {
  return (VALIDATION_KEYS as readonly string[]).includes(value);
}

const FORMAT_KEYS: Partial<Record<string, ValidationKey>> = {
  email: "invalidEmail",
  url: "invalidUrl",
  e164: "invalidPhone",
  date: "invalidDate",
  datetime: "invalidDate",
};

/**
 * The message for one Zod issue. A schema may name the message itself with a
 * validation key (`z.literal(true, { error: "mustAccept" })`); otherwise the issue's
 * kind decides. Text inputs arrive as strings, so "missing" and "empty" both mean
 * "required".
 */
export function validationMessage(issue: Issue): ValidationMessage {
  if (isValidationKey(issue.message)) return { key: issue.message };

  switch (issue.code) {
    case "invalid_type":
      return { key: "required" };
    case "too_small": {
      const min = Number(issue.minimum);
      if (issue.origin === "number" || issue.origin === "int" || issue.origin === "bigint") {
        return { key: "tooSmall", values: { min } };
      }
      return min <= 1 || issue.origin !== "string"
        ? { key: "required" }
        : { key: "tooShort", values: { min } };
    }
    case "too_big": {
      const max = Number(issue.maximum);
      return issue.origin === "string"
        ? { key: "tooLong", values: { max } }
        : { key: "tooLarge", values: { max } };
    }
    case "invalid_format":
      return { key: FORMAT_KEYS[issue.format] ?? "invalid" };
    default:
      return { key: "invalid" };
  }
}

/** The first message of each invalid field, keyed by its path (`address.city`). */
export function fieldMessages(error: z.ZodError): Record<string, ValidationMessage> {
  const messages: Record<string, ValidationMessage> = {};
  for (const issue of error.issues) {
    const field = issue.path.map(String).join(".");
    if (!(field in messages)) messages[field] = validationMessage(issue);
  }
  return messages;
}
