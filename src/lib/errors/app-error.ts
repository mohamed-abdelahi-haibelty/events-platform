import type { ExpectedErrorCode } from "./codes";

/**
 * An expected failure detected deep in a call (for example a unique-constraint
 * violation translated to `ALREADY_REGISTERED`) and thrown up to the boundary, which
 * turns it back into a result. It is never reported as a bug. Keep the original error
 * as `cause` for debugging; it never reaches the client.
 */
export class AppError extends Error {
  readonly code: ExpectedErrorCode;

  constructor(code: ExpectedErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.name = "AppError";
    this.code = code;
  }
}
