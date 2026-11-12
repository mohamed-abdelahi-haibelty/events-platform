import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/**
 * Gives a form's client components the validation and network messages, and nothing
 * else of the catalogue. Wrap every form that uses `useActionForm`.
 */
export async function FormMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        boundary: messages.boundary,
        validation: messages.validation,
        forms: messages.forms,
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
