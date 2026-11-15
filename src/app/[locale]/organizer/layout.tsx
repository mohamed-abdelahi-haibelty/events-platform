import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { Logo } from "@/components/logo";
import { AreaGuard } from "@/components/shell/area-guard";
import { MainContent } from "@/components/shell/main-content";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { OrganizerGate, OrganizerNavigation } from "@/features/organizers/components/workspace";
import { Link } from "@/lib/i18n/navigation";

/**
 * Organizer workspace. Mobile: logo row and the bar Tableau, Créer, Compte.
 * Desktop: the same items plus settings in a start-side sidebar of white tiles.
 * Navigation and pages appear only for an approved organizer; anyone else sees the
 * status of their application.
 */
export default async function OrganizerLayout({ children }: LayoutProps<"/[locale]/organizer">) {
  const tCommon = await getTranslations("common");

  return (
    <div className="mx-auto flex w-full max-w-content flex-1 flex-col lg:flex-row lg:gap-4 lg:px-4 lg:py-6">
      <header className="flex items-center px-4 pt-3.5 pb-2.5 lg:hidden">
        <Link
          href="/"
          className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Logo withWordmark label={tCommon("appName")} />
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
            <OrganizerGate>{children}</OrganizerGate>
          </AreaGuard>
        </Suspense>
      </MainContent>
      <Suspense fallback={null}>
        <OrganizerNavigation variant="bottom" />
      </Suspense>
    </div>
  );
}
