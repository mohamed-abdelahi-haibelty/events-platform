import { PrivateDocument } from "@/components/shell/private-document";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { BrandLogo } from "@/components/brand-logo";
import { AreaGuard } from "@/components/shell/area-guard";
import { MainContent } from "@/components/shell/main-content";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { OrganizerNavigation } from "@/features/organizers/components/workspace";
import { Link } from "@/lib/i18n/navigation";

/**
 * Organizer workspace. Mobile: logo row and the bar Tableau, Créer, Compte.
 * Desktop: the same items plus settings in a start-side sidebar of white tiles.
 * The workspace group gates management pages. The check-in route authorizes event-day access.
 */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default async function OrganizerLayout({ children }: LayoutProps<"/[locale]/organizer">) {
  const tCommon = await getTranslations("common");

  return (
    <div className="mx-auto flex w-full max-w-content flex-1 flex-col lg:flex-row lg:gap-4 lg:px-4 lg:py-6">
      <header className="flex items-center px-4 pt-3.5 pb-2.5 lg:hidden">
        <Link
          href="/"
          className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <BrandLogo label={tCommon("appName")} />
        </Link>
      </header>
      <Suspense fallback={null}>
        <OrganizerNavigation variant="sidebar" />
      </Suspense>
      <MainContent className="pb-25 lg:px-0 lg:pb-8">
        <Suspense
          fallback={
            <LoadingRegion>
              <TextTileSkeleton />
            </LoadingRegion>
          }
        >
          <AreaGuard>
            <PrivateDocument />
            {children}
          </AreaGuard>
        </Suspense>
      </MainContent>
      <Suspense fallback={null}>
        <OrganizerNavigation variant="bottom" />
      </Suspense>
    </div>
  );
}
