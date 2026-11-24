import { PrivateDocument } from "@/components/shell/private-document";
import { Suspense } from "react";

import { LoadingRegion } from "@/components/shell/skeletons";
import { MainContent } from "@/components/shell/main-content";
import { RegistrationSkeleton } from "@/features/registrations/components/registration-skeleton";

/**
 * The registration flow: one focused column, no navigation bars (the screen has its
 * own way back to the event). Signed-in and per request, never cached.
 */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default function RegistrationLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <MainContent className="max-w-xl pb-8 lg:px-4">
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
  );
}
