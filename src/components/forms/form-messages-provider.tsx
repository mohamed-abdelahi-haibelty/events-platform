import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type * as React from "react";

/**
 * Gives a form's client components the validation and network messages, and nothing
 * else of the catalogue unless a form asks for its own namespace (`auth` for sign-in,
 * whose sentences carry the typed address). Wrap every form that uses `useActionForm`.
 */
export async function FormMessagesProvider({
  children,
  include,
}: {
  children: React.ReactNode;
  include?: "auth";
}) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={{
        boundary: messages.boundary,
        validation: messages.validation,
        forms: messages.forms,
        ...(include ? { [include]: messages[include] } : {}),
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
