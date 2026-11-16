import { Suspense } from "react";

import { DeveloperCredit } from "@/components/shell/developer-credit";
import { LoadingRegion } from "@/components/shell/skeletons";
import { MainContent } from "@/components/shell/main-content";
import { CardSkeleton } from "@/features/cards/components/card-skeleton";

/**
 * The registration card: one narrow column, no navigation bars (the page has its own
 * way back). Per request and private (the proxy sets `private, no-store` and noindex).
 */
export default function CardLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <MainContent className="max-w-md pb-8 lg:px-4">
        <Suspense
          fallback={
            <LoadingRegion>
              <CardSkeleton />
            </LoadingRegion>
          }
        >
          {children}
        </Suspense>
      </MainContent>
      <div className="pb-8 print:hidden">
        <DeveloperCredit />
      </div>
    </>
  );
}
