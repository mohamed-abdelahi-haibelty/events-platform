"use client";

import { useSearchParams } from "next/navigation";

import { Link, usePathname } from "@/lib/i18n/navigation";

type Props = { className: string; labels: { events: string; forYou: string } };

/**
 * The two header links to the calendar. Both are the same page, so the current one
 * depends on the query. It reads the query: render it inside `<Suspense>`.
 */
export function EventsNavItems({ className, labels }: Props) {
  const pathname = usePathname();
  const forYou = useSearchParams().get("view") === "for-you";
  const onCalendar = pathname === "/events";
  return (
    <EventsNavList
      className={className}
      labels={labels}
      events={
        onCalendar
          ? forYou
            ? undefined
            : "page"
          : pathname.startsWith("/events/")
            ? "true"
            : undefined
      }
      forYou={onCalendar && forYou ? "page" : undefined}
    />
  );
}

/** The same links without a current one: what shows until the query is known. */
export function EventsNavList({
  className,
  labels,
  events,
  forYou,
}: Props & { events?: "page" | "true" | undefined; forYou?: "page" | undefined }) {
  return (
    <>
      <li>
        <Link href="/events" aria-current={events} className={className}>
          {labels.events}
        </Link>
      </li>
      <li>
        <Link
          href={{ pathname: "/events", query: { view: "for-you" } }}
          aria-current={forYou}
          className={className}
        >
          {labels.forYou}
        </Link>
      </li>
    </>
  );
}
