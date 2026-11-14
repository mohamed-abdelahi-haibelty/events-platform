import { Suspense } from "react";
import { AreaGuard } from "@/components/shell/area-guard";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { LayoutGridIcon, PlusIcon, UserIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";
import { BottomBar } from "@/components/shell/bottom-bar";
import { MainContent } from "@/components/shell/main-content";
import type { NavItem } from "@/components/shell/nav-items";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";
import { Link } from "@/lib/i18n/navigation";

/**
 * Organizer workspace. Mobile: logo row and the bar Tableau, Créer, Compte.
 * Desktop: the same items in a start-side sidebar of white tiles.
 */
export default async function OrganizerLayout({ children }: LayoutProps<"/[locale]/organizer">) {
  const t = await getTranslations("navigation");
  const tCommon = await getTranslations("common");
  const items: NavItem[] = [
    { href: "/organizer", label: t("dashboard"), icon: <LayoutGridIcon aria-hidden /> },
    { href: "/organizer/events/new", label: t("create"), icon: <PlusIcon aria-hidden /> },
    { href: "/profile", label: t("account"), icon: <UserIcon aria-hidden /> },
  ];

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
      <WorkspaceSidebar
        label={t("organizerLabel")}
        items={items}
        className="hidden w-65 shrink-0 lg:flex"
      />
      <MainContent className="pb-25 lg:px-0 lg:pb-8">
        <Suspense
          fallback={
            <LoadingRegion>
              <TextTileSkeleton />
            </LoadingRegion>
          }
        >
          <AreaGuard>{children}</AreaGuard>
        </Suspense>
      </MainContent>
      <BottomBar label={t("organizerLabel")} items={items} />
    </div>
  );
}
