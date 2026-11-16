import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/** Expected failures an editor action or upload can answer with. */
const EDITOR_ERRORS = [
  "VALIDATION_FAILED",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "ACCOUNT_SUSPENDED",
  "RATE_LIMITED",
  "NOT_FOUND",
  "FILE_TOO_LARGE",
  "FILE_TYPE_NOT_ALLOWED",
  "QUESTION_CHANGE_REFUSED",
  "UNEXPECTED",
] as const;

/**
 * The event editor's client text: its own namespace plus what forms and uploaders
 * need. Nothing else of the catalogue reaches the browser.
 */
export async function EditorMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        eventEditor: messages.eventEditor,
        questionFields: messages.questionFields,
        media: messages.media,
        boundary: messages.boundary,
        validation: messages.validation,
        forms: messages.forms,
        errors: Object.fromEntries(EDITOR_ERRORS.map((code) => [code, messages.errors[code]])),
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
