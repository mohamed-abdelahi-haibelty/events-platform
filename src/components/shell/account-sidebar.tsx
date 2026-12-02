import { getLocale, getTranslations } from "next-intl/server";

import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";

import { accountDestinations } from "./account-destinations";
import { AccountSidebarView } from "./account-sidebar-view";

/** Per request (it reads the session). Shown from `lg`; phones keep the page tabs. */
export async function AccountSidebar() {
  const t = await getTranslations("accountSidebar");
  const locale = (await getLocale()) as Locale;
  const person = await getAccountSummary(locale);
  return (
    <AccountSidebarView
      label={t("label")}
      items={accountDestinations({
        registrations: t("registrations"),
        profile: t("profile"),
        interests: t("interests"),
        reminders: t("reminders"),
        preferences: t("preferences"),
        organizer: t("organizer"),
        data: t("data"),
      })}
      person={
        person && {
          fullName: person.fullName,
          initials: person.initials,
          detail: person.city ? t("detailWithCity", { city: person.city }) : t("detail"),
        }
      }
    />
  );
}
