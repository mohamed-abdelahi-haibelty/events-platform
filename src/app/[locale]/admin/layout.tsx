import { Suspense } from "react";
import { AreaGuard } from "@/components/shell/area-guard";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { LayoutGridIcon, UsersIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { MainContent } from "@/components/shell/main-content";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";

/**
 * Administrator console, desktop-first: a start-side sidebar (logo with the
 * "Administration" badge, then the sections) beside the content. On a phone the
 * sidebar stacks above the content.
 */
export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  const t = await getTranslations("navigation");

  return (
    <div className="mx-auto flex w-full max-w-content flex-1 flex-col gap-gutter px-gutter py-3 lg:flex-row lg:gap-4 lg:px-4 lg:py-6">
      <WorkspaceSidebar
        label={t("adminLabel")}
        badge={t("adminLabel")}
        // Only built sections are listed; later queues add their entry when they exist.
        items={[
          { href: "/admin", label: t("adminDashboard"), icon: <LayoutGridIcon aria-hidden /> },
          { href: "/admin/organizers", label: t("organizers"), icon: <UsersIcon aria-hidden /> },
        ]}
        className="lg:w-65 lg:shrink-0"
      />
      <MainContent className="px-0 pb-8 md:px-0">
        <Suspense
          fallback={
            <LoadingRegion>
              <TextTileSkeleton />
            </LoadingRegion>
          }
        >
          <AreaGuard admin>{children}</AreaGuard>
        </Suspense>
      </MainContent>
    </div>
  );
}
