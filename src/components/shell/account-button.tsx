import { getLocale, getTranslations } from "next-intl/server";

import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";

import { AccountButtonView } from "./account-button-view";

/** Per request (it reads the session): render it inside `<Suspense>`. */
export async function AccountButton() {
  const [t, locale] = await Promise.all([getTranslations("navigation"), getLocale()]);
  const summary = await getAccountSummary(locale as Locale);
  // An account without a name yet (before onboarding) shows the plain "Compte" label.
  const name = summary?.firstName.trim();
  return (
    <AccountButtonView
      person={summary && { firstName: name || t("account"), initials: summary.initials }}
      labels={{ signIn: t("signIn"), ...(name ? { accountOf: t("accountOf", { name }) } : {}) }}
    />
  );
}

/** The signed-out button: the static fallback while the session is read. */
export async function SignedOutAccountButton() {
  const t = await getTranslations("navigation");
  return <AccountButtonView person={null} labels={{ signIn: t("signIn") }} />;
}
