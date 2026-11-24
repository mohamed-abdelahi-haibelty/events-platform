import { PrivateDocument } from "@/components/shell/private-document";
import { Suspense } from "react";

import { DeveloperCredit } from "@/components/shell/developer-credit";
import { MainContent } from "@/components/shell/main-content";
import { LoadingRegion } from "@/components/shell/skeletons";
import { CardSkeleton } from "@/features/cards/components/card-skeleton";

/**
 * The registration card. The page draws its own header (the site header for a visitor
 * by link and on desktop, a back button for the owner on phones) and its `<main>`.
 * Per request and private (the proxy sets `private, no-store` and noindex).
 */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default function CardLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <Suspense
        fallback={
          <MainContent className="max-w-md px-4 pb-8 lg:max-w-content lg:px-8">
            <LoadingRegion>
              <CardSkeleton />
            </LoadingRegion>
          </MainContent>
        }
      >
        <PrivateDocument />
        {children}
      </Suspense>
      <div className="pb-8 print:hidden">
        <DeveloperCredit />
      </div>
    </>
  );
}
