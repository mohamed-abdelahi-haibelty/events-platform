import { Link } from "@/lib/i18n/navigation";

import { NavLink } from "./nav-link";
import type { NavItem } from "./nav-items";

const ITEM_CLASSES =
  "flex min-h-11 items-center gap-2.5 rounded-sm px-3 text-sm font-semibold transition-colors duration-180 ease-out-soft hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground aria-[current=page]:hover:bg-primary aria-[current=true]:bg-primary aria-[current=true]:text-primary-foreground aria-[current=true]:hover:bg-primary motion-reduce:transition-none [&_svg]:size-4.5 [&_svg]:shrink-0";

/**
 * The white navigation tile of the organizer and admin sidebars: one 44 px row per
 * destination, the current page in ink, waiting items in a lime pill. Usable from server
 * and client components.
 */
export function WorkspaceNav({
  label,
  items,
  withoutCurrent = false,
  flat = false,
}: {
  label: string;
  items: readonly NavItem[];
  /** Plain links without the current-page marker (a `<Suspense>` fallback). */
  withoutCurrent?: boolean;
  /** Inside another tile (the managed event's): no tile of its own. */
  flat?: boolean;
}) {
  const ItemLink = withoutCurrent ? Link : NavLink;
  return (
    <nav aria-label={label} className={flat ? undefined : "rounded-lg bg-card p-2"}>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.label}>
            <ItemLink
              href={item.href}
              className={ITEM_CLASSES}
              {...(withoutCurrent
                ? {}
                : {
                    section: item.section ?? false,
                    sectionAlso: item.sectionAlso,
                    sectionExcept: item.sectionExcept,
                  })}
            >
              {item.icon}
              <span className="flex-1">{item.label}</span>
              {item.count ? (
                <span
                  className={
                    item.urgent
                      ? "min-w-9 rounded-full bg-warning px-1.75 py-px text-center text-xs font-bold text-warning-foreground"
                      : "min-w-9 rounded-full bg-accent px-1.75 py-px text-center text-xs font-bold text-accent-foreground"
                  }
                >
                  {item.count}
                  {item.urgent ? <span className="sr-only"> {item.urgent}</span> : null}
                </span>
              ) : item.pill ? (
                // The space keeps the link's spoken name "Options Activer", not one word.
                <>
                  {" "}
                  <span
                    className={
                      item.pill.tone === "warning"
                        ? "rounded-full bg-warning px-2 py-px text-xs font-bold text-warning-foreground"
                        : "rounded-full bg-accent px-2 py-px text-xs font-bold text-accent-foreground"
                    }
                  >
                    {item.pill.label}
                  </span>
                </>
              ) : null}
            </ItemLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
