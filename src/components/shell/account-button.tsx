import { getLocale, getTranslations } from "next-intl/server";

import { getAdminPending } from "@/features/admin/queries";
import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";

import { AccountButtonView } from "./account-button-view";
import type { AccountMenuLabels } from "./account-menu";

/** The account menu's labels, for the top bar and the organizer sidebar. */
export async function getAccountMenuLabels(withHint: boolean): Promise<AccountMenuLabels> {
  const [t, tAuth, tErrors] = await Promise.all([
    getTranslations("navigation"),
    getTranslations("auth"),
    getTranslations("errors"),
  ]);
  return {
    ...(withHint ? { accountHint: t("accountHint") } : {}),
    myEvents: t("myEvents"),
    createEvent: t("createEvent"),
    myRegistrations: t("myRegistrations"),
    organizerRequest: t("myOrganizerRequest"),
    settings: t("settings"),
    administration: t("administration"),
    viewSite: t("viewSite"),
    signOut: tAuth("signOut"),
    signOutFailed: tErrors("UNEXPECTED"),
  };
}

/** Per request (it reads the session): render it inside `<Suspense>`. */
export async function AccountButton() {
  const [t, locale] = await Promise.all([getTranslations("navigation"), getLocale()]);
  const summary = await getAccountSummary(locale as Locale);
  const pending = summary?.admin ? await getAdminPending() : null;
  // An account without a name yet (before onboarding) shows the plain "Compte" label.
  const name = summary?.firstName.trim();
  return (
    <AccountButtonView
      person={
        summary && {
          firstName: name || t("account"),
          initials: summary.initials,
          organizer: summary.organizer,
          organizerRequest: summary.organizerRequest !== null,
          admin: pending ? { pending: pending.total } : undefined,
        }
      }
      labels={{
        signIn: t("signIn"),
        ...(summary ? { menu: await getAccountMenuLabels(Boolean(name)) } : {}),
      }}
    />
  );
}

/**
 * The placeholder while the session is read: the button's space, without claiming the
 * visitor is signed out (a signed-in person would otherwise see "Se connecter" flash).
 */
export function AccountButtonPlaceholder() {
  return <span aria-hidden className="hidden h-11 w-28 rounded-full bg-card lg:block" />;
}
