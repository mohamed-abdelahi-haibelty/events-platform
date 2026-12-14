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
  QrCodeIcon,
  ScanLineIcon,
  SparklesIcon,
  Building2Icon,
  UsersIcon,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { getAccountMenuLabels } from "@/components/shell/account-button";
import { AccountMenu } from "@/components/shell/account-menu";
import { BottomBar } from "@/components/shell/bottom-bar";
import { organizerBarItems } from "@/components/shell/participant-bottom-bar";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";
import { countOwnEvents, listOwnEventSummaries } from "@/features/events/owner-queries";
import type { Locale } from "@/lib/config";
import { deliveryUrl } from "@/lib/cloudinary/url";
import { getAppFormatter } from "@/lib/i18n/format";
import { redirect } from "@/lib/i18n/navigation";
import { requireUser } from "@/lib/authz";
import { getAccountSummary } from "@/features/profile/queries";

import { getOrganizerForUser } from "../queries";
import { OrganizerSidebarBody, type SidebarEvent } from "./organizer-sidebar-body";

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
    optionsPending: event.optionsPending,
    sponsorInbox: event.sponsorInbox,
  }));
  const name = person?.firstName.trim();
  return (
    <WorkspaceSidebar
      label={t("organizerLabel")}
      // Isolated: the name may be in another script than the page.
      badge={ts.rich("badge", {
        name: organizer.name,
        bdi: (chunks) => <bdi>{chunks}</bdi>,
      })}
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
            myOptions: ts("myOptions"),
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
            options: <QrCodeIcon aria-hidden />,
            myOptions: <SparklesIcon aria-hidden />,
            card: <IdCardIcon aria-hidden />,
            support: <LifeBuoyIcon aria-hidden />,
            settings: <Building2Icon aria-hidden />,
          }}
          optionPills={{
            available: ts("optionsPill.available"),
            pending: ts("optionsPill.pending"),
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
 * Every organizer page renders only for an approved owner. Anyone else goes to their
 * request's page ("Ma demande organisateur"), which also lists a suspended organizer's
 * event-day check-in; without a request, that page leads to the application.
 */
export async function OrganizerGate({ children }: { children: ReactNode }) {
  const organizer = await getOrganizerForUser();
  if (organizer?.status === "approved") return children;
  return redirect({ locale: await getLocale(), href: "/profile/organizer" });
}
