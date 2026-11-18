"use client";

import { createContext, use, type ReactNode } from "react";

import { Link } from "@/lib/i18n/navigation";

/** The card token the register action just returned (set by the registration form). */
export const RegisteredCardContext = createContext<string | null>(null);

/**
 * "View my card" on the confirmation: the card returned by the action, else the one the
 * page knows, else the registrations list. The action's token makes the link right
 * at once, whether or not the page has been re-rendered since.
 */
export function RegisteredCardLink({
  cardToken,
  className,
  children,
}: {
  cardToken: string | null;
  className: string;
  children: ReactNode;
}) {
  const token = use(RegisteredCardContext) ?? cardToken;
  return (
    <Link
      href={
        token ? { pathname: "/cards/[cardToken]", params: { cardToken: token } } : "/registrations"
      }
      className={className}
    >
      {children}
    </Link>
  );
}
