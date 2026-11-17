import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/** The card screens' client messages: actions, offline status and the card list. */
export async function CardMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider messages={{ cardPage: messages.cardPage }}>
      {children}
    </NextIntlClientProvider>
  );
}
