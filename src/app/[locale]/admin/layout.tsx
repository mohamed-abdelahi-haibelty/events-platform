import { PrivateDocument } from "@/components/shell/private-document";
import { cache, Suspense } from "react";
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
import { Logo } from "@/components/logo";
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
  dataRequestsUrgent: (count: number) => string;
  taxonomy: string;
  accounts: string;
  auditLog: string;
};

type QueuePath = NonNullable<AdminQueueCount["path"]>;

const SECTIONS_BUTTON =
  "flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full bg-muted px-4 text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden";

// Only built sections are listed, in the design's order. Support and personal-data
// requests stay two entries until they share one "Demandes" page.
function adminItems(
  labels: SidebarLabels,
  counts: Partial<Record<QueuePath, number>>,
  urgent: Partial<Record<QueuePath, number>> = {},
): NavItem[] {
  return [
    { href: "/admin", label: labels.dashboard, icon: <LayoutGridIcon aria-hidden /> },
    {
      href: "/admin/organizers",
      section: true,
      label: labels.organizers,
      icon: <UsersIcon aria-hidden />,
      count: counts["/admin/organizers"],
    },
    {
      href: "/admin/moderation",
      section: true,
      label: labels.moderation,
      icon: <ShieldCheckIcon aria-hidden />,
      count: counts["/admin/moderation"],
    },
    {
      href: "/admin/events",
      section: true,
      sectionAlso: ["/admin/claims"],
      label: labels.events,
      icon: <CalendarPlusIcon aria-hidden />,
      count: counts["/admin/events"],
    },
    {
      href: "/admin/options",
      section: true,
      label: labels.options,
      icon: <ReceiptIcon aria-hidden />,
      count: counts["/admin/options"],
    },
    {
      href: "/admin/templates",
      section: true,
      label: labels.templates,
      icon: <PaletteIcon aria-hidden />,
      count: counts["/admin/templates"],
    },
    {
      href: "/admin/support",
      section: true,
      label: labels.support,
      icon: <LifeBuoyIcon aria-hidden />,
      count: counts["/admin/support"],
    },
    {
      href: "/admin/data-requests",
      section: true,
      label: labels.dataRequests,
      icon: <FileLockIcon aria-hidden />,
      count: counts["/admin/data-requests"],
      urgent: urgent["/admin/data-requests"]
        ? labels.dataRequestsUrgent(urgent["/admin/data-requests"])
        : undefined,
    },
    {
      href: "/admin/taxonomy",
      section: true,
      label: labels.taxonomy,
      icon: <ListTreeIcon aria-hidden />,
    },
    {
      href: "/admin/accounts",
      section: true,
      label: labels.accounts,
      icon: <ContactIcon aria-hidden />,
    },
    {
      href: "/admin/audit-log",
      section: true,
      label: labels.auditLog,
      icon: <HistoryIcon aria-hidden />,
    },
  ];
}

/** The live counters and the signed-in administrator, read once per request. */
const loadConsole = cache(async (locale: Locale) => {
  const actor = await requireAdmin();
  if (!actor.ok) return null;
  const [queues, person, menuLabels] = await Promise.all([
    getAdminQueueCounts(),
    getAccountSummary(locale),
    getAccountMenuLabels(true),
  ]);
  return { ...countPending(queues), person, menuLabels };
});

/**
 * The account tile; administrators only. No language switcher here: it would share the
 * public pages' first-load chunk and push their initial JavaScript over budget; the
 * languages are one tap away through "Voir le site".
 */
async function ConsoleTile({ locale, role }: { locale: Locale; role?: string }) {
  const data = await loadConsole(locale);
  if (!data?.person) return null;
  const { person, menuLabels } = data;
  return (
    <AccountMenu
      variant="tile"
      inConsole
      person={{
        firstName: person.fullName,
        initials: person.initials,
        organizer: person.organizer,
        role,
      }}
      labels={menuLabels}
    />
  );
}

async function LiveCounts({
  labels,
  locale,
  children,
}: {
  labels: SidebarLabels;
  locale: Locale;
  children: (items: NavItem[], total: number) => ReactNode;
}) {
  const data = await loadConsole(locale);
  return children(adminItems(labels, data?.byPath ?? {}, data?.urgent), data?.total ?? 0);
}

function TotalPill({ total }: { total: number }) {
  if (!total) return null;
  return (
    <>
      {" "}
      <span className="min-w-7 rounded-full bg-accent px-1.5 py-px text-center text-xs font-bold text-accent-foreground">
        {total}
      </span>
    </>
  );
}

/**
 * The console's navigation. From `lg`: the start-side sidebar (logo with the
 * "Administration" badge, the sections, the account tile and the languages). On a
 * phone: one bar with the logo and a "Sections" menu holding the same links, so the
 * page starts at the top of the screen. The menu itself is outside every Suspense
 * boundary: only its counters and links stream in, so a menu opened early stays open.
 */
function AdminNavigation({ labels, locale }: { labels: SidebarLabels; locale: Locale }) {
  // Review pages have request-time parameters: the URL-aware links need Suspense.
  const plainItems = adminItems(labels, {});
  return (
    <>
      <div className="relative flex items-center justify-between gap-2 rounded-lg bg-card p-2 ps-3.5 lg:hidden">
        <Link
          href="/"
          className="flex shrink-0 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {/* The mascot alone: with the badge and the menu, the wordmark does not fit at 360 px. */}
          <Logo label={labels.appName} size={28} />
        </Link>
        <span className="me-auto inline-flex items-center rounded-full bg-brand-peach px-2.5 py-0.75 text-xs font-bold text-foreground">
          {labels.admin}
        </span>
        <details data-menu className="group">
          <summary role="button" className={SECTIONS_BUTTON}>
            <MenuIcon aria-hidden className="size-4.5" />
            {labels.sections}
            <Suspense fallback={null}>
              <LiveCounts labels={labels} locale={locale}>
                {(_, total) => <TotalPill total={total} />}
              </LiveCounts>
            </Suspense>
          </summary>
          {/* No colour transitions in the panel: a closed menu's content is not rendered, so
              a transition started there (the current page changing) would never finish. */}
          <div className="absolute inset-x-0 top-full z-40 mt-2 flex flex-col gap-2 rounded-lg bg-card p-2 shadow-popover [&_*]:transition-none">
            <Suspense
              fallback={
                <WorkspaceNav label={labels.admin} items={plainItems} withoutCurrent flat />
              }
            >
              <LiveCounts labels={labels} locale={locale}>
                {(items) => <WorkspaceNav label={labels.admin} items={items} flat />}
              </LiveCounts>
              {/* Without the role line: the badge already says it. */}
              <ConsoleTile locale={locale} />
            </Suspense>
          </div>
        </details>
      </div>
      <Suspense
        fallback={
          <WorkspaceSidebar
            label={labels.admin}
            badge={labels.admin}
            items={plainItems}
            withoutCurrent
            className="hidden lg:flex lg:w-62 lg:shrink-0"
          />
        }
      >
        <LiveCounts labels={labels} locale={locale}>
          {(items) => (
            <WorkspaceSidebar
              label={labels.admin}
              badge={labels.admin}
              items={items}
              footer={<ConsoleTile locale={locale} role={labels.role} />}
              className="hidden lg:flex lg:w-62 lg:shrink-0"
            />
          )}
        </LiveCounts>
      </Suspense>
    </>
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
    dataRequestsUrgent: (count: number) => t("dataRequestsUrgent", { count }),
    taxonomy: t("taxonomy"),
    accounts: t("accounts"),
    auditLog: t("auditLog"),
  };

  return (
    <div className="flex w-full flex-1 flex-col gap-gutter px-gutter py-3 lg:flex-row lg:items-start lg:gap-4 lg:px-6 lg:py-5">
      <AdminNavigation labels={labels} locale={locale} />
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
