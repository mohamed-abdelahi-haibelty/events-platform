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

/** Gives the image uploader its text and the upload error messages, nothing more. */
export async function MediaMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        media: messages.media,
        errors: Object.fromEntries(UPLOAD_ERRORS.map((code) => [code, messages.errors[code]])),
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
