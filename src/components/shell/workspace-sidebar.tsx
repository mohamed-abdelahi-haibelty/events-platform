import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { BrandLogo } from "@/components/brand-logo";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { NavItem } from "./nav-items";
import { WorkspaceNav } from "./workspace-nav";

type WorkspaceSidebarProps = {
  /** Accessible name of the navigation. */
  label: string;
  items?: readonly NavItem[];
  /** A badge under the logo naming the workspace ("Administration"). */
  badge?: ReactNode;
  /** Peach for the administration, lime for an organizer. */
  badgeTone?: "peach" | "accent";
  /** Replaces the navigation tile (the organizer's event tile and event links). */
  body?: ReactNode;
  /** A last tile under the navigation (the signed-in administrator). */
  footer?: ReactNode;
  className?: string;
  /**
   * Plain links without the current-page marker: the `<Suspense>` fallback on routes
   * whose parameters are request data (the marker needs the URL).
   */
  withoutCurrent?: boolean;
};

/**
 * Start-side sidebar of the organizer and admin workspaces: a white tile with the
 * logo and the workspace badge, then the navigation tile, the current item in ink.
 */
export async function WorkspaceSidebar({
  label,
  items = [],
  badge,
  badgeTone = "peach",
  body,
  footer,
  className,
  withoutCurrent = false,
}: WorkspaceSidebarProps) {
  const tCommon = await getTranslations("common");

  return (
    <div className={cn("flex flex-col gap-gutter lg:gap-3", className)}>
      <div className="flex flex-col items-start gap-2 rounded-lg bg-card p-3.5">
        <Link
          href="/"
          className="flex rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <BrandLogo label={tCommon("appName")} logoSize={32} />
        </Link>
        {badge ? (
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2.5 py-0.75 text-xs font-bold text-foreground",
              badgeTone === "accent" ? "bg-accent" : "bg-brand-peach",
            )}
          >
            {badge}
          </span>
        ) : null}
      </div>
      {body ?? <WorkspaceNav label={label} items={items} withoutCurrent={withoutCurrent} />}
      {footer}
    </div>
  );
}
