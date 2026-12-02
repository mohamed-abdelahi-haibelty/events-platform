"use client";

import {
  CalendarDaysIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  IdCardIcon,
  ImageIcon,
  LayoutGridIcon,
  LifeBuoyIcon,
  PlusIcon,
  ReceiptIcon,
  ScanLineIcon,
  SettingsIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react";
import { useParams } from "next/navigation";

import { CloudImage } from "@/components/media/cloud-image";
import type { NavItem } from "@/components/shell/nav-items";
import { WorkspaceNav } from "@/components/shell/workspace-nav";
import { Link } from "@/lib/i18n/navigation";

/** One of the organizer's events, as the sidebar shows it when it is being managed. */
export type SidebarEvent = {
  id: string;
  title: string;
  coverPublicId: string | null;
  /** Already formatted: "20 nov. · publié". */
  detail: string;
};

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
  currentEvent: string;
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
}: {
  label: string;
  events: readonly SidebarEvent[];
  eventCount: number;
  labels: OrganizerSidebarLabels;
}) {
  const { id } = useParams<{ id?: string }>();
  const current = id ? events.find((event) => event.id === id) : undefined;
  const params = current ? { id: current.id } : null;
  // Its own name: the visible title and detail would be read run together.
  const tileName = current ? [labels.currentEvent, current.title, current.detail].join(" ") : "";

  const items: NavItem[] = [
    {
      href: params ? { pathname: "/organizer/events/[id]/overview", params } : "/organizer",
      label: labels.dashboard,
      icon: <LayoutGridIcon aria-hidden />,
    },
    {
      href: "/organizer/events",
      label: labels.events,
      icon: <CalendarDaysIcon aria-hidden />,
      count: eventCount,
    },
    { href: "/organizer/events/new", label: labels.create, icon: <PlusIcon aria-hidden /> },
    ...(params
      ? ([
          {
            href: { pathname: "/organizer/events/[id]/registrants", params },
            label: labels.registrants,
            icon: <UsersIcon aria-hidden />,
          },
          {
            href: { pathname: "/organizer/events/[id]/check-in", params },
            label: labels.attendance,
            icon: <ClipboardCheckIcon aria-hidden />,
          },
          {
            href: { pathname: "/organizer/events/[id]/scan-agents", params },
            label: labels.scanAgents,
            icon: <ScanLineIcon aria-hidden />,
          },
          {
            href: { pathname: "/organizer/events/[id]/options", params },
            label: labels.options,
            icon: <ReceiptIcon aria-hidden />,
          },
          {
            href: { pathname: "/organizer/events/[id]/card-template", params },
            label: labels.card,
            icon: <IdCardIcon aria-hidden />,
          },
        ] satisfies NavItem[])
      : []),
    { href: "/organizer/support", label: labels.support, icon: <LifeBuoyIcon aria-hidden /> },
    { href: "/organizer/settings", label: labels.settings, icon: <SettingsIcon aria-hidden /> },
    { href: "/profile", label: labels.account, icon: <UserIcon aria-hidden /> },
  ];

  return (
    <>
      {current ? (
        <Link
          href={{ pathname: "/organizer/events/[id]/overview", params: { id: current.id } }}
          aria-label={tileName}
          className="flex items-center gap-2.5 rounded-lg bg-card p-2.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {current.coverPublicId ? (
            <CloudImage
              family="cover"
              publicId={current.coverPublicId}
              alt=""
              sizes="64px"
              className="h-12 w-16 shrink-0 overflow-hidden rounded-xs"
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
