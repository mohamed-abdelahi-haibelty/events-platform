"use client";

import { ImageIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useParams } from "next/navigation";

import type { NavItem } from "@/components/shell/nav-items";
import { WorkspaceNav } from "@/components/shell/workspace-nav";
import { Link } from "@/lib/i18n/navigation";

/** One of the organizer's events, as the sidebar shows it when it is being managed. */
export type SidebarEvent = {
  id: string;
  title: string;
  /** A small cover delivery URL, built on the server (keeps the image loader out). */
  coverUrl: string | null;
  /** Already formatted: "20 nov. · publié". */
  detail: string;
  /**
   * "draft" until it is published (draft, in review, to correct): there is nothing to
   * manage yet, so only the overview and the editor. "live" once published or cancelled.
   */
  stage: "draft" | "live";
  /** The paid options active on it: their pages exist only then. */
  qrEnabled: boolean;
  customCardEnabled: boolean;
  /** A paid option request the agency has not activated yet. */
  optionsPending: boolean;
  /** It seeks sponsors or has received sponsor inquiries. */
  sponsorInbox: boolean;
};

/** The destinations' icons, rendered on the server so no icon code ships to the browser. */
export type OrganizerSidebarIcons = Record<
  Exclude<keyof OrganizerSidebarLabels, "eventNav">,
  ReactNode
>;

export type OrganizerSidebarLabels = {
  events: string;
  create: string;
  overview: string;
  edit: string;
  registrants: string;
  attendance: string;
  scanAgents: string;
  report: string;
  sponsors: string;
  options: string;
  myOptions: string;
  card: string;
  support: string;
  settings: string;
  /** Accessible name of the event's navigation: "Gérer {title}". */
  eventNav: string;
};

/**
 * The organizer sidebar under the logo tile: "Créer un événement" as the primary action,
 * the organizer's destinations, then, while an event is managed (from the address), the
 * event and its pages. Before publication that is the overview and the editor; after it,
 * the registrants, attendance, report and options. Scan agents and the custom card are
 * listed only when their paid option is active (without it their pages do not exist),
 * sponsoring only when the event seeks sponsors or has inquiries.
 */
export function OrganizerSidebarBody({
  label,
  events,
  eventCount,
  labels,
  icons,
  optionPills,
}: {
  label: string;
  events: readonly SidebarEvent[];
  eventCount: number;
  labels: OrganizerSidebarLabels;
  icons: OrganizerSidebarIcons;
  /** The event's "Options" pill: the QR option to add, or a request in progress. */
  optionPills: { available: string; pending: string };
}) {
  const { id } = useParams<{ id?: string }>();
  const current = id ? events.find((event) => event.id === id) : undefined;

  const items: NavItem[] = [
    { href: "/organizer/events", label: labels.events, icon: icons.events, count: eventCount },
    { href: "/organizer/options", label: labels.myOptions, icon: icons.myOptions },
    { href: "/organizer/settings", label: labels.settings, icon: icons.settings },
    { href: "/organizer/support", label: labels.support, icon: icons.support },
  ];
  const params = current ? { id: current.id } : null;
  const eventItems: NavItem[] =
    current && params ? eventDestinations(current, params, labels, icons, optionPills) : [];

  return (
    <>
      <Link
        href="/organizer/events/new"
        className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground transition-transform duration-180 ease-out-soft hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none active:scale-97 motion-reduce:transition-none [&_svg]:size-4.5"
      >
        {icons.create}
        {labels.create}
      </Link>
      <WorkspaceNav label={label} items={items} />
      {current ? (
        <div className="flex flex-col gap-1.5 rounded-lg bg-card p-2">
          <Link
            href={{ pathname: "/organizer/events/[id]/overview", params: { id: current.id } }}
            className="flex items-center gap-2.5 rounded-sm p-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {current.coverUrl ? (
              // A plain image: next/image would add its loader to every organizer page.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={current.coverUrl}
                alt=""
                width={64}
                height={48}
                loading="lazy"
                decoding="async"
                className="h-12 w-16 shrink-0 rounded-xs bg-muted object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xs bg-muted text-muted-foreground"
              >
                <ImageIcon className="size-5" />
              </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate text-small font-bold" dir="auto">
                {current.title}
              </b>
              <span className="text-xs text-muted-foreground">{current.detail}</span>
            </span>
          </Link>
          <WorkspaceNav
            label={labels.eventNav.replace("{title}", current.title)}
            items={eventItems}
            flat
          />
        </div>
      ) : null}
    </>
  );
}

function eventDestinations(
  event: SidebarEvent,
  params: { id: string },
  labels: OrganizerSidebarLabels,
  icons: OrganizerSidebarIcons,
  optionPills: { available: string; pending: string },
): NavItem[] {
  const overview: NavItem = {
    href: { pathname: "/organizer/events/[id]/overview", params },
    label: labels.overview,
    icon: icons.overview,
  };
  const options: NavItem = {
    href: { pathname: "/organizer/events/[id]/options", params },
    label: labels.options,
    icon: icons.options,
    // Always a nudge until the QR option works: add it, or the agency is on it.
    pill: event.optionsPending
      ? { label: optionPills.pending, tone: "warning" }
      : event.qrEnabled
        ? undefined
        : { label: optionPills.available, tone: "accent" },
  };
  // Options can be arranged before publication: the card is ready when people register.
  if (event.stage === "draft")
    return [
      overview,
      {
        href: { pathname: "/organizer/events/[id]", params },
        label: labels.edit,
        icon: icons.edit,
      },
      options,
    ];
  const when = (condition: boolean, item: NavItem) => (condition ? [item] : []);
  return [
    overview,
    {
      href: { pathname: "/organizer/events/[id]/registrants", params },
      label: labels.registrants,
      icon: icons.registrants,
    },
    {
      href: { pathname: "/organizer/events/[id]/check-in", params },
      label: labels.attendance,
      icon: icons.attendance,
    },
    ...when(event.qrEnabled, {
      href: { pathname: "/organizer/events/[id]/scan-agents", params },
      label: labels.scanAgents,
      icon: icons.scanAgents,
    }),
    {
      href: { pathname: "/organizer/events/[id]/report", params },
      label: labels.report,
      icon: icons.report,
    },
    ...when(event.sponsorInbox, {
      href: { pathname: "/organizer/events/[id]/sponsors", params },
      label: labels.sponsors,
      icon: icons.sponsors,
      section: true,
    }),
    options,
    ...when(event.customCardEnabled, {
      href: { pathname: "/organizer/events/[id]/card-template", params },
      label: labels.card,
      icon: icons.card,
    }),
  ];
}
