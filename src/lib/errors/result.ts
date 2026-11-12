import type { ErrorCode, ExpectedErrorCode } from "./codes";

/**
 * Outcome of a business rule or an action handler: expected failures are values,
 * never exceptions.
 */
export type Result<T, C extends ExpectedErrorCode = ExpectedErrorCode> =
  { ok: true; value: T } | { ok: false; code: C };

export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

export function fail<C extends ExpectedErrorCode>(code: C): { ok: false; code: C } {
  return { ok: false, code };
}

/** An error as the client receives it: the code and a message in the user's language. */
export type ActionError = {
  code: ErrorCode;
  message: string;
  /** Per-field messages for `VALIDATION_FAILED`, keyed by field name. */
  fields?: Record<string, string>;
};

/** What every Server Action returns. It never throws for an expected failure. */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };
