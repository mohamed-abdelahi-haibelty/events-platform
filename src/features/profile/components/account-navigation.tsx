import { getLocale, getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";
import { getAccountSummary } from "@/features/profile/queries";
import { LinkPending } from "@/components/link-pending";
import { NavLink } from "@/components/shell/nav-link";

/**
 * The sections of the account settings ("Paramètres"), as tabs on every screen size:
 * profile, interests, preferences, notifications, organizer application, data. An
 * approved organizer has no organizer tab: their events have their own entry.
 */
export async function AccountNavigation() {
  const t = await getTranslations("profile");
  const privacy = await getTranslations("privacy");
  const navigation = await getTranslations("navigation");
  const summary = await getAccountSummary((await getLocale()) as Locale);
  return (
    <nav aria-label={t("accountNavigation")} className="flex flex-wrap gap-2">
      {summary?.organizer ? (
        // The organizer's phone bar holds their events, not their registrations.
        <NavLink
          href="/registrations"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground lg:hidden"
        >
          {navigation("myRegistrations")}
          <LinkPending />
        </NavLink>
      ) : null}
      <NavLink
        href="/profile"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("profileLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/interests"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("interestsLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/preferences"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("preferencesLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/notifications"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("notificationsLink")}
        <LinkPending />
      </NavLink>
      {summary?.organizer ? null : (
        <NavLink
          href="/profile/organizer"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
        >
          {t("organizerLink")}
          <LinkPending />
        </NavLink>
      )}
      <NavLink
        href="/profile/privacy"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {privacy("navLink")}
        <LinkPending />
      </NavLink>
    </nav>
  );
}
