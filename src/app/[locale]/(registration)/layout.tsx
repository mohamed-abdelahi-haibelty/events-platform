import { PrivateDocument } from "@/components/shell/private-document";
import { Suspense } from "react";

import { LoadingRegion } from "@/components/shell/skeletons";
import { MainContent } from "@/components/shell/main-content";
import { SiteHeader } from "@/components/shell/site-header";
import { RegistrationSkeleton } from "@/features/registrations/components/registration-skeleton";

/**
 * The registration flow. Phones: one focused column, no navigation bars (the screen has
 * its own way back to the event). Desktop: the site's top bar and a wider page, which
 * the screens lay out in two columns. Signed-in and per request, never cached.
 */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default function RegistrationLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <div className="hidden lg:block">
        <SiteHeader />
      </div>
      <MainContent className="max-w-xl pb-8 lg:max-w-content lg:px-8">
        <Suspense
          fallback={
            <LoadingRegion>
              <RegistrationSkeleton />
            </LoadingRegion>
          }
        >
          <PrivateDocument />
          {children}
        </Suspense>
      </MainContent>
    </>
  );
}
