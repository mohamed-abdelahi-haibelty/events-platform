/**
 * Every expected failure of the product, as a code. Each code has a translation
 * (`errors.<CODE>`) in all three catalogues and an HTTP status (`http.ts`); tests
 * enforce both. Add a code when a new expected failure appears; never reuse one for a
 * different meaning. `UNEXPECTED` is the single answer for bugs and outages.
 */
export const ERROR_CODES = [
  // Input
  "VALIDATION_FAILED",
  // Auth
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_DEACTIVATED",
  "FRESH_CODE_REQUIRED",
  "CODE_INVALID",
  "CODE_EXPIRED",
  "BOT_CHECK_FAILED",
  // Limits
  "RATE_LIMITED",
  "EMAIL_DELAYED",
  // Not found
  "NOT_FOUND",
  "GONE",
  // Registration
  "EVENT_FULL",
  "REGISTRATION_NOT_OPEN",
  "REGISTRATION_CLOSED",
  "ALREADY_REGISTERED",
  "EVENT_CANCELLED",
  "PROFILE_INCOMPLETE",
  // Check-in
  "QR_INVALID",
  "QR_WRONG_EVENT",
  "QR_ALREADY_USED",
  "REGISTRATION_CANCELLED",
  "NOT_EVENT_DAY",
  // Workflow
  "INVALID_TRANSITION",
  "OPTION_NOT_ACTIVE",
  "ORGANIZER_NOT_APPROVED",
  "ORGANIZER_EXISTS",
  "ORGANIZER_NAME_PENDING",
  "ORGANIZER_NAME_UNCHANGED",
  "CONFLICT",
  "EVENT_NOT_EDITABLE",
  "EVENT_INCOMPLETE",
  "DRAFT_HAS_OPTION",
  "CONFIRMATION_REQUIRED",
  "CAPACITY_BELOW_REGISTERED",
  "QUESTION_CHANGE_REFUSED",
  "REGISTRATION_WINDOW_CONFLICT",
  "TRANSLATION_EXISTS",
  "EVENT_NOT_CLAIMABLE",
  "CLAIM_PENDING",
  "ORGANIZER_REQUIRED",
  "SPONSOR_INQUIRY_UNAVAILABLE",
  "SUPPORT_STATUS_INVALID",
  "ACCOUNT_ALREADY_SUSPENDED",
  "ACCOUNT_NOT_SUSPENDED",
  "ACCOUNT_ROLE_CHANGED",
  "DATA_REQUEST_EXISTS",
  "TAXONOMY_SLUG_TAKEN",
  "TAXONOMY_LIST_FULL",
  // Upload
  "FILE_TOO_LARGE",
  "FILE_TYPE_NOT_ALLOWED",
  // Export
  "EXPORT_TOO_LARGE",
  // Bugs and outages
  "UNEXPECTED",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Codes a rule, a handler or a guard may return. `UNEXPECTED` comes only from catching. */
export type ExpectedErrorCode = Exclude<ErrorCode, "UNEXPECTED">;
