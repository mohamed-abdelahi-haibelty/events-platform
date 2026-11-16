import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/** The registration screen's client messages: form feedback and the question fields. */
export async function RegistrationMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        boundary: messages.boundary,
        validation: messages.validation,
        forms: messages.forms,
        questionFields: messages.questionFields,
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
