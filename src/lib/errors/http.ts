import { AppError } from "./app-error";
import type { ErrorCode } from "./codes";

/** HTTP status of each code, for route handlers. */
export const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  ACCOUNT_SUSPENDED: 403,
  ACCOUNT_DEACTIVATED: 403,
  FRESH_CODE_REQUIRED: 403,
  CODE_INVALID: 400,
  CODE_EXPIRED: 400,
  BOT_CHECK_FAILED: 400,
  RATE_LIMITED: 429,
  EMAIL_DELAYED: 503,
  NOT_FOUND: 404,
  GONE: 410,
  EVENT_FULL: 409,
  REGISTRATION_NOT_OPEN: 409,
  REGISTRATION_CLOSED: 409,
  ALREADY_REGISTERED: 409,
  EVENT_CANCELLED: 409,
  PROFILE_INCOMPLETE: 409,
  QR_INVALID: 422,
  QR_WRONG_EVENT: 422,
  QR_ALREADY_USED: 409,
  REGISTRATION_CANCELLED: 409,
  NOT_EVENT_DAY: 409,
  INVALID_TRANSITION: 409,
  OPTION_NOT_ACTIVE: 409,
  ORGANIZER_NOT_APPROVED: 403,
  ORGANIZER_EXISTS: 409,
  ORGANIZER_NAME_PENDING: 409,
  ORGANIZER_NAME_UNCHANGED: 422,
  CONFLICT: 409,
  ACCOUNT_ALREADY_SUSPENDED: 409,
  ACCOUNT_NOT_SUSPENDED: 409,
  ACCOUNT_ROLE_CHANGED: 409,
  DATA_REQUEST_EXISTS: 409,
  TAXONOMY_SLUG_TAKEN: 409,
  TAXONOMY_LIST_FULL: 409,
  EVENT_NOT_EDITABLE: 409,
  EVENT_INCOMPLETE: 422,
  DRAFT_HAS_OPTION: 409,
  CONFIRMATION_REQUIRED: 409,
  CAPACITY_BELOW_REGISTERED: 409,
  QUESTION_CHANGE_REFUSED: 409,
  REGISTRATION_WINDOW_CONFLICT: 422,
  TRANSLATION_EXISTS: 409,
  EVENT_NOT_CLAIMABLE: 409,
  CLAIM_PENDING: 409,
  ORGANIZER_REQUIRED: 403,
  SPONSOR_INQUIRY_UNAVAILABLE: 409,
  SUPPORT_STATUS_INVALID: 409,
  FILE_TOO_LARGE: 413,
  FILE_TYPE_NOT_ALLOWED: 415,
  EXPORT_TOO_LARGE: 413,
  UNEXPECTED: 500,
};

/**
 * Classifies anything caught in a route handler. An `AppError` keeps its code; anything
 * else is `UNEXPECTED` (to be reported by the caller), and none of its details are kept.
 */
export function toHttpError(error: unknown): {
  code: ErrorCode;
  status: number;
  expected: boolean;
} {
  if (error instanceof AppError) {
    return { code: error.code, status: HTTP_STATUS[error.code], expected: true };
  }
  return { code: "UNEXPECTED", status: HTTP_STATUS.UNEXPECTED, expected: false };
}

/**
 * The JSON error answer of every route handler: `{ error: { code, message } }` with the
 * code's status. `message` is the translated `errors.<code>`; never a technical message.
 */
export function errorResponse(
  code: ErrorCode,
  message: string,
  options: { retryAfterSeconds?: number } = {},
): Response {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (options.retryAfterSeconds !== undefined) {
    headers.set("Retry-After", String(Math.ceil(options.retryAfterSeconds)));
  }
  return Response.json({ error: { code, message } }, { status: HTTP_STATUS[code], headers });
}
