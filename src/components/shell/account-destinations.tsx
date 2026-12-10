import { CalendarDaysIcon, FileCheckIcon, SettingsIcon, TicketIcon } from "lucide-react";

import type { NavItem } from "./nav-items";

export type AccountDestinationLabels = Record<
  "registrations" | "settings" | "myEvents" | "organizerRequest",
  string
>;

/**
 * The account sidebar's destinations: the registrations, then "Paramètres", current on
 * every settings page (profile, interests, notifications, preferences, data), whose
 * sections are tabs on the page. An approved organizer also finds their events; someone
 * whose organizer request is not approved finds its page ("Ma demande organisateur"),
 * which is not a setting.
 */
export function accountDestinations(
  labels: AccountDestinationLabels,
  organizer: boolean,
  organizerRequest = false,
): NavItem[] {
  return [
    ...(organizer
      ? [
          {
            href: "/organizer/events" as const,
            label: labels.myEvents,
            icon: <CalendarDaysIcon aria-hidden />,
          },
        ]
      : []),
    { href: "/registrations", label: labels.registrations, icon: <TicketIcon aria-hidden /> },
    ...(organizerRequest
      ? [
          {
            href: "/profile/organizer" as const,
            label: labels.organizerRequest,
            icon: <FileCheckIcon aria-hidden />,
          },
        ]
      : []),
    {
      href: "/profile",
      label: labels.settings,
      icon: <SettingsIcon aria-hidden />,
      section: true,
      sectionExcept: ["/profile/organizer"],
    },
  ];
}
