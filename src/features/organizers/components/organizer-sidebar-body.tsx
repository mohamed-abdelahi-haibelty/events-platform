"use client";

import { ChevronRightIcon, ImageIcon } from "lucide-react";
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
};

/** The destinations' icons, rendered on the server so no icon code ships to the browser. */
export type OrganizerSidebarIcons = Record<keyof OrganizerSidebarLabels, ReactNode>;

export type OrganizerSidebarLabels = {
  dashboard: string;
  events: string;
  create: string;
  registrants: string;
  attendance: string;
  scanAgents: string;
  options: string;
  card: string;
  support: string;
  settings: string;
  account: string;
};

/**
 * The organizer sidebar under the logo tile: the event being managed (from the address),
 * then the navigation. Event pages (registrants, attendance, scan agents, options, custom
 * card) are listed only while an event is current: they need one.
 */
export function OrganizerSidebarBody({
  label,
  events,
  eventCount,
  labels,
  icons,
}: {
  label: string;
  events: readonly SidebarEvent[];
  eventCount: number;
  labels: OrganizerSidebarLabels;
  icons: OrganizerSidebarIcons;
}) {
  const { id } = useParams<{ id?: string }>();
  const current = id ? events.find((event) => event.id === id) : undefined;
  const params = current ? { id: current.id } : null;

  const items: NavItem[] = [
    {
      href: params ? { pathname: "/organizer/events/[id]/overview", params } : "/organizer",
      label: labels.dashboard,
      icon: icons.dashboard,
    },
    {
      href: "/organizer/events",
      label: labels.events,
      icon: icons.events,
      count: eventCount,
    },
    { href: "/organizer/events/new", label: labels.create, icon: icons.create },
    ...(params
      ? ([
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
          {
            href: { pathname: "/organizer/events/[id]/scan-agents", params },
            label: labels.scanAgents,
            icon: icons.scanAgents,
          },
          {
            href: { pathname: "/organizer/events/[id]/options", params },
            label: labels.options,
            icon: icons.options,
          },
          {
            href: { pathname: "/organizer/events/[id]/card-template", params },
            label: labels.card,
            icon: icons.card,
          },
        ] satisfies NavItem[])
      : []),
    { href: "/organizer/support", label: labels.support, icon: icons.support },
    { href: "/organizer/settings", label: labels.settings, icon: icons.settings },
    { href: "/profile", label: labels.account, icon: icons.account },
  ];

  return (
    <>
      {current ? (
        <Link
          href={{ pathname: "/organizer/events/[id]/overview", params: { id: current.id } }}
          className="flex items-center gap-2.5 rounded-lg bg-card p-2.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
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
          <ChevronRightIcon aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />
        </Link>
      ) : null}
      <WorkspaceNav label={label} items={items} />
    </>
  );
}
