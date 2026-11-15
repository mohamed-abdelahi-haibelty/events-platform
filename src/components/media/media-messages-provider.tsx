import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

const UPLOAD_ERRORS = [
  "FILE_TOO_LARGE",
  "FILE_TYPE_NOT_ALLOWED",
  "RATE_LIMITED",
  "UNAUTHENTICATED",
  "ACCOUNT_SUSPENDED",
  "VALIDATION_FAILED",
  "UNEXPECTED",
] as const;

/**
 * Gives the uploaders their text and the upload error messages, plus the form
 * validation and network messages, so a form with uploads needs only this provider.
 */
export async function MediaMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        media: messages.media,
        boundary: messages.boundary,
        validation: messages.validation,
        forms: messages.forms,
        errors: Object.fromEntries(UPLOAD_ERRORS.map((code) => [code, messages.errors[code]])),
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
