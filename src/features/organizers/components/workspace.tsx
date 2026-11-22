import {
  CalendarDaysIcon,
  LayoutGridIcon,
  LifeBuoyIcon,
  PlusIcon,
  SettingsIcon,
  UserIcon,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/page-header";
import { BottomBar } from "@/components/shell/bottom-bar";
import type { NavItem } from "@/components/shell/nav-items";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";
import { listSuspendedOrganizerCheckInEvents } from "@/features/checkin/queries";
import { Link } from "@/lib/i18n/navigation";
import { requireUser } from "@/lib/authz";

import { getOrganizerForUser } from "../queries";
import { OrganizerStatusPanel } from "./organizer-status";

/** The approved owner's organizer, or `null` (signed out, no application, not approved). */
async function approvedOrganizer() {
  const actor = await requireUser();
  if (!actor.ok) return null;
  const organizer = await getOrganizerForUser();
  return organizer?.status === "approved" ? organizer : null;
}

/**
 * Workspace navigation, only for an approved organizer. Destinations appear as their
 * features are built.
 */
export async function OrganizerNavigation({ variant }: { variant: "sidebar" | "bottom" }) {
  if (!(await approvedOrganizer())) return null;
  const t = await getTranslations("navigation");
  const dashboard: NavItem = {
    href: "/organizer",
    label: t("dashboard"),
    icon: <LayoutGridIcon aria-hidden />,
  };
  const events: NavItem = {
    href: "/organizer/events",
    label: t("myEvents"),
    icon: <CalendarDaysIcon aria-hidden />,
  };
  const create: NavItem = {
    href: "/organizer/events/new",
    label: t("create"),
    icon: <PlusIcon aria-hidden />,
  };
  const settings: NavItem = {
    href: "/organizer/settings",
    label: t("settings"),
    icon: <SettingsIcon aria-hidden />,
  };
  const support: NavItem = {
    href: "/organizer/support",
    label: t("support"),
    icon: <LifeBuoyIcon aria-hidden />,
  };
  const account: NavItem = {
    href: "/profile",
    label: t("account"),
    icon: <UserIcon aria-hidden />,
  };
  return variant === "sidebar" ? (
    <WorkspaceSidebar
      label={t("organizerLabel")}
      items={[dashboard, events, create, settings, support, account]}
      className="hidden w-65 shrink-0 lg:flex"
    />
  ) : (
    <BottomBar label={t("organizerLabel")} items={[dashboard, create, account]} />
  );
}

/**
 * Every organizer page renders only for an approved owner. Anyone else sees the status
 * of their application (or an invitation to apply) and no organizer capability.
 */
export async function OrganizerGate({ children }: { children: ReactNode }) {
  const organizer = await getOrganizerForUser();
  if (organizer?.status === "approved") return children;
  const t = await getTranslations("navigation");
  const events =
    organizer?.status === "suspended"
      ? await listSuspendedOrganizerCheckInEvents(await getLocale())
      : [];
  return (
    <>
      <PageHeader title={t("organizerLabel")} />
      <div className="mt-4 max-w-2xl">
        <OrganizerStatusPanel organizer={organizer} />
      </div>
      {events.length ? (
        <section className="mt-4 grid gap-2">
          <h2 className="font-bold">{t("eventDayAccess")}</h2>
          <ul>
            {events.map((event) => (
              <li key={event.id}>
                <Link
                  className="inline-flex min-h-11 items-center underline"
                  href={{ pathname: "/organizer/events/[id]/check-in", params: { id: event.id } }}
                  dir="auto"
                >
                  {event.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
