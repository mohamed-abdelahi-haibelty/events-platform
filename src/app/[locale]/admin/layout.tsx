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
  MenuIcon,
  PaletteIcon,
  ReceiptIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { MainContent } from "@/components/shell/main-content";
import { WorkspaceSidebar } from "@/components/shell/workspace-sidebar";
import { WorkspaceNav } from "@/components/shell/workspace-nav";
import type { NavItem } from "@/components/shell/nav-items";
import { AccountMenu } from "@/components/shell/account-menu";
import { getAccountMenuLabels } from "@/components/shell/account-button";
import { ShellMenus } from "@/components/shell/shell-menus";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Link } from "@/lib/i18n/navigation";
import { countPending } from "@/lib/admin/pending";
import { getAdminQueueCounts } from "@/features/admin/queries";
import { getAccountSummary } from "@/features/profile/queries";
import type { AdminQueueCount } from "@/lib/admin/queues";
import { requireAdmin } from "@/lib/authz";
import type { Locale } from "@/lib/config";

type SidebarLabels = {
  appName: string;
  sections: string;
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

const SECTIONS_BUTTON =
  "flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full bg-muted px-4 text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden";

// Only built sections are listed, in the design's order. Support and personal-data
// requests stay two entries until they share one "Demandes" page.
function adminItems(labels: SidebarLabels, counts: Partial<Record<QueuePath, number>>): NavItem[] {
  return [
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
  ];
}

/**
 * The console's navigation. From `lg`: the start-side sidebar (logo with the
 * "Administration" badge, the sections, the account tile and the languages). On a
 * phone: one bar with the logo and a "Sections" menu holding the same links, so the
 * page starts at the top of the screen.
 */
function AdminSidebar({
  labels,
  counts = {},
  total = 0,
  footer,
  withoutCurrent = false,
}: {
  labels: SidebarLabels;
  counts?: Partial<Record<QueuePath, number>>;
  total?: number;
  footer?: ReactNode;
  withoutCurrent?: boolean;
}) {
  const items = adminItems(labels, counts);
  return (
    <>
      <div className="relative flex items-center justify-between gap-2 rounded-lg bg-card p-2 ps-3.5 lg:hidden">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <BrandLogo label={labels.appName} logoSize={28} />
        </Link>
        <span className="me-auto inline-flex items-center rounded-full bg-brand-peach px-2.5 py-0.75 text-xs font-bold text-foreground">
          {labels.admin}
        </span>
        <details data-menu className="group">
          <summary role="button" className={SECTIONS_BUTTON}>
            <MenuIcon aria-hidden className="size-4.5" />
            {labels.sections}
            {total ? (
              <>
                {" "}
                <span className="min-w-7 rounded-full bg-accent px-1.5 py-px text-center text-xs font-bold text-accent-foreground">
                  {total}
                </span>
              </>
            ) : null}
          </summary>
          <div className="absolute inset-x-0 top-full z-40 mt-2 flex flex-col gap-2 rounded-lg bg-card p-2 shadow-popover">
            <WorkspaceNav label={labels.admin} items={items} withoutCurrent={withoutCurrent} flat />
            {footer}
          </div>
        </details>
      </div>
      <WorkspaceSidebar
        label={labels.admin}
        badge={labels.admin}
        items={items}
        footer={footer}
        withoutCurrent={withoutCurrent}
        className="hidden lg:flex lg:w-62 lg:shrink-0"
      />
    </>
  );
}

/** The sidebar with live counters and the signed-in administrator; administrators only. */
async function LiveAdminSidebar({ labels, locale }: { labels: SidebarLabels; locale: Locale }) {
  const actor = await requireAdmin();
  if (!actor.ok) return <AdminSidebar labels={labels} />;
  const [queues, person, menuLabels] = await Promise.all([
    getAdminQueueCounts(),
    getAccountSummary(locale),
    getAccountMenuLabels(true),
  ]);
  const { total, byPath } = countPending(queues);
  return (
    <AdminSidebar
      labels={labels}
      counts={byPath}
      total={total}
      footer={
        person ? (
          <div className="flex flex-col gap-2 lg:gap-3">
            <AccountMenu
              variant="tile"
              inConsole
              person={{
                firstName: person.fullName,
                initials: person.initials,
                organizer: person.organizer,
                role: labels.role,
              }}
              labels={menuLabels}
            />
            <LanguageSwitcher />
          </div>
        ) : null
      }
    />
  );
}

/**
 * Administrator console, desktop-first: a start-side sidebar beside the content; on a
 * phone, a compact bar with a "Sections" menu above it.
 */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  const t = await getTranslations("adminSidebar");
  const tCommon = await getTranslations("common");
  const locale = (await getLocale()) as Locale;
  const labels: SidebarLabels = {
    appName: tCommon("appName"),
    sections: t("sections"),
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
      <ShellMenus />
    </div>
  );
}
