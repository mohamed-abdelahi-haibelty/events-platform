import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * The page of one event in the console, whoever manages it: the way back and the next
 * event, the status, title and facts, then the event with a side column that stays in
 * view (what to do, and the history). An added event and an organizer's event share it.
 */
export function AdminEventFrame({
  back,
  next,
  badge,
  title,
  facts,
  lead,
  rail,
  children,
  after,
}: {
  back: { href: Href; label: string };
  next?: { href: Href; label: string } | null;
  badge: ReactNode;
  title: string;
  facts: ReactNode;
  /** First on a phone, top of the side column on a desktop (state, what is missing). */
  lead?: ReactNode;
  rail: ReactNode;
  children: ReactNode;
  /** Under the event, after the side column on a phone. */
  after?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <Link
          href={back.href}
          className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeftIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
          {back.label}
        </Link>
        {next ? (
          <Link
            href={next.href}
            className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {next.label}
            <ArrowRightIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
          </Link>
        ) : null}
      </div>
      <header className="flex flex-col items-start gap-1.5">
        {badge}
        {/* Isolated, not `dir`: the title keeps its own direction and the page's side. */}
        <h1 className="font-display text-h1 text-balance wrap-anywhere">
          <bdi>{title}</bdi>
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {facts}
        </div>
      </header>
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-4">
        {lead ? (
          <div className="flex min-w-0 flex-col gap-gutter lg:col-start-2 lg:row-start-1 lg:gap-4">
            {lead}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-gutter lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:gap-4">
          {children}
        </div>
        <div
          className={cn(
            "flex min-w-0 flex-col gap-gutter lg:sticky lg:top-4 lg:col-start-2 lg:max-h-[calc(100dvh-2rem)] lg:gap-4 lg:overflow-y-auto",
            lead ? "lg:row-start-2" : "lg:row-span-2 lg:row-start-1",
          )}
        >
          {rail}
        </div>
      </div>
      {after ? (
        <div className="flex flex-col gap-gutter lg:w-2/3 lg:gap-4 lg:pe-2">{after}</div>
      ) : null}
    </div>
  );
}
