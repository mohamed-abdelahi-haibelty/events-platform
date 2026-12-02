import {
  BellIcon,
  BriefcaseBusinessIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  StarIcon,
  TicketIcon,
  UserIcon,
} from "lucide-react";

import type { NavItem } from "./nav-items";

export type AccountDestinationLabels = Record<
  "registrations" | "profile" | "interests" | "reminders" | "preferences" | "organizer" | "data",
  string
>;

/**
 * The account sidebar's destinations, in the design's order. "Rappels" is the
 * notification settings page; preferences and the organizer page are kept so every
 * existing account page stays reachable on desktop.
 */
export function accountDestinations(labels: AccountDestinationLabels): NavItem[] {
  return [
    { href: "/registrations", label: labels.registrations, icon: <TicketIcon aria-hidden /> },
    { href: "/profile", label: labels.profile, icon: <UserIcon aria-hidden /> },
    { href: "/profile/interests", label: labels.interests, icon: <StarIcon aria-hidden /> },
    { href: "/profile/notifications", label: labels.reminders, icon: <BellIcon aria-hidden /> },
    {
      href: "/profile/preferences",
      label: labels.preferences,
      icon: <SlidersHorizontalIcon aria-hidden />,
    },
    {
      href: "/profile/organizer",
      label: labels.organizer,
      icon: <BriefcaseBusinessIcon aria-hidden />,
    },
    { href: "/profile/privacy", label: labels.data, icon: <ShieldCheckIcon aria-hidden /> },
  ];
}
