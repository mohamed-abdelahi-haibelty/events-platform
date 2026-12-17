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

/** Title, intro, then the email field and action in the sign-in screen's white tile. */
export function SignInSkeleton() {
  return (
    <LoadingRegion>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-[1lh] w-40 font-display text-display lg:text-stat" />
        <Skeleton className="h-[2lh] w-full text-body" />
      </div>
      <Card aria-hidden className="gap-3 p-5">
        <Skeleton className="h-4 w-28 rounded-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton tone="ink" className="h-13.5 w-full rounded-full" />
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

/**
 * Stands for an admin list: title, filter pills, search, then rows (a two-line list on a
 * phone, a table on a desktop), so the page does not jump when the rows arrive.
 */
export function AdminListSkeleton({
  tabs = 4,
  filters = 0,
}: {
  /** How many tabs the page has, so nothing jumps when the list arrives. */
  tabs?: number;
  /** Rows of filters beside the tabs (a folded "Filters" button on a phone). */
  filters?: number;
}) {
  return (
    <LoadingRegion>
      <div aria-hidden className="flex flex-col gap-4">
        <PageHeaderSkeleton />
        <Skeleton className="h-4 w-full max-w-xl rounded-full" />
        <Card className="gap-3 p-3 lg:bg-transparent lg:p-0">
          <div className="flex gap-2 overflow-hidden">
            {Array.from({ length: tabs }, (_, index) => (
              <Skeleton
                key={index}
                className={`h-11 shrink-0 rounded-full lg:h-10 ${index === 1 ? "w-32" : "w-28"}`}
              />
            ))}
          </div>
          {filters > 0 ? (
            <>
              <Skeleton className="h-11 w-28 rounded-full lg:hidden" />
              <Skeleton className="hidden h-10 w-full max-w-3xl rounded-full lg:block" />
            </>
          ) : null}
          <Skeleton className={`h-11 w-full lg:block lg:w-80 ${filters > 0 ? "hidden" : ""}`} />
          <div className="flex flex-col divide-y divide-border lg:rounded-lg lg:bg-card lg:px-6 lg:py-3">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="flex items-center gap-6 py-4">
                <span className="flex flex-1 flex-col gap-2 lg:flex-2">
                  <Skeleton className="h-4 w-2/3 rounded-full" />
                  <Skeleton className="h-3 w-1/3 rounded-full" />
                </span>
                <Skeleton className="hidden h-4 flex-1 rounded-full lg:block" />
                <Skeleton className="hidden h-4 flex-1 rounded-full lg:block" />
                <Skeleton className="hidden h-6 w-20 rounded-full lg:block" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </LoadingRegion>
  );
}
