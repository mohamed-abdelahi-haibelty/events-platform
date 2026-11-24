import { PrivateDocument } from "@/components/shell/private-document";
import { Suspense } from "react";
import { AreaGuard } from "@/components/shell/area-guard";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import {
  CalendarPlusIcon,
  ContactIcon,
  LayoutGridIcon,
  ListTreeIcon,
  FileLockIcon,
  HistoryIcon,
  LifeBuoyIcon,
  PaletteIcon,
  ReceiptIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { MainContent } from "@/components/shell/main-content";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";

type SidebarLabels = {
  admin: string;
  dashboard: string;
  organizers: string;
  moderation: string;
  events: string;
  options: string;
  templates: string;
  support: string;
  dataRequests: string;
  auditLog: string;
  taxonomy: string;
  accounts: string;
};

// Only built sections are listed; later queues add their entry when they exist.
function AdminSidebar({
  labels,
  withoutCurrent = false,
}: {
  labels: SidebarLabels;
  withoutCurrent?: boolean;
}) {
  return (
    <WorkspaceSidebar
      label={labels.admin}
      badge={labels.admin}
      items={[
        { href: "/admin", label: labels.dashboard, icon: <LayoutGridIcon aria-hidden /> },
        { href: "/admin/organizers", label: labels.organizers, icon: <UsersIcon aria-hidden /> },
        {
          href: "/admin/moderation",
          label: labels.moderation,
          icon: <ShieldCheckIcon aria-hidden />,
        },
        { href: "/admin/events", label: labels.events, icon: <CalendarPlusIcon aria-hidden /> },
        { href: "/admin/options", label: labels.options, icon: <ReceiptIcon aria-hidden /> },
        { href: "/admin/templates", label: labels.templates, icon: <PaletteIcon aria-hidden /> },
        { href: "/admin/taxonomy", label: labels.taxonomy, icon: <ListTreeIcon aria-hidden /> },
        { href: "/admin/accounts", label: labels.accounts, icon: <ContactIcon aria-hidden /> },
        { href: "/admin/support", label: labels.support, icon: <LifeBuoyIcon aria-hidden /> },
        {
          href: "/admin/data-requests",
          label: labels.dataRequests,
          icon: <FileLockIcon aria-hidden />,
        },
        { href: "/admin/audit-log", label: labels.auditLog, icon: <HistoryIcon aria-hidden /> },
      ]}
      withoutCurrent={withoutCurrent}
      className="lg:w-65 lg:shrink-0"
    />
  );
}

/**
 * Administrator console, desktop-first: a start-side sidebar (logo with the
 * "Administration" badge, then the sections) beside the content. On a phone the
 * sidebar stacks above the content.
 */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  const t = await getTranslations("navigation");
  const labels = {
    admin: t("adminLabel"),
    dashboard: t("adminDashboard"),
    organizers: t("organizers"),
    moderation: t("moderation"),
    events: t("adminEvents"),
    options: t("adminOptions"),
    templates: t("adminTemplates"),
    support: t("adminSupport"),
    dataRequests: t("adminDataRequests"),
    auditLog: t("adminAuditLog"),
    taxonomy: t("adminTaxonomy"),
    accounts: t("adminAccounts"),
  };

  return (
    <div className="mx-auto flex w-full max-w-content flex-1 flex-col gap-gutter px-gutter py-3 lg:flex-row lg:gap-4 lg:px-4 lg:py-6">
      {/* Review pages have request-time parameters: the URL-aware sidebar needs Suspense. */}
      <Suspense fallback={<AdminSidebar labels={labels} withoutCurrent />}>
        <AdminSidebar labels={labels} />
      </Suspense>
      <MainContent className="min-w-0 px-0 pb-8 md:px-0">
        <Suspense
          fallback={
            <LoadingRegion>
              <TextTileSkeleton />
            </LoadingRegion>
          }
        >
          <AreaGuard admin>
            <PrivateDocument />
            {children}
          </AreaGuard>
        </Suspense>
      </MainContent>
    </div>
  );
}
