import type { loadMessages } from "@/lib/i18n/messages";

export function scannerMessages(messages: Awaited<ReturnType<typeof loadMessages>>) {
  return {
    scanner: messages.scanner,
    checkIn: { method: messages.checkIn.method },
    errors: {
      CONFLICT: messages.errors.CONFLICT,
      NOT_EVENT_DAY: messages.errors.NOT_EVENT_DAY,
      QR_INVALID: messages.errors.QR_INVALID,
      QR_WRONG_EVENT: messages.errors.QR_WRONG_EVENT,
      REGISTRATION_CANCELLED: messages.errors.REGISTRATION_CANCELLED,
      VALIDATION_FAILED: messages.errors.VALIDATION_FAILED,
    },
  };
}
