import { logger } from "../logger";

/** What is known about an unexpected error. Ids and names only, never input values. */
export type ErrorContext = {
  /** Server Action name, for errors caught by the action wrapper. */
  action?: string;
  userId?: string | null;
  /** Names of the fields the action received; their values are never reported. */
  inputKeys?: readonly string[];
  requestId?: string;
  /** Where the error was caught: `segment` or `global` error boundary, `action`, `route`. */
  boundary?: "segment" | "global" | "action" | "route";
};

/**
 * Reports an unexpected error (a bug or an outage) once, where it is caught. Expected
 * failures are results, not errors, and are never reported. For now the report is a
 * structured log line; error monitoring replaces this body without changing callers.
 */
export function reportError(error: unknown, context: ErrorContext = {}): void {
  logger.error("unexpected_error", { ...context, error });
}
