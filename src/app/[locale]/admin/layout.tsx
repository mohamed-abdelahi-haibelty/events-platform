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
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { MainContent } from "@/components/shell/main-content";
import { WorkspacePersonTile } from "@/components/shell/workspace-person-tile";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";
import { getAdminQueueCounts } from "@/features/admin/queries";
import { getAccountSummary } from "@/features/profile/queries";
import type { AdminQueueCount } from "@/lib/admin/queues";
import { requireAdmin } from "@/lib/authz";
import type { Locale } from "@/lib/config";

type SidebarLabels = {
  admin: string;
  role: string;
  dashboard: string;
  organizers: string;
  moderation: string;
  events: string;
  options: string;
  templates: string;
  support: string;
  dataRequests: string;
  taxonomy: string;
  accounts: string;
  auditLog: string;
};

type QueuePath = NonNullable<AdminQueueCount["path"]>;

// Only built sections are listed, in the design's order. Support and personal-data
// requests stay two entries until they share one "Demandes" page.
function AdminSidebar({
  labels,
  counts = {},
  footer,
  withoutCurrent = false,
}: {
  labels: SidebarLabels;
  counts?: Partial<Record<QueuePath, number>>;
  footer?: ReactNode;
  withoutCurrent?: boolean;
}) {
  return (
    <WorkspaceSidebar
      label={labels.admin}
      badge={labels.admin}
      items={[
        { href: "/admin", label: labels.dashboard, icon: <LayoutGridIcon aria-hidden /> },
        {
          href: "/admin/organizers",
          label: labels.organizers,
          icon: <UsersIcon aria-hidden />,
          count: counts["/admin/organizers"],
        },
        {
          href: "/admin/moderation",
          label: labels.moderation,
          icon: <ShieldCheckIcon aria-hidden />,
          count: counts["/admin/moderation"],
        },
        {
          href: "/admin/events",
          label: labels.events,
          icon: <CalendarPlusIcon aria-hidden />,
          count: counts["/admin/events"],
        },
        {
          href: "/admin/options",
          label: labels.options,
          icon: <ReceiptIcon aria-hidden />,
          count: counts["/admin/options"],
        },
        { href: "/admin/templates", label: labels.templates, icon: <PaletteIcon aria-hidden /> },
        {
          href: "/admin/support",
          label: labels.support,
          icon: <LifeBuoyIcon aria-hidden />,
          count: counts["/admin/support"],
        },
        {
          href: "/admin/data-requests",
          label: labels.dataRequests,
          icon: <FileLockIcon aria-hidden />,
          count: counts["/admin/data-requests"],
        },
        { href: "/admin/taxonomy", label: labels.taxonomy, icon: <ListTreeIcon aria-hidden /> },
        { href: "/admin/accounts", label: labels.accounts, icon: <ContactIcon aria-hidden /> },
        { href: "/admin/audit-log", label: labels.auditLog, icon: <HistoryIcon aria-hidden /> },
      ]}
      footer={footer}
      withoutCurrent={withoutCurrent}
      className="lg:w-62 lg:shrink-0"
    />
  );
}

// Queues counted once: the follow-up and due-soon reminders are subsets of support and
// data requests.
const COUNTED: ReadonlySet<AdminQueueCount["key"]> = new Set([
  "organizers",
  "moderation",
  "claims",
  "options",
  "support",
  "dataRequests",
]);

/** The sidebar with live counters and the signed-in administrator; administrators only. */
async function LiveAdminSidebar({ labels, locale }: { labels: SidebarLabels; locale: Locale }) {
  const actor = await requireAdmin();
  if (!actor.ok) return <AdminSidebar labels={labels} />;
  const [queues, person] = await Promise.all([getAdminQueueCounts(), getAccountSummary(locale)]);
  const counts: Partial<Record<QueuePath, number>> = {};
  for (const queue of queues)
    if (queue.path && COUNTED.has(queue.key))
      counts[queue.path] = (counts[queue.path] ?? 0) + queue.count;
  return (
    <AdminSidebar
      labels={labels}
      counts={counts}
      footer={
        person ? (
          <WorkspacePersonTile
            person={{ fullName: person.fullName, initials: person.initials, role: labels.role }}
          />
        ) : null
      }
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
  const t = await getTranslations("adminSidebar");
  const locale = (await getLocale()) as Locale;
  const labels: SidebarLabels = {
    admin: t("label"),
    role: t("role"),
    dashboard: t("dashboard"),
    organizers: t("organizers"),
    moderation: t("moderation"),
    events: t("events"),
    options: t("options"),
    templates: t("templates"),
    support: t("support"),
    dataRequests: t("dataRequests"),
    taxonomy: t("taxonomy"),
    accounts: t("accounts"),
    auditLog: t("auditLog"),
  };

  return (
    <div className="flex w-full flex-1 flex-col gap-gutter px-gutter py-3 lg:flex-row lg:items-start lg:gap-4 lg:px-6 lg:py-5">
      {/* Review pages have request-time parameters: the URL-aware sidebar needs Suspense. */}
      <Suspense fallback={<AdminSidebar labels={labels} withoutCurrent />}>
        <LiveAdminSidebar labels={labels} locale={locale} />
      </Suspense>
      <MainContent className="min-w-0 px-0 pb-8 md:px-0 lg:px-0 lg:[&_h1]:text-display lg:[&_header+p]:font-medium">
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
