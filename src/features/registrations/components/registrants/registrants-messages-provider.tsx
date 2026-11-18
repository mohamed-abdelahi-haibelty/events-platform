import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/** The registrant list's client messages. */
export async function RegistrantsMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider messages={{ registrants: messages.registrants }}>
      {children}
    </NextIntlClientProvider>
  );
}
