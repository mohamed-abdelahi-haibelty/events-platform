import { MenuIcon, PlusIcon, ShieldCheckIcon, UserIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import { LanguageSwitcher } from "@/components/language-switcher";
import { BrandLogo } from "@/components/brand-logo";
import { buttonVariants } from "@/components/ui/button-variants";
import { InstallLink } from "@/components/pwa/install-link";
import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { AccountButton, AccountButtonPlaceholder } from "./account-button";
import { EventsNavItems, EventsNavList } from "./events-nav-items";
import { ShellMenus } from "./shell-menus";
import { HeaderHomeLink } from "./header-home-link";
import { NavLink } from "./nav-link";

const NAV_PILL_CLASSES =
  "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors duration-180 ease-out-soft hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground aria-[current=true]:bg-primary aria-[current=true]:text-primary-foreground motion-reduce:transition-none";

type Labels = { organizers: string; publishEvent: string; administration: string };

const MENU_LINK =
  "mb-2 flex min-h-11 items-center gap-2 rounded-sm text-small font-bold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** The top bar's third pill: the organizer pitch, or the console for an administrator. */
function RolePill({
  className,
  labels,
  admin = false,
}: {
  className: string;
  labels: Labels;
  admin?: boolean;
}) {
  return admin ? (
    <NavLink href="/admin" className={className}>
      {labels.administration}
    </NavLink>
  ) : (
    <NavLink href="/become-organizer" className={className}>
      {labels.organizers}
    </NavLink>
  );
}

/** The header menu's first link: "Devenir organisateur", or the console for an administrator. */
function RoleMenuLink({ labels, admin = false }: { labels: Labels; admin?: boolean }) {
  return admin ? (
    <Link href="/admin" className={MENU_LINK}>
      <ShieldCheckIcon aria-hidden className="size-4.5" />
      {labels.administration}
    </Link>
  ) : (
    <Link href="/become-organizer" className={MENU_LINK}>
      <PlusIcon aria-hidden className="size-4.5" />
      {labels.publishEvent}
    </Link>
  );
}

/** Per request (reads the session): render inside `<Suspense>` with the default as fallback. */
async function LiveRolePill(props: { className: string; labels: Labels }) {
  const summary = await getAccountSummary((await getLocale()) as Locale);
  return <RolePill {...props} admin={summary?.admin ?? false} />;
}

async function LiveRoleMenuLink(props: { labels: Labels }) {
  const summary = await getAccountSummary((await getLocale()) as Locale);
  return <RoleMenuLink {...props} admin={summary?.admin ?? false} />;
}

/**
 * Header of the participant-facing areas. Mobile: the logo with the wordmark and an
 * account button (the bottom bar carries the navigation). Desktop (`lg`): the top bar
 * with the navigation pills (Événements · Pour vous · Organisateurs, or Administration for an administrator), the language
 * switcher and the account button ("Se connecter", or the person's avatar and first
 * name, opening the account menu). The account button reads the session per request
 * inside `<Suspense>` behind a neutral placeholder. The signed-in area adds the
 * notification bell (`bell`).
 */
export async function SiteHeader({ bell }: { bell?: ReactNode } = {}) {
  const t = await getTranslations("navigation");
  const tCommon = await getTranslations("common");
  const install = await getTranslations("install");
  const actions = await getTranslations("actions");

  const eventsLabels = { events: t("events"), forYou: t("forYou") };
  const roleLabels = {
    organizers: t("organizers"),
    publishEvent: t("publishEvent"),
    administration: t("administration"),
  };

  return (
    <header className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4 pt-3.5 pb-2.5 lg:px-8 lg:py-3.5">
      <HeaderHomeLink backLabel={actions("back")}>
        <BrandLogo label={tCommon("appName")} />
      </HeaderHomeLink>

      <nav aria-label={t("mainLabel")} className="hidden lg:block">
        <ul className="flex gap-1 rounded-full bg-card p-1">
          <Suspense fallback={<EventsNavList className={NAV_PILL_CLASSES} labels={eventsLabels} />}>
            <EventsNavItems className={NAV_PILL_CLASSES} labels={eventsLabels} />
          </Suspense>
          <li>
            <Suspense fallback={<RolePill className={NAV_PILL_CLASSES} labels={roleLabels} />}>
              <LiveRolePill className={NAV_PILL_CLASSES} labels={roleLabels} />
            </Suspense>
          </li>
        </ul>
      </nav>

      <div className="flex items-center gap-2 lg:gap-2.5">
        <LanguageSwitcher className="hidden lg:block" />
        {bell}
        <details data-menu className="group relative">
          <summary
            role="button"
            aria-label={t("menuLabel")}
            className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden"
          >
            <MenuIcon aria-hidden className="size-5" />
          </summary>
          <div className="absolute end-0 z-40 mt-2 w-64 rounded-lg bg-card p-4 shadow-popover">
            <Suspense fallback={<RoleMenuLink labels={roleLabels} />}>
              <LiveRoleMenuLink labels={roleLabels} />
            </Suspense>
            <nav aria-label={t("informationLabel")}>
              <ul>
                <li>
                  <InstallLink className="flex min-h-11 items-center rounded-sm text-small font-semibold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                    {install("title")}
                  </InstallLink>
                </li>
                {(["about", "sponsors", "contact", "privacy", "terms"] as const).map((page) => (
                  <li key={page}>
                    <Link
                      href={`/${page}`}
                      className="flex min-h-11 items-center rounded-sm text-small font-semibold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {t(page)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <LanguageSwitcher className="mt-2 lg:hidden" />
          </div>
        </details>
        <Link
          href="/profile"
          aria-label={t("account")}
          className={cn(buttonVariants({ variant: "icon" }), "lg:hidden")}
        >
          <UserIcon aria-hidden />
        </Link>
        <Suspense fallback={<AccountButtonPlaceholder />}>
          <AccountButton />
        </Suspense>
        <ShellMenus />
      </div>
    </header>
  );
}
