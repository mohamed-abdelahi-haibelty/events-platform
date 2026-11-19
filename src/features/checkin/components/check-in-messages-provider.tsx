import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/** The check-in screen's client messages, with the form messages of the walk-in form. */
export async function CheckInMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        checkIn: messages.checkIn,
        boundary: messages.boundary,
        validation: messages.validation,
        forms: messages.forms,
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
