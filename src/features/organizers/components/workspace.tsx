import {
  ChartColumnIcon,
  HandshakeIcon,
  PencilIcon,
  CalendarDaysIcon,
  ClipboardCheckIcon,
  IdCardIcon,
  LayoutGridIcon,
  LifeBuoyIcon,
  PlusIcon,
  ReceiptIcon,
  ScanLineIcon,
  SettingsIcon,
  UsersIcon,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/page-header";
import { getAccountMenuLabels } from "@/components/shell/account-button";
import { AccountMenu } from "@/components/shell/account-menu";
import { BottomBar } from "@/components/shell/bottom-bar";
import { organizerBarItems } from "@/components/shell/participant-bottom-bar";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";
import { listSuspendedOrganizerCheckInEvents } from "@/features/checkin/queries";
import { countOwnEvents, listOwnEventSummaries } from "@/features/events/owner-queries";
import type { Locale } from "@/lib/config";
import { deliveryUrl } from "@/lib/cloudinary/url";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { requireUser } from "@/lib/authz";
import { getAccountSummary } from "@/features/profile/queries";

import { getOrganizerForUser } from "../queries";
import { OrganizerSidebarBody, type SidebarEvent } from "./organizer-sidebar-body";
import { OrganizerStatusPanel } from "./organizer-status";

/** The approved owner's organizer, or `null` (signed out, no application, not approved). */
async function approvedOrganizer() {
  const actor = await requireUser();
  if (!actor.ok) return null;
  const organizer = await getOrganizerForUser();
  return organizer?.status === "approved" ? organizer : null;
}

/**
 * Workspace navigation, only for an approved organizer. Phones get the bottom bar;
 * from `lg` the sidebar: the organizer's badge, the event being managed and the
 * workspace destinations.
 */
export async function OrganizerNavigation({ variant }: { variant: "sidebar" | "bottom" }) {
  const organizer = await approvedOrganizer();
  if (!organizer) return null;
  const t = await getTranslations("navigation");
  if (variant === "bottom")
    return <BottomBar label={t("mainLabel")} items={await organizerBarItems()} />;
  const locale = (await getLocale()) as Locale;
  const [summaries, counts, person] = await Promise.all([
    listOwnEventSummaries(organizer.id, locale),
    countOwnEvents(organizer.id),
    getAccountSummary(locale),
  ]);
  const ts = await getTranslations("organizerSidebar");
  const statuses: Record<(typeof summaries)[number]["status"], string> = {
    draft: ts("statuses.draft"),
    submitted: ts("statuses.submitted"),
    published: ts("statuses.published"),
    rejected: ts("statuses.rejected"),
    cancelled: ts("statuses.cancelled"),
    archived: ts("statuses.archived"),
  };
  const events: SidebarEvent[] = summaries.map((event) => ({
    id: event.id,
    title: event.title,
    coverUrl: event.coverPublicId ? deliveryUrl("cover_card", event.coverPublicId) : null,
    detail: ts("eventDetail", {
      date: getAppFormatter({ locale, timeZone: event.timezone }).dateTime(
        event.startsAt,
        "eventDayMonth",
      ),
      status: statuses[event.status],
    }),
    stage: event.status === "published" || event.status === "cancelled" ? "live" : "draft",
    qrEnabled: event.qrEnabled,
    customCardEnabled: event.customCardEnabled,
    sponsorInbox: event.sponsorInbox,
  }));
  const name = person?.firstName.trim();
  return (
    <WorkspaceSidebar
      label={t("organizerLabel")}
      badge={ts("badge", { name: organizer.name })}
      badgeTone="accent"
      className="hidden w-65 shrink-0 lg:flex"
      body={
        <OrganizerSidebarBody
          label={t("organizerLabel")}
          events={events}
          eventCount={counts.all}
          labels={{
            events: ts("events"),
            create: ts("create"),
            overview: ts("overview"),
            edit: ts("edit"),
            registrants: ts("registrants"),
            attendance: ts("attendance"),
            scanAgents: ts("scanAgents"),
            report: ts("report"),
            sponsors: ts("sponsors"),
            options: ts("options"),
            card: ts("card"),
            support: ts("support"),
            settings: ts("settings"),
            // The managed event is known in the browser: its title replaces the marker there.
            eventNav: ts("eventNav", { title: "{title}" }),
          }}
          icons={{
            events: <CalendarDaysIcon aria-hidden />,
            create: <PlusIcon aria-hidden />,
            overview: <LayoutGridIcon aria-hidden />,
            edit: <PencilIcon aria-hidden />,
            registrants: <UsersIcon aria-hidden />,
            attendance: <ClipboardCheckIcon aria-hidden />,
            scanAgents: <ScanLineIcon aria-hidden />,
            report: <ChartColumnIcon aria-hidden />,
            sponsors: <HandshakeIcon aria-hidden />,
            options: <ReceiptIcon aria-hidden />,
            card: <IdCardIcon aria-hidden />,
            support: <LifeBuoyIcon aria-hidden />,
            settings: <SettingsIcon aria-hidden />,
          }}
        />
      }
      footer={
        person ? (
          <AccountMenu
            variant="tile"
            person={{
              firstName: name || t("account"),
              initials: person.initials,
              organizer: true,
            }}
            labels={await getAccountMenuLabels(Boolean(name))}
          />
        ) : null
      }
    />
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
