import { CalendarDaysIcon, HouseIcon, PlusIcon, TicketIcon, UserIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";

import { BottomBar } from "./bottom-bar";
import type { NavItem } from "./nav-items";

/** The participant bar from the design: Accueil, Inscriptions, Profil. */
export async function ParticipantBottomBar() {
  const t = await getTranslations("navigation");
  return <BottomBar label={t("mainLabel")} items={await participantItems()} />;
}

async function participantItems(): Promise<NavItem[]> {
  const t = await getTranslations("navigation");
  return [
    { href: "/", label: t("home"), icon: <HouseIcon aria-hidden /> },
    { href: "/registrations", label: t("registrations"), icon: <TicketIcon aria-hidden /> },
    { href: "/profile", label: t("profile"), icon: <UserIcon aria-hidden />, section: true },
  ];
}

/**
 * The approved organizer's bar, the same in every area (public, account, workspace):
 * Accueil, Mes événements, Créer, Profil. Their own registrations stay in the account
 * menu and on the profile pages.
 */
export async function organizerBarItems(): Promise<NavItem[]> {
  const t = await getTranslations("navigation");
  return [
    { href: "/", label: t("home"), icon: <HouseIcon aria-hidden /> },
    {
      href: "/organizer/events",
      label: t("myEvents"),
      icon: <CalendarDaysIcon aria-hidden />,
      section: true,
      sectionExcept: ["/organizer/events/new"],
    },
    { href: "/organizer/events/new", label: t("create"), icon: <PlusIcon aria-hidden /> },
    { href: "/profile", label: t("profile"), icon: <UserIcon aria-hidden />, section: true },
  ];
}

/** Per request (reads the session): the organizer's bar for an approved organizer. */
async function AccountBottomBar() {
  const [t, locale] = await Promise.all([getTranslations("navigation"), getLocale()]);
  const summary = await getAccountSummary(locale as Locale);
  return (
    <BottomBar
      label={t("mainLabel")}
      items={summary?.organizer ? await organizerBarItems() : await participantItems()}
    />
  );
}

/**
 * The phone bar of the public and account pages: the participant bar, which an approved
 * organizer's bar replaces once the session is read.
 */
export function ShellBottomBar() {
  return (
    <Suspense fallback={<ParticipantBottomBar />}>
      <AccountBottomBar />
    </Suspense>
  );
}
