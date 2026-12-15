import { CalendarDaysIcon, HouseIcon, PlusIcon, TicketIcon, UserIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";

import { BottomBar } from "./bottom-bar";
import type { NavItem } from "./nav-items";

/**
 * The participant bar from the design: Accueil, Événements, Inscriptions, Profil. Rendered outside
 * any `<Suspense>`, so it is hydrated with the page and a tap right after loading is not
 * lost; an approved organizer's bar hides it (see `ShellBottomBar`).
 */
export async function ParticipantBottomBar() {
  const t = await getTranslations("navigation");
  return (
    <BottomBar
      label={t("mainLabel")}
      items={await participantItems()}
      className="[body:has([data-organizer-bar])_&]:hidden"
    />
  );
}

async function participantItems(): Promise<NavItem[]> {
  const t = await getTranslations("navigation");
  return [
    { href: "/", label: t("home"), icon: <HouseIcon aria-hidden /> },
    { href: "/events", label: t("events"), icon: <CalendarDaysIcon aria-hidden />, section: true },
    { href: "/registrations", label: t("registrations"), icon: <TicketIcon aria-hidden /> },
    { href: "/profile", label: t("profile"), icon: <UserIcon aria-hidden />, section: true },
  ];
}

/**
 * The approved organizer's bar, the same in every area (public, account, workspace):
 * Accueil, Mes événements (current on every workspace page), Créer, Compte (the
 * personal account, not the organizer's public page). Their own registrations stay in
 * the account menu and on the account pages.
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
      sectionAlso: ["/organizer/settings", "/organizer/support"],
    },
    { href: "/organizer/events/new", label: t("create"), icon: <PlusIcon aria-hidden /> },
    { href: "/profile", label: t("account"), icon: <UserIcon aria-hidden />, section: true },
  ];
}

/** Per request (reads the session): an approved organizer's bar, or nothing. */
async function OrganizerBottomBar() {
  const [t, locale] = await Promise.all([getTranslations("navigation"), getLocale()]);
  const summary = await getAccountSummary(locale as Locale);
  if (!summary?.organizer) return null;
  return <BottomBar label={t("mainLabel")} items={await organizerBarItems()} organizerBar />;
}

/**
 * The phone bar of the public and account pages. Everyone gets the participant bar at
 * once; for an approved organizer, the organizer's bar streams in once the session is
 * read and the participant bar hides itself (CSS `:has`, no client code).
 */
export function ShellBottomBar() {
  return (
    <>
      <ParticipantBottomBar />
      <Suspense fallback={null}>
        <OrganizerBottomBar />
      </Suspense>
    </>
  );
}
