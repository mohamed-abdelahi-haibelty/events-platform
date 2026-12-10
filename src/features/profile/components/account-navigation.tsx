import { ChevronRightIcon, FileCheckIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";
import { getAccountSummary } from "@/features/profile/queries";
import { LinkPending } from "@/components/link-pending";
import { NavLink } from "@/components/shell/nav-link";
import { Link } from "@/lib/i18n/navigation";

/**
 * The sections of the account settings ("Paramètres"), as tabs on every screen size:
 * profile, interests, preferences, notifications, data. An organizer request is not a
 * setting: on phones, where the account sidebar is absent, its page is linked under the
 * tabs with its state, for someone whose request is not approved.
 */
export async function AccountNavigation() {
  const t = await getTranslations("profile");
  const privacy = await getTranslations("privacy");
  const navigation = await getTranslations("navigation");
  const summary = await getAccountSummary((await getLocale()) as Locale);
  const request = summary?.organizerRequest ?? null;
  const chips = await getTranslations("organizerStatus.chip");
  const status = request
    ? { pending: chips("pending"), rejected: chips("rejected"), suspended: chips("suspended") }[
        request
      ]
    : null;
  return (
    <>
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
        <NavLink
          href="/profile/privacy"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
        >
          {privacy("navLink")}
          <LinkPending />
        </NavLink>
      </nav>
      {request && status ? (
        <Link
          href="/profile/organizer"
          className="flex min-h-14 items-center gap-3 rounded-lg bg-card px-4 py-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden"
        >
          <FileCheckIcon aria-hidden className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 text-small font-bold">
            {navigation("myOrganizerRequest")}
          </span>
          <span className="shrink-0 rounded-full bg-brand-peach px-2.5 py-1 text-caption font-semibold">
            {status}
          </span>
          <ChevronRightIcon aria-hidden className="size-4.5 shrink-0 rtl:-scale-x-100" />
        </Link>
      ) : null}
    </>
  );
}
