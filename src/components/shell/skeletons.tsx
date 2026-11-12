import { getTranslations } from "next-intl/server";
import type * as React from "react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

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
      <p role="status" className="sr-only">
        {t("loading")}
      </p>
      {children}
    </div>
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
