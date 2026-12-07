import { PrivateDocument } from "@/components/shell/private-document";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { BrandLogo } from "@/components/brand-logo";
import { AreaGuard } from "@/components/shell/area-guard";
import { MainContent } from "@/components/shell/main-content";
import { MenuCloser } from "@/components/shell/menu-closer";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { OrganizerNavigation } from "@/features/organizers/components/workspace";
import { Link } from "@/lib/i18n/navigation";

/**
 * Organizer workspace. Mobile: logo row and the organizer's bar (Accueil, Mes événements,
 * Créer, Profil), the same as on the public and account pages.
 * Desktop: the full window width, a start-side sidebar of white tiles (organizer badge,
 * current event, destinations) beside the content.
 * The workspace group gates management pages. The check-in route authorizes event-day access.
 */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default async function OrganizerLayout({ children }: LayoutProps<"/[locale]/organizer">) {
  const tCommon = await getTranslations("common");

  return (
    <div className="flex w-full flex-1 flex-col lg:flex-row lg:items-start lg:gap-4 lg:px-6 lg:py-5">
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
      <MainContent className="pb-25 lg:px-0 lg:pb-8 lg:[&_h1]:text-display">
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
      <Suspense fallback={null}>
        <MenuCloser />
      </Suspense>
    </div>
  );
}
