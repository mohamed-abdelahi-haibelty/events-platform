import { getLocale, getTranslations } from "next-intl/server";

import { getAdminPending } from "@/features/admin/queries";
import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";

import { accountDestinations } from "./account-destinations";
import { AccountSidebarView } from "./account-sidebar-view";

/** Per request (it reads the session). Shown from `lg`; phones use the bottom bar. */
export async function AccountSidebar() {
  const t = await getTranslations("accountSidebar");
  const locale = (await getLocale()) as Locale;
  const person = await getAccountSummary(locale);
  const pending = person?.admin ? await getAdminPending() : null;
  return (
    <AccountSidebarView
      label={t("label")}
      items={accountDestinations(
        {
          registrations: t("registrations"),
          settings: t("settings"),
          myEvents: t("myEvents"),
          organizerRequest: t("organizerRequest"),
          administration: t("administration"),
        },
        person?.organizer ?? false,
        Boolean(person?.organizerRequest),
        pending ? pending.total : null,
      )}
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
