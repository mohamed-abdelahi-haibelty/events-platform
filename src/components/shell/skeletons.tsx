import { getTranslations } from "next-intl/server";
import type * as React from "react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TopProgress } from "@/components/top-progress";

/**
 * Loading placeholders shaped like the content they stand for: the same tiles, the
 * same paddings, and text lines exactly one line-height tall (`h-[1lh]` with the text
 * style of the real line), so nothing moves when the content arrives.
 */

/** Minimum height shared by the sign-in-required tile and its skeleton. */
export const SIGN_IN_REQUIRED_MIN_HEIGHT = "min-h-52";

/** Wraps a skeleton: announced once as "Loading…", hidden from the accessibility tree. */
export async function LoadingRegion({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("actions");
  return (
    <div aria-busy="true" className="contents">
      <TopProgress />
      <p role="status" className="sr-only">
        {t("loading")}
      </p>
      {children}
    </div>
  );
}

/** Email field and action within the same white form tile as the sign-in screen. */
export function SignInSkeleton() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <Card aria-hidden className="gap-3 p-5">
        <Skeleton className="h-4 w-24 rounded-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton tone="ink" className="h-12 w-full rounded-full" />
      </Card>
    </LoadingRegion>
  );
}

/** Stands for `PageHeader`: one H1 line. */
export function PageHeaderSkeleton() {
  return (
    <div className="flex items-center">
      <Skeleton className="h-[1lh] w-44 font-display text-h1" />
    </div>
  );
}

/** Stands for a white tile holding a paragraph of body text. */
export function TextTileSkeleton() {
  return (
    <Card aria-hidden>
      <div className="flex flex-col text-body">
        <Skeleton className="my-1 h-[calc(1lh-0.5rem)] w-full" />
        <Skeleton className="my-1 h-[calc(1lh-0.5rem)] w-2/3" />
      </div>
    </Card>
  );
}

/** Stands for `SignInRequired`: the empty-state tile with the mascot and one sentence. */
export function SignInRequiredSkeleton() {
  return (
    <Card
      span="full"
      aria-hidden
      className={`items-center gap-4 px-6 py-8 ${SIGN_IN_REQUIRED_MIN_HEIGHT}`}
    >
      <Skeleton className="h-18 w-16 rounded-md" />
      <Skeleton className="my-1 h-[calc(1lh-0.5rem)] w-56 text-body" />
    </Card>
  );
}

/** Stands for a grid of listing event cards: 16:9 cover, two text lines, date badge. */
export function EventGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <ul aria-hidden className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:gap-4">
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <Card padding="image" className="gap-2">
            <Skeleton className="aspect-video w-full rounded-sm" />
            <div className="flex items-start justify-between gap-3 px-1.5 pb-1.5">
              <div className="flex flex-1 flex-col gap-1">
                <Skeleton className="h-[1lh] w-3/4 font-display text-h3" />
                <Skeleton className="h-[1lh] w-1/2 text-xs" />
              </div>
              <Skeleton tone="lime" className="h-15 w-14 rounded-sm" />
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** Stands for the calendar body: the filter sidebar on desktop and the card grid. */
export function CalendarSkeleton() {
  return (
    <LoadingRegion>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <Skeleton tone="ink" className="h-12 w-32 rounded-full lg:hidden" />
        <Card aria-hidden className="hidden h-150 lg:flex" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-12.5 w-52 rounded-full" />
          <EventGridSkeleton />
        </div>
      </div>
    </LoadingRegion>
  );
}

/** Stands for the home page's data: the ink hero, the shortcut row and the card grid. */
export function HomeSkeleton() {
  return (
    <LoadingRegion>
      <Skeleton tone="ink" className="col-span-full h-32 rounded-lg lg:h-52" />
      <Skeleton className="col-span-full h-11 w-full rounded-full" />
      <div className="col-span-full">
        <EventGridSkeleton count={3} />
      </div>
    </LoadingRegion>
  );
}
