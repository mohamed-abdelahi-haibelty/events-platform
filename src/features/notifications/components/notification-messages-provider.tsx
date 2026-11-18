import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/** The notification screens' client messages (sheet, list, settings). */
export async function NotificationMessagesProvider({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        boundary: messages.boundary,
        common: messages.common,
        notifications: messages.notifications,
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
