import { getTranslations } from "next-intl/server";

import { BrandLogo } from "@/components/brand-logo";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { NavLink } from "./nav-link";
import type { NavItem } from "./nav-items";

type WorkspaceSidebarProps = {
  /** Accessible name of the navigation. */
  label: string;
  items: readonly NavItem[];
  /** A peach badge under the logo naming the workspace ("Administration"). */
  badge?: string;
  className?: string;
  /**
   * Plain links without the current-page marker: the `<Suspense>` fallback on routes
   * whose parameters are request data (the marker needs the URL).
   */
  withoutCurrent?: boolean;
};

/**
 * Start-side sidebar of the organizer and admin workspaces: a white tile with the
 * logo, then a white tile with the navigation, the current item in ink.
 */
export async function WorkspaceSidebar({
  label,
  items,
  badge,
  className,
  withoutCurrent = false,
}: WorkspaceSidebarProps) {
  const tCommon = await getTranslations("common");
  const ItemLink = withoutCurrent ? Link : NavLink;

  return (
    <div className={cn("flex flex-col gap-gutter lg:gap-4", className)}>
      <div className="flex flex-col items-start gap-2 rounded-lg bg-card p-tile">
        <Link
          href="/"
          className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <BrandLogo label={tCommon("appName")} />
        </Link>
        {badge ? <Badge className="bg-brand-peach text-foreground">{badge}</Badge> : null}
      </div>
      <nav aria-label={label} className="rounded-lg bg-card p-2">
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.label}>
              <ItemLink
                href={item.href}
                className="flex min-h-11 items-center gap-2.5 rounded-sm px-3 text-sm font-semibold transition-colors duration-180 ease-out-soft hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground motion-reduce:transition-none [&_svg]:size-4.5 [&_svg]:shrink-0"
              >
                {item.icon}
                {item.label}
              </ItemLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
